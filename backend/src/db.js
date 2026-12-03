/**
 * Database SQLite (bawaan Node >= 22.13, modul node:sqlite).
 * Satu file: storage/data.db. Saat pertama kali dibuat, isi awal diambil
 * dari data contoh di frontend/data agar web langsung tampil.
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { STORAGE_DIR, FRONTEND_DIR } = require('./paths');

fs.mkdirSync(STORAGE_DIR, { recursive: true });
const db = new DatabaseSync(path.join(STORAGE_DIR, 'data.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS listings (
  id            TEXT PRIMARY KEY,
  nama          TEXT NOT NULL,
  tipe          TEXT NOT NULL CHECK (tipe IN ('rumah','ruko','kavling')),
  tahun         INTEGER NOT NULL,
  zona          TEXT,
  lat           REAL NOT NULL,
  lng           REAL NOT NULL,
  luas_tanah    REAL NOT NULL,
  luas_bangunan REAL DEFAULT 0,
  harga_m2      REAL NOT NULL,
  harga_total   REAL NOT NULL,
  updated_at    TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS models (
  id        TEXT PRIMARY KEY,
  nama      TEXT NOT NULL,
  file      TEXT NOT NULL,
  poster    TEXT,
  lat       REAL NOT NULL,
  lng       REAL NOT NULL,
  tipe      TEXT,
  deskripsi TEXT,
  akuisisi  TEXT,   -- JSON
  hotspots  TEXT,   -- JSON array
  urutan    INTEGER DEFAULT 0,
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS rasters (
  id       TEXT PRIMARY KEY,
  nama     TEXT NOT NULL,
  jenis    TEXT NOT NULL CHECK (jenis IN ('ortho','dem')),
  format   TEXT NOT NULL CHECK (format IN ('image','tiles')),
  url      TEXT NOT NULL,
  bounds   TEXT NOT NULL,  -- JSON [[s,w],[n,e]]
  tms      INTEGER DEFAULT 0,
  max_zoom INTEGER,
  legenda  TEXT,           -- JSON
  tanggal  TEXT,
  updated_at TEXT DEFAULT (datetime('now'))
);
`);

// ---------- helper settings ----------
function getSetting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? JSON.parse(row.value) : fallback;
}
function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

// ---------- transaksi ----------
function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// ---------- isi awal ----------
const DEFAULT_IDENTITAS = {
  nama: null, panggilan: 'Zahra', nim: null, prodi: null, fakultas: null,
  universitas: 'Universitas Pendidikan Indonesia', email: null,
  tempat_magang: 'PT Jaya Real Property', divisi_magang: null, periode_magang: null,
  pembimbing_akademik: null, pembimbing_lapangan: null,
  logo_kampus: 'assets/logo/logo-upi.png', foto: null,
};

function readJSON(rel) {
  const p = path.join(FRONTEND_DIR, rel);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
}

function seedIfEmpty() {
  if (getSetting('seeded')) return;
  tx(() => {
    setSetting('identitas', DEFAULT_IDENTITAS);

    const grid = readJSON('data/grid.geojson');
    if (grid) setSetting('grid', grid);

    const listings = readJSON('data/listings.json');
    const insL = db.prepare(`INSERT OR IGNORE INTO listings
      (id,nama,tipe,tahun,zona,lat,lng,luas_tanah,luas_bangunan,harga_m2,harga_total)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    (listings?.data || []).forEach((d) => insL.run(d.id, d.nama, d.tipe, d.tahun, d.zona, d.lat, d.lng,
      d.luas_tanah, d.luas_bangunan || 0, d.harga_m2, d.harga_total));

    const models = readJSON('data/models.json');
    const insM = db.prepare(`INSERT OR IGNORE INTO models
      (id,nama,file,poster,lat,lng,tipe,deskripsi,akuisisi,hotspots,urutan) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    (models?.data || []).forEach((m, i) => insM.run(m.id, m.nama, m.file, m.poster || null, m.lat, m.lng,
      m.tipe || null, m.deskripsi || null, JSON.stringify(m.akuisisi || {}), JSON.stringify(m.hotspots || []), i));

    const rasters = readJSON('data/rasters.json');
    const insR = db.prepare(`INSERT OR IGNORE INTO rasters
      (id,nama,jenis,format,url,bounds,tms,max_zoom,legenda,tanggal) VALUES (?,?,?,?,?,?,?,?,?,?)`);
    (rasters?.data || []).forEach((r) => insR.run(r.id, r.nama, r.jenis, r.format, r.url, JSON.stringify(r.bounds),
      r.tms ? 1 : 0, r.max_zoom ?? null, r.legenda ? JSON.stringify(r.legenda) : null, r.tanggal ?? null));

    setSetting('seeded', true);
  });
}
seedIfEmpty();

module.exports = { db, getSetting, setSetting, tx, DEFAULT_IDENTITAS };
