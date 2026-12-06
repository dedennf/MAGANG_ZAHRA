/**
 * Penyimpanan lokal: database SQLite (node:sqlite) + file di disk.
 * Dipakai saat menjalankan backend di laptop dan saat pengujian.
 *   database : <STORAGE_DIR>/data.db
 *   file     : <STORAGE_DIR>/uploads/...  (disajikan server di /uploads/...)
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { STORAGE_DIR, UPLOAD_DIR } = require('../paths');
const { COLS, JSON_COLS, BOOL_COLS } = require('./schema');

function createSqliteStore() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const db = new DatabaseSync(path.join(STORAGE_DIR, 'data.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(`
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS listings (
    id TEXT PRIMARY KEY, nama TEXT NOT NULL, tipe TEXT NOT NULL CHECK (tipe IN ('rumah','ruko','kavling')),
    tahun INTEGER NOT NULL, zona TEXT, lat REAL NOT NULL, lng REAL NOT NULL, luas_tanah REAL NOT NULL,
    luas_bangunan REAL DEFAULT 0, harga_m2 REAL NOT NULL, harga_total REAL NOT NULL, updated_at TEXT DEFAULT (datetime('now')));
  CREATE TABLE IF NOT EXISTS models (
    id TEXT PRIMARY KEY, nama TEXT NOT NULL, file TEXT NOT NULL, poster TEXT, lat REAL NOT NULL, lng REAL NOT NULL,
    tipe TEXT, deskripsi TEXT, akuisisi TEXT, hotspots TEXT, urutan INTEGER DEFAULT 0, updated_at TEXT DEFAULT (datetime('now')));
  CREATE TABLE IF NOT EXISTS rasters (
    id TEXT PRIMARY KEY, nama TEXT NOT NULL, jenis TEXT NOT NULL CHECK (jenis IN ('ortho','dem')),
    format TEXT NOT NULL CHECK (format IN ('image','tiles')), url TEXT NOT NULL, bounds TEXT NOT NULL,
    tms INTEGER DEFAULT 0, max_zoom INTEGER, legenda TEXT, tanggal TEXT, updated_at TEXT DEFAULT (datetime('now')));
  CREATE TABLE IF NOT EXISTS fasilitas (
    id TEXT PRIMARY KEY, kategori TEXT NOT NULL, tipe TEXT NOT NULL, nama TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL,
    sumber TEXT NOT NULL CHECK (sumber IN ('osm','survei','brosur')), osm_ref TEXT, catatan TEXT,
    tampil INTEGER NOT NULL DEFAULT 1, terverifikasi INTEGER NOT NULL DEFAULT 0, disunting INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT DEFAULT (datetime('now')));
  `);

  const toDb = (table, row) => COLS[table].map((c) => {
    const v = row[c];
    if (v === undefined || v === null) return null;
    if (JSON_COLS[table]?.includes(c)) return JSON.stringify(v);
    if (BOOL_COLS[table]?.includes(c)) return v ? 1 : 0;
    return v;
  });
  const fromDb = (table, r) => {
    if (!r) return null;
    const o = {};
    for (const c of COLS[table]) {
      let v = r[c];
      if (JSON_COLS[table]?.includes(c)) { try { v = v ? JSON.parse(v) : null; } catch { v = null; } }
      if (BOOL_COLS[table]?.includes(c)) v = !!v;
      o[c] = v;
    }
    return o;
  };
  const upsertSql = (table) => {
    const cols = COLS[table];
    return `INSERT INTO ${table} (${cols.join(',')}, updated_at) VALUES (${cols.map(() => '?').join(',')}, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET ${cols.slice(1).map((c) => `${c}=excluded.${c}`).join(',')}, updated_at=datetime('now')`;
  };
  const tx = (fn) => {
    db.exec('BEGIN');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  const check = (table) => { if (!COLS[table]) throw new Error(`Tabel tidak dikenal: ${table}`); };

  // ---------- file lokal ----------
  const abs = (p) => {
    const full = path.resolve(UPLOAD_DIR, p);
    if (!full.startsWith(UPLOAD_DIR + path.sep)) throw new Error('Path file tidak valid.');
    return full;
  };
  let uploadSecret;
  const sign = (s) => crypto.createHmac('sha256', uploadSecret || (uploadSecret = crypto.randomBytes(32))).update(s).digest('base64url');

  const files = {
    mode: 'local',
    /** URL tujuan unggah: PUT ke API lokal dengan tanda tangan berbatas waktu. */
    async createUpload({ path: p, maxBytes }) {
      const exp = Date.now() + 2 * 3600 * 1000;
      const q = new URLSearchParams({ path: p, exp: String(exp), max: String(maxBytes) });
      q.set('sig', sign(q.toString()));
      return { url: `/api/admin/uploads/put?${q}`, method: 'PUT', headers: { 'X-Requested-With': 'fetch' }, sameOrigin: true };
    },
    /** Dipanggil route PUT lokal: cek tanda tangan lalu tulis file. */
    acceptPut(query, buf) {
      const q = new URLSearchParams({ path: query.path || '', exp: query.exp || '', max: query.max || '' });
      const want = sign(q.toString());
      const got = String(query.sig || '');
      if (got.length !== want.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want))) return 'Tanda tangan unggah tidak valid.';
      if (Date.now() > Number(query.exp)) return 'Tautan unggah sudah kedaluwarsa.';
      if (buf.length > Number(query.max)) return 'Ukuran file melebihi batas.';
      const full = abs(query.path);
      if (fs.existsSync(full)) return 'File sudah ada.';
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, buf);
      return null;
    },
    publicUrl: (p) => `uploads/${p}`,
    pathFromUrl: (u) => (typeof u === 'string' && u.startsWith('uploads/') ? u.slice('uploads/'.length) : null),
    async stat(p) {
      try { const s = fs.statSync(abs(p)); return { size: s.size }; } catch { return null; }
    },
    async readHead(p, n) {
      try {
        const fd = fs.openSync(abs(p), 'r');
        const b = Buffer.alloc(n); const read = fs.readSync(fd, b, 0, n, 0); fs.closeSync(fd);
        return b.subarray(0, read);
      } catch { return null; }
    },
    async readText(p) { return fs.readFileSync(abs(p), 'utf8'); },
    async remove(p) { try { fs.rmSync(abs(p), { force: true }); } catch { /* abaikan */ } },
  };

  return {
    name: 'sqlite',
    async init() {},
    async getSetting(key) {
      const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
      return r ? JSON.parse(r.value) : null;
    },
    async setSetting(key, value) {
      db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run(key, JSON.stringify(value));
    },
    async deleteSetting(key) { db.prepare('DELETE FROM settings WHERE key = ?').run(key); },
    async list(table) { check(table); return db.prepare(`SELECT * FROM ${table}`).all().map((r) => fromDb(table, r)); },
    async get(table, id) { check(table); return fromDb(table, db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id)); },
    async upsert(table, row) { check(table); db.prepare(upsertSql(table)).run(...toDb(table, row)); return this.get(table, row.id); },
    async insertMissing(table, rows) {
      check(table);
      const st = db.prepare(`INSERT OR IGNORE INTO ${table} (${COLS[table].join(',')}) VALUES (${COLS[table].map(() => '?').join(',')})`);
      tx(() => rows.forEach((r) => st.run(...toDb(table, r))));
    },
    async remove(table, id) { check(table); return db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id).changes > 0; },
    /** Simpan banyak baris dalam satu transaksi. */
    async bulkUpsert(table, rows) {
      check(table);
      const st = db.prepare(upsertSql(table));
      tx(() => rows.forEach((r) => st.run(...toDb(table, r))));
      return rows.length;
    },
    async removeMany(table, ids) {
      check(table);
      const st = db.prepare(`DELETE FROM ${table} WHERE id = ?`);
      return tx(() => ids.reduce((n, id) => n + st.run(id).changes, 0));
    },
    async importListings(rows, replace) {
      const st = db.prepare(upsertSql('listings'));
      tx(() => {
        if (replace) db.exec('DELETE FROM listings');
        rows.forEach((r) => st.run(...toDb('listings', r)));
      });
      return rows.length;
    },
    files,
  };
}

module.exports = { createSqliteStore };
