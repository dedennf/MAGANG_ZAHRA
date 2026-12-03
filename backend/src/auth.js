/**
 * Login admin sederhana: satu akun, password di-hash (scrypt),
 * sesi disimpan di memori dengan cookie HttpOnly + SameSite=Strict.
 */
const crypto = require('node:crypto');
const { getSetting, setSetting } = require('./db');

const SESSION_MS = (Number(process.env.SESSION_HOURS) || 8) * 3600 * 1000;
const sessions = new Map(); // token -> { user, exp }

function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  const h = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${h}`;
}
function verifyPassword(pw, stored) {
  const [salt, h] = String(stored).split(':');
  if (!salt || !h) return false;
  const test = crypto.scryptSync(pw, salt, 64);
  const ref = Buffer.from(h, 'hex');
  return ref.length === test.length && crypto.timingSafeEqual(ref, test);
}

/** Siapkan akun admin saat server mulai. */
function initAdmin() {
  const user = process.env.ADMIN_USER || 'admin';
  const envPw = process.env.ADMIN_PASSWORD;
  let acc = getSetting('admin');
  if (envPw) {
    // Password dari environment selalu menang (berguna kalau lupa password)
    acc = { user, hash: hashPassword(envPw) };
    setSetting('admin', acc);
  } else if (!acc) {
    const pw = crypto.randomBytes(9).toString('base64url');
    acc = { user, hash: hashPassword(pw) };
    setSetting('admin', acc);
    console.log('\n================ AKUN ADMIN DIBUAT ================');
    console.log(`  username : ${user}`);
    console.log(`  password : ${pw}`);
    console.log('  Simpan password ini, lalu ganti lewat menu Akun di /admin');
    console.log('===================================================\n');
  }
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

// ---------- batas percobaan login (per IP) ----------
const attempts = new Map(); // ip -> { n, until }
function tooMany(ip) {
  const a = attempts.get(ip);
  return a && a.n >= 10 && Date.now() < a.until;
}
function noteFail(ip) {
  const a = attempts.get(ip) || { n: 0, until: 0 };
  if (Date.now() > a.until) { a.n = 0; }
  a.n += 1; a.until = Date.now() + 15 * 60 * 1000;
  attempts.set(ip, a);
}

function login(req, res) {
  const ip = req.ip;
  if (tooMany(ip)) return res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.' });
  const { username, password } = req.body || {};
  const acc = getSetting('admin');
  if (!acc || username !== acc.user || !verifyPassword(String(password || ''), acc.hash)) {
    noteFail(ip);
    return res.status(401).json({ error: 'Username atau password salah.' });
  }
  attempts.delete(ip);
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { user: acc.user, exp: Date.now() + SESSION_MS });
  res.setHeader('Set-Cookie', `sid=${token}; ${cookieFlags(req)}; Max-Age=${SESSION_MS / 1000}`);
  res.json({ user: acc.user });
}

function logout(req, res) {
  const t = parseCookies(req).sid;
  if (t) sessions.delete(t);
  res.setHeader('Set-Cookie', `sid=; ${cookieFlags(req)}; Max-Age=0`);
  res.json({ ok: true });
}

function currentUser(req) {
  const t = parseCookies(req).sid;
  const s = t && sessions.get(t);
  if (!s) return null;
  if (Date.now() > s.exp) { sessions.delete(t); return null; }
  return s.user;
}

/** Middleware: wajib login. Permintaan yang mengubah data juga wajib header X-Requested-With (lapis anti-CSRF). */
function requireAdmin(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Silakan login dulu.' });
  if (req.method !== 'GET' && req.get('X-Requested-With') !== 'fetch') {
    return res.status(403).json({ error: 'Permintaan ditolak.' });
  }
  req.adminUser = user;
  next();
}

function changePassword(req, res) {
  const { lama, baru } = req.body || {};
  const acc = getSetting('admin');
  if (!verifyPassword(String(lama || ''), acc.hash)) return res.status(400).json({ error: 'Password lama salah.' });
  if (!baru || String(baru).length < 8) return res.status(400).json({ error: 'Password baru minimal 8 karakter.' });
  setSetting('admin', { ...acc, hash: hashPassword(String(baru)) });
  res.json({ ok: true });
}

module.exports = { initAdmin, login, logout, currentUser, requireAdmin, changePassword };
