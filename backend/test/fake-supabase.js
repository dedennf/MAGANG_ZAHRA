/**
 * Tiruan kecil Supabase untuk pengujian driver online tanpa internet.
 * - Database: tabel dalam memori dengan aturan yang sama seperti supabase/schema.sql
 *   (NOT NULL, CHECK tipe/jenis/format, primary key), lewat API mirip supabase-js.
 * - Storage: server HTTP lokal yang meniru signed upload (PUT) dan URL publik (GET/HEAD + Range).
 * Hanya bagian yang dipakai backend/src/store/supabase.js yang ditiru.
 */
const http = require('node:http');
const crypto = require('node:crypto');

const RULES = {
  settings: { pk: 'key', notNull: ['value'] },
  listings: { pk: 'id', notNull: ['nama', 'tipe', 'tahun', 'lat', 'lng', 'luas_tanah', 'harga_m2', 'harga_total'], check: { tipe: ['rumah', 'ruko', 'kavling'] } },
  models: { pk: 'id', notNull: ['nama', 'file', 'lat', 'lng', 'akuisisi', 'hotspots', 'urutan'] },
  rasters: { pk: 'id', notNull: ['nama', 'jenis', 'format', 'url', 'bounds', 'tms'], check: { jenis: ['ortho', 'dem'], format: ['image', 'tiles'] } },
  fasilitas: { pk: 'id', notNull: ['kategori', 'tipe', 'nama', 'lat', 'lng', 'sumber', 'tampil', 'terverifikasi', 'disunting'], check: { sumber: ['osm', 'survei', 'brosur'] } },
};
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

function violation(table, row) {
  const r = RULES[table];
  for (const c of r.notNull) if (row[c] === null || row[c] === undefined) return { code: '23502', message: `null value in column "${c}" of relation "${table}" violates not-null constraint` };
  for (const [c, ok] of Object.entries(r.check || {})) if (!ok.includes(row[c])) return { code: '23514', message: `new row for relation "${table}" violates check constraint "${table}_${c}_check"` };
  return null;
}

function createFakeSupabase() {
  const db = Object.fromEntries(Object.keys(RULES).map((t) => [t, new Map()]));
  const objects = new Map(); // path -> Buffer
  const tokens = new Map(); // token -> path
  const buckets = new Map();
  let base = '';
  const calls = { rpc: 0, pages: 0 };

  class Query {
    constructor(table) { this.t = table; this.op = 'select'; this.eqs = []; this.ret = null; this.one = null; }
    select(cols) { if (this.op === 'select') this.cols = cols; else this.ret = cols || '*'; return this; }
    eq(c, v) { this.eqs.push([c, v]); return this; }
    in(c, vs) { this.ins = [c, new Set(vs)]; return this; }
    order(c) { this.ord = c; return this; }
    range(a, b) { this.rng = [a, b]; return this; }
    limit(n) { this.lim = n; return this; }
    single() { this.one = 'single'; return this; }
    maybeSingle() { this.one = 'maybe'; return this; }
    upsert(rows, opt = {}) { this.op = 'upsert'; this.rows = [].concat(rows); this.opt = opt; return this; }
    delete() { this.op = 'delete'; return this; }
    then(ok, bad) { return Promise.resolve().then(() => this.exec()).then(ok, bad); }

    project(row, cols) {
      if (!cols || cols === '*') return clone(row);
      return Object.fromEntries(cols.split(',').map((c) => [c.trim(), clone(row[c.trim()]) ?? null]));
    }
    finish(rows, cols) {
      const data = rows.map((r) => this.project(r, cols));
      if (this.one === 'single') return data.length === 1 ? { data: data[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'not single' } };
      if (this.one === 'maybe') return { data: data[0] ?? null, error: null };
      return { data, error: null };
    }
    exec() {
      const tbl = db[this.t];
      if (!tbl) return { data: null, error: { code: 'PGRST205', message: `Could not find the table 'public.${this.t}' in the schema cache` } };
      const pk = RULES[this.t].pk;
      const match = (r) => this.eqs.every(([c, v]) => r[c] === v) && (!this.ins || this.ins[1].has(r[this.ins[0]]));
      if (this.op === 'select') {
        let rows = [...tbl.values()].filter(match);
        if (this.ord) rows.sort((a, b) => (a[this.ord] < b[this.ord] ? -1 : a[this.ord] > b[this.ord] ? 1 : 0));
        if (this.rng) { calls.pages++; rows = rows.slice(this.rng[0], this.rng[1] + 1); }
        if (this.lim != null) rows = rows.slice(0, this.lim);
        return this.finish(rows, this.cols);
      }
      if (this.op === 'upsert') {
        const pending = [];
        for (const raw of this.rows) {
          const prev = tbl.get(raw[pk]);
          if (prev && this.opt.ignoreDuplicates) continue;
          const row = { ...(prev || {}), ...clone(raw) };
          const err = violation(this.t, row);
          if (err) return { data: null, error: err }; // satu pernyataan: gagal semua
          pending.push(row);
        }
        pending.forEach((r) => tbl.set(r[pk], r));
        return this.ret ? this.finish(pending, this.ret) : { data: null, error: null };
      }
      if (this.op === 'delete') {
        const gone = [...tbl.values()].filter(match);
        gone.forEach((r) => tbl.delete(r[pk]));
        return this.ret ? this.finish(gone, this.ret) : { data: null, error: null };
      }
      throw new Error('op tidak dikenal');
    }
  }

  /** Meniru fungsi import_listings di schema.sql: satu transaksi. */
  function importListings({ rows, replace_all }) {
    calls.rpc++;
    const tbl = db.listings;
    const next = replace_all ? new Map() : new Map(tbl);
    for (const raw of rows) {
      const row = { ...raw, luas_bangunan: raw.luas_bangunan ?? 0 };
      const err = violation('listings', row);
      if (err) return { data: null, error: err };
      next.set(row.id, row);
    }
    db.listings = next;
    return { data: rows.length, error: null };
  }

  const pathOf = (u, prefix) => decodeURIComponent(u.pathname.slice(prefix.length));
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, base);
    const bucket = [...buckets.keys()][0];
    const signPrefix = `/storage/v1/object/upload/sign/${bucket}/`;
    const pubPrefix = `/storage/v1/object/public/${bucket}/`;
    if (req.method === 'PUT' && u.pathname.startsWith(signPrefix)) {
      const p = pathOf(u, signPrefix);
      if (tokens.get(u.searchParams.get('token')) !== p) { res.writeHead(400); return res.end('{"error":"invalid signature"}'); }
      if (objects.has(p)) { res.writeHead(409); return res.end('{"error":"Duplicate"}'); }
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => { objects.set(p, Buffer.concat(chunks)); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ Key: p })); });
      return;
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && u.pathname.startsWith(pubPrefix)) {
      const buf = objects.get(pathOf(u, pubPrefix));
      if (!buf) { res.writeHead(404); return res.end(); }
      const m = /bytes=(\d+)-(\d+)/.exec(req.headers.range || '');
      if (m) {
        const part = buf.subarray(Number(m[1]), Number(m[2]) + 1);
        res.writeHead(206, { 'content-length': part.length, 'content-range': `bytes ${m[1]}-${m[1] + part.length - 1}/${buf.length}` });
        return res.end(req.method === 'HEAD' ? undefined : part);
      }
      res.writeHead(200, { 'content-length': buf.length });
      return res.end(req.method === 'HEAD' ? undefined : buf);
    }
    res.writeHead(404); res.end();
  });

  const client = {
    from: (t) => new Query(t),
    rpc: async (name, args) => (name === 'import_listings' ? importListings(args) : { data: null, error: { code: 'PGRST202', message: 'no function' } }),
    storage: {
      getBucket: async (b) => (buckets.has(b) ? { data: { id: b, public: buckets.get(b).public }, error: null } : { data: null, error: { message: 'Bucket not found' } }),
      createBucket: async (b, opt) => { buckets.set(b, { public: !!opt?.public }); return { data: { name: b }, error: null }; },
      updateBucket: async (b, opt) => { buckets.set(b, { public: !!opt?.public }); return { data: {}, error: null }; },
      from: (b) => ({
        async createSignedUploadUrl(p) {
          const token = crypto.randomBytes(12).toString('hex');
          tokens.set(token, p);
          return { data: { signedUrl: `${base}/storage/v1/object/upload/sign/${b}/${p}?token=${token}`, path: p, token }, error: null };
        },
        getPublicUrl: (p) => ({ data: { publicUrl: `${base}/storage/v1/object/public/${b}/${p}` } }),
        async download(p) { const buf = objects.get(p); return buf ? { data: new Blob([buf]), error: null } : { data: null, error: { message: 'Object not found' } }; },
        async remove(ps) { ps.forEach((p) => objects.delete(p)); return { data: ps, error: null }; },
      }),
    },
  };

  return {
    client, db, objects, calls, buckets,
    async start() {
      await new Promise((r) => server.listen(0, '127.0.0.1', r));
      base = `http://127.0.0.1:${server.address().port}`;
      return base;
    },
    stop: () => new Promise((r) => server.close(r)),
  };
}

module.exports = { createFakeSupabase };
