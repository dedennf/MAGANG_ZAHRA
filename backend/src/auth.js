/**
 * Login admin: satu akun, password di-hash (scrypt).
 *
 * Sesi berupa cookie bertanda tangan HMAC (HttpOnly, SameSite=Strict), bukan sesi di memori,
 * karena di Vercel setiap permintaan bisa dilayani instance berbeda. Cookie memuat
 * sidik password, jadi begitu password diganti semua sesi lama otomatis tidak berlaku.
 * Batas percobaan login dicatat di database supaya berlaku di semua instance.
 */
const crypto = require('node:crypto');
const { getStore } = require('./store');
const { ensureSeeded } = require('./seed');

const SESSION_MS = (Number(process.env.SESSION_HOURS) || 8) * 3600 * 1000;
const MAX_FAIL = 10;
const LOCK_MS = 15 * 60 * 1000;
const db = () => getStore();

function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [salt, h] = String(stored || '').split(':');
  if (!salt || !h) return false;
  const test = crypto.scryptSync(pw, salt, 64);
  const ref = Buffer.from(h, 'hex');
  return ref.length === test.length && crypto.timingSafeEqual(ref, test);
}
const fingerprint = (hash) => crypto.createHash('sha256').update(String(hash)).digest('base64url').slice(0, 16);

/**
 * Akun admin. ADMIN_PASSWORD dipakai untuk membuat akun pertama kali. Setelah itu password
 * diganti lewat menu Akun. Bila lupa password, isi ADMIN_RESET=1 sementara supaya
 * ADMIN_PASSWORD berlaku lagi, lalu hapus ADMIN_RESET.
 */
let accountReady;
async function getAccount() {
  await ensureSeeded();
  if (!accountReady) {
    accountReady = (async () => {
      const user = process.env.ADMIN_USER || 'admin';
      const envPw = process.env.ADMIN_PASSWORD;
      let acc = await db().getSetting('admin');
      if (envPw && (!acc || (process.env.ADMIN_RESET === '1' && (acc.user !== user || !verifyPassword(envPw, acc.hash))))) {
        acc = { user, hash: hashPassword(envPw) };
        await db().setSetting('admin', acc);
      } else if (!acc) {
        const pw = crypto.randomBytes(9).toString('base64url');
        acc = { user, hash: hashPassword(pw) };
        await db().setSetting('admin', acc);
        console.log('\n================ AKUN ADMIN DIBUAT ================');
        console.log(`  username : ${user}`);
        console.log(`  password : ${pw}`);
        console.log('  Simpan password ini, lalu ganti lewat menu Akun di /admin');
        console.log('===================================================\n');
      }
    })();
    accountReady.catch(() => { accountReady = null; });
  }
  await accountReady;
  return db().getSetting('admin');
}

let secretCache;
async function secret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (secretCache) return secretCache;
  let s = await db().getSetting('session_secret');
  if (!s) { s = crypto.randomBytes(32).toString('base64url'); await db().setSetting('session_secret', s); }
  return (secretCache = s);
}
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest('base64url');

async function makeToken(acc) {
  const payload = Buffer.from(JSON.stringify({ u: acc.user, f: fingerprint(acc.hash), exp: Date.now() + SESSION_MS })).toString('base64url');
  return `${payload}.${hmac(await secret(), payload)}`;
}

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function cookieFlags(req) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  return `Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}

async function currentUser(req) {
  const t = parseCookies(req).sid;
  if (!t || !t.includes('.')) return null;
  const [payload, sig] = t.split('.');
  const want = hmac(await secret(), payload);
  if (!sig || sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  let p;
  try { p = JSON.parse(Buffer.from(payload, 'base64url').toString()); } catch { return null; }
  if (!p || Date.now() > p.exp) return null;
  const acc = await getAccount();
  if (!acc || p.u !== acc.user || p.f !== fingerprint(acc.hash)) return null;
  return acc.user;
}

// ---------- batas percobaan login (per IP, disimpan di database) ----------
const failKey = (ip) => `login_fail:${crypto.createHash('sha256').update(String(ip)).digest('hex').slice(0, 24)}`;
async function tooMany(ip) {
  const a = await db().getSetting(failKey(ip));
  return !!a && a.n >= MAX_FAIL && Date.now() < a.until;
}
async function noteFail(ip) {
  const k = failKey(ip);
  const a = (await db().getSetting(k)) || { n: 0, until: 0 };
  if (Date.now() > a.until) a.n = 0;
  a.n += 1; a.until = Date.now() + LOCK_MS;
  await db().setSetting(k, a);
}

async function login(req, res) {
  const ip = req.ip;
  if (await tooMany(ip)) return res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.' });
  const { username, password } = req.body || {};
  const acc = await getAccount();
  if (!acc || username !== acc.user || !verifyPassword(String(password || ''), acc.hash)) {
    await noteFail(ip);
    return res.status(401).json({ error: 'Username atau password salah.' });
  }
  await db().deleteSetting(failKey(ip));
  res.setHeader('Set-Cookie', `sid=${await makeToken(acc)}; ${cookieFlags(req)}; Max-Age=${SESSION_MS / 1000}`);
  res.json({ user: acc.user });
}

function logout(req, res) {
  res.setHeader('Set-Cookie', `sid=; ${cookieFlags(req)}; Max-Age=0`);
  res.json({ ok: true });
}

/** Middleware: wajib login. Permintaan yang mengubah data juga wajib header X-Requested-With (lapis anti-CSRF). */
async function requireAdmin(req, res, next) {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'Silakan login dulu.' });
  if (req.method !== 'GET' && req.get('X-Requested-With') !== 'fetch') {
    return res.status(403).json({ error: 'Permintaan ditolak.' });
  }
  req.adminUser = user;
  next();
}

async function changePassword(req, res) {
  const { lama, baru } = req.body || {};
  const acc = await getAccount();
  if (!verifyPassword(String(lama || ''), acc.hash)) return res.status(400).json({ error: 'Password lama salah.' });
  if (!baru || String(baru).length < 8) return res.status(400).json({ error: 'Password baru minimal 8 karakter.' });
  const next = { ...acc, hash: hashPassword(String(baru)) };
  await db().setSetting('admin', next);
  // sesi lama otomatis gugur (sidik password berubah), beri cookie baru untuk sesi ini
  res.setHeader('Set-Cookie', `sid=${await makeToken(next)}; ${cookieFlags(req)}; Max-Age=${SESSION_MS / 1000}`);
  res.json({ ok: true });
}

module.exports = { login, logout, currentUser, requireAdmin, changePassword, getAccount };
