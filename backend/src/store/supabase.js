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

function createSupabaseStore({ url, key, bucket, client }) {
  const sb = client || createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const PAGE = 1000; // batas baris per permintaan PostgREST di Supabase

  const fail = (error, what) => {
    if (!error) return;
    if (error.code === 'PGRST205' || error.code === '42P01' || /does not exist|schema cache/i.test(error.message || '')) {
      throw new ConfigError('Tabel database belum dibuat. Jalankan file supabase/schema.sql di SQL Editor Supabase.');
    }
    const e = new Error(`Supabase (${what}): ${error.message || error.code}`);
    e.status = 500;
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
    async remove(table, id) {
      check(table);
      const { data, error } = await sb.from(table).delete().eq('id', id).select('id');
      fail(error, `hapus ${table}`);
      return data.length > 0;
    },
    /** Satu transaksi di database (fungsi import_listings di schema.sql). */
    async importListings(rows, replace) {
      const { data, error } = await sb.rpc('import_listings', { rows: rows.map((r) => pick('listings', r)), replace_all: !!replace });
      fail(error, 'import listing');
      return Number(data) || rows.length;
    },
    files,
  };
}

module.exports = { createSupabaseStore, ConfigError };
