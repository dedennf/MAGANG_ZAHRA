/**
 * Penyimpanan online: Supabase (Postgres untuk data, Storage untuk file).
 * Dipakai di Vercel. Server memakai kunci rahasia (service role) yang melewati RLS,
 * sedangkan tabel dikunci RLS tanpa policy sehingga tidak bisa dibaca/ubah dari luar.
 *
 * Unggahan file tidak lewat server (batas body Vercel 4,5 MB). Server membuat
 * signed upload URL, browser mengirim file langsung ke Supabase Storage,
 * lalu server memeriksa file itu sebelum disimpan ke data.
 */
const { createClient } = require('@supabase/supabase-js');
const { COLS } = require('./schema');

class ConfigError extends Error {
  constructor(msg) { super(msg); this.status = 503; this.expose = true; }
}

/** Kunci publik (anon/publishable) tidak bisa dipakai server: RLS menolak semua akses. */
function keyProblem(key) {
  if (/^sb_publishable_/.test(key)) return 'publishable';
  const parts = String(key).split('.');
  if (parts.length === 3) {
    try {
      const role = JSON.parse(Buffer.from(parts[1], 'base64url').toString()).role;
      if (role && role !== 'service_role') return role;
    } catch { /* bukan JWT, biarkan Supabase yang menilai */ }
  }
  return null;
}

/** Terjemahkan error Supabase menjadi pesan yang menunjukkan cara memperbaikinya. */
function explain(error, what) {
  const msg = String(error.message || error.error || error.code || error);
  const detail = ` (Detail saat ${what}: ${msg})`;
  // Proyek gratis yang lama tidak dipakai di-pause Supabase. Permintaan lalu dijawab halaman HTML Cloudflare
  // (mis. 526 dari hibernation-pool), bukan JSON. Jangan tampilkan HTML mentah ke admin.
  if (/hibernation|project (is )?paused|<!doctype html|<html/i.test(msg)) {
    const kode = (msg.match(/Error code (\d{3})/i) || msg.match(/\b(5\d\d):/) || [])[1];
    return 'Proyek Supabase sedang di-pause (tidur karena lama tidak dipakai) atau belum bisa dihubungi. Buka dashboard Supabase, pilih proyeknya, klik "Restore project", tunggu beberapa menit sampai statusnya aktif, lalu muat ulang halaman ini.'
      + ` (Detail saat ${what}: Supabase menjawab halaman error${kode ? ` ${kode}` : ''}${/hibernation/i.test(msg) ? ' dari hibernation pool' : ''})`;
  }
  if (/invalid api key|invalid jwt|jwt|apikey|unauthorized|signature/i.test(msg)) {
    return 'Kunci Supabase ditolak. Pastikan SUPABASE_SERVICE_ROLE_KEY berisi kunci service_role atau secret (bukan anon/publishable) dari proyek yang sama dengan SUPABASE_URL.' + detail;
  }
  if (/fetch failed|enotfound|getaddrinfo|econnrefused|network/i.test(msg)) {
    return 'Server tidak bisa menghubungi SUPABASE_URL. Isi dengan Project URL, bentuknya https://xxxx.supabase.co (tanpa /rest/v1 dan bukan alamat dashboard).' + detail;
  }
  if (/permission denied for (table|schema|function)/i.test(msg)) {
    return 'Tabel belum memberi hak akses ke server. Jalankan ulang seluruh isi supabase/schema.sql versi terbaru di SQL Editor Supabase.' + detail;
  }
  if (/row-level security|row level security|permission denied/i.test(msg)) {
    return 'Akses ditolak oleh Supabase. Pastikan SUPABASE_SERVICE_ROLE_KEY berisi kunci service_role atau secret, bukan anon/publishable.' + detail;
  }
  return `Supabase (${what}): ${msg}`;
}

function createSupabaseStore({ url, key, bucket, client }) {
  if (!client) {
    if (/supabase\.com\/dashboard/i.test(url) || !/^https?:\/\/[^/]+$/i.test(url)) {
      throw new ConfigError('SUPABASE_URL tidak valid. Isi dengan Project URL dari Project Settings > Data API, bentuknya https://xxxx.supabase.co');
    }
    const kp = keyProblem(key);
    if (kp) throw new ConfigError(`SUPABASE_SERVICE_ROLE_KEY berisi kunci ${kp}. Ganti dengan kunci service_role (tab Legacy API Keys) atau secret key (sb_secret_...).`);
  }
  let sb = client;
  if (!sb) {
    try { sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }); } catch (e) { throw new ConfigError(`Konfigurasi Supabase tidak valid: ${e.message}`); }
  }
  const PAGE = 1000; // batas baris per permintaan PostgREST di Supabase

  const fail = (error, what) => {
    if (!error) return;
    if (error.code === 'PGRST205' || error.code === '42P01' || /does not exist|schema cache/i.test(error.message || '')) {
      throw new ConfigError('Tabel database belum dibuat. Jalankan file supabase/schema.sql di SQL Editor Supabase.');
    }
    console.error(`[WebGIS Vazza] Supabase gagal saat ${what}:`, error);
    const e = new Error(explain(error, what));
    e.status = 500;
    e.expose = true; // pesan Supabase tidak memuat kunci, aman ditampilkan ke admin
    throw e;
  };
  const pick = (table, row) => Object.fromEntries(COLS[table].map((c) => [c, row[c] === undefined ? null : row[c]]));
  const check = (table) => { if (!COLS[table]) throw new Error(`Tabel tidak dikenal: ${table}`); };

  // ---------- file (Supabase Storage) ----------
  const store = sb.storage.from(bucket);
  const publicPrefix = `${url}/storage/v1/object/public/${bucket}/`;
  const files = {
    mode: 'supabase',
    async createUpload({ path, contentType }) {
      const { data, error } = await store.createSignedUploadUrl(path);
      fail(error, 'membuat URL unggah');
      return {
        url: data.signedUrl, method: 'PUT',
        headers: { 'Content-Type': contentType || 'application/octet-stream', 'x-upsert': 'false', 'cache-control': 'max-age=31536000' },
        sameOrigin: false,
      };
    },
    publicUrl: (p) => store.getPublicUrl(p).data.publicUrl,
    pathFromUrl: (u) => (typeof u === 'string' && u.startsWith(publicPrefix) ? decodeURIComponent(u.slice(publicPrefix.length)) : null),
    async stat(p) {
      const res = await fetch(publicPrefix + p, { method: 'HEAD', cache: 'no-store' }).catch(() => null);
      if (!res || !res.ok) return null;
      return { size: Number(res.headers.get('content-length')) || 0 };
    },
    async readHead(p, n) {
      const res = await fetch(publicPrefix + p, { headers: { Range: `bytes=0-${n - 1}` }, cache: 'no-store' }).catch(() => null);
      if (!res || !(res.status === 200 || res.status === 206)) return null;
      return Buffer.from(await res.arrayBuffer()).subarray(0, n);
    },
    async readText(p) {
      const { data, error } = await store.download(p);
      fail(error, 'membaca file');
      return data.text();
    },
    async remove(p) { await store.remove([p]).catch(() => {}); },
  };

  return {
    name: 'supabase',
    /** Pastikan tabel sudah ada dan bucket publik tersedia. */
    async init() {
      const { error } = await sb.from('settings').select('key').limit(1);
      fail(error, 'cek tabel');
      const { data: b, error: be } = await sb.storage.getBucket(bucket);
      if (be || !b) {
        const { error: ce } = await sb.storage.createBucket(bucket, { public: true });
        if (ce && !/exists/i.test(ce.message || '')) fail(ce, 'membuat bucket');
      } else if (!b.public) {
        const { error: ue } = await sb.storage.updateBucket(bucket, { public: true });
        fail(ue, 'mengatur bucket publik');
      }
    },
    async getSetting(k) {
      const { data, error } = await sb.from('settings').select('value').eq('key', k).maybeSingle();
      fail(error, 'baca pengaturan');
      return data ? data.value : null;
    },
    async setSetting(k, value) {
      const { error } = await sb.from('settings').upsert({ key: k, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
      fail(error, 'simpan pengaturan');
    },
    async deleteSetting(k) {
      const { error } = await sb.from('settings').delete().eq('key', k);
      fail(error, 'hapus pengaturan');
    },
    async list(table) {
      check(table);
      const out = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await sb.from(table).select(COLS[table].join(',')).order('id').range(from, from + PAGE - 1);
        fail(error, `baca ${table}`);
        out.push(...data);
        if (data.length < PAGE) break;
      }
      return out;
    },
    async get(table, id) {
      check(table);
      const { data, error } = await sb.from(table).select(COLS[table].join(',')).eq('id', id).maybeSingle();
      fail(error, `baca ${table}`);
      return data;
    },
    async upsert(table, row) {
      check(table);
      const { data, error } = await sb.from(table).upsert({ ...pick(table, row), updated_at: new Date().toISOString() }, { onConflict: 'id' })
        .select(COLS[table].join(',')).single();
      fail(error, `simpan ${table}`);
      return data;
    },
    async insertMissing(table, rows) {
      check(table);
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await sb.from(table).upsert(rows.slice(i, i + 500).map((r) => pick(table, r)), { onConflict: 'id', ignoreDuplicates: true });
        fail(error, `isi awal ${table}`);
      }
    },
    async bulkUpsert(table, rows) {
      check(table);
      const now = new Date().toISOString();
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await sb.from(table).upsert(rows.slice(i, i + 500).map((r) => ({ ...pick(table, r), updated_at: now })), { onConflict: 'id' });
        fail(error, `simpan ${table}`);
      }
      return rows.length;
    },
    async removeMany(table, ids) {
      check(table);
      let n = 0;
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await sb.from(table).delete().in('id', ids.slice(i, i + 200)).select('id');
        fail(error, `hapus ${table}`);
        n += data.length;
      }
      return n;
    },
    async remove(table, id) {
      check(table);
      const { data, error } = await sb.from(table).delete().eq('id', id).select('id');
      fail(error, `hapus ${table}`);
      return data.length > 0;
    },
    files,
  };
}

module.exports = { createSupabaseStore, ConfigError, keyProblem, explain };
