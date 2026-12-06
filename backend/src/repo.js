/**
 * Akses data + validasi. Bentuk keluaran sama persis dengan file di frontend/data
 * (lihat docs/API_CONTRACT.md) supaya front end tidak perlu diubah.
 * Semua fungsi async karena penyimpanannya bisa SQLite (lokal) atau Supabase (online).
 */
const { getStore } = require('./store');
const { DEFAULT_IDENTITAS, ensureSeeded } = require('./seed');
const { cleanKonten, defaultKonten } = require('./konten');

const db = () => getStore();
class ValidationError extends Error {
  constructor(msg) { super(msg); this.status = 400; }
}

const TIPE = ['rumah', 'ruko', 'kavling'];
const str = (v, max = 300) => (v === undefined || v === null || String(v).trim() === '') ? null : String(v).trim().slice(0, max);
function num(v, label, { required = false, min = -Infinity, max = Infinity, desimal = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw new ValidationError(`${label} wajib diisi.`);
    return null;
  }
  // terima format Indonesia "1.250.000,5" maupun "1250000.5".
  // Koordinat dan elevasi (desimal) tidak pernah memakai titik ribuan: "-6.239" tetap -6,239, bukan -6239.
  let s = String(v).trim();
  if (desimal) s = s.replace(',', '.');
  else if (/^-?[\d.]+,\d+$/.test(s) || /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  if (!Number.isFinite(n)) throw new ValidationError(`${label} harus berupa angka.`);
  if (n < min || n > max) throw new ValidationError(`${label} di luar rentang (${min} s.d. ${max}).`);
  return n;
}
const safeId = (v, prefix) => {
  const s = str(v, 40);
  if (s && !/^[A-Za-z0-9_-]+$/.test(s)) throw new ValidationError('ID hanya boleh huruf, angka, - dan _.');
  return s || `${prefix}-${Date.now().toString(36).toUpperCase()}`;
};

// ======================= IDENTITAS =======================
const ID_FIELDS = Object.keys(DEFAULT_IDENTITAS);
async function getIdentity() {
  await ensureSeeded();
  return { ...DEFAULT_IDENTITAS, ...((await db().getSetting('identitas')) || {}) };
}
async function updateIdentity(body) {
  const cur = await getIdentity();
  for (const k of ID_FIELDS) if (k in body) cur[k] = str(body[k]);
  if (cur.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cur.email)) throw new ValidationError('Format email tidak valid.');
  await db().setSetting('identitas', cur);
  return cur;
}

// ======================= KONTEN ARTIKEL =======================
async function getKonten() {
  await ensureSeeded();
  return cleanKonten((await db().getSetting('konten')) || defaultKonten());
}
async function updateKonten(body) {
  const k = cleanKonten(body || {});
  await db().setSetting('konten', k);
  return k;
}

// ======================= LISTING =======================
const LISTING_COLS = ['id', 'nama', 'tipe', 'tahun', 'zona', 'lat', 'lng', 'luas_tanah', 'luas_bangunan', 'harga_m2', 'harga_total'];

function cleanListing(b, existingId) {
  const tipe = str(b.tipe)?.toLowerCase();
  if (!TIPE.includes(tipe)) throw new ValidationError('Jenis harus rumah, ruko, atau kavling.');
  const d = {
    id: existingId || safeId(b.id, 'LS'),
    nama: str(b.nama, 150) || (() => { throw new ValidationError('Nama wajib diisi.'); })(),
    tipe,
    tahun: num(b.tahun, 'Tahun', { required: true, min: 1990, max: 2100 }),
    zona: str(b.zona, 60),
    lat: num(b.lat, 'Latitude', { required: true, min: -90, max: 90, desimal: true }),
    lng: num(b.lng, 'Longitude', { required: true, min: -180, max: 180, desimal: true }),
    luas_tanah: num(b.luas_tanah, 'Luas tanah', { required: true, min: 1 }),
    luas_bangunan: num(b.luas_bangunan, 'Luas bangunan', { min: 0 }) || 0,
    harga_m2: num(b.harga_m2, 'Harga per m²', { min: 0 }),
    harga_total: num(b.harga_total, 'Harga total', { min: 0 }),
  };
  // Salah satu harga cukup diisi, yang lain dihitung otomatis dari luas tanah
  if (d.harga_m2 == null && d.harga_total == null) throw new ValidationError('Isi harga per m² atau harga total.');
  if (d.harga_m2 == null) d.harga_m2 = Math.round(d.harga_total / d.luas_tanah);
  if (d.harga_total == null) d.harga_total = Math.round(d.harga_m2 * d.luas_tanah);
  return d;
}

async function listListings() {
  await ensureSeeded();
  return (await db().list('listings')).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
async function createListing(b) {
  const d = cleanListing(b);
  await ensureSeeded();
  if (await db().get('listings', d.id)) throw new ValidationError(`ID ${d.id} sudah dipakai.`);
  return db().upsert('listings', d);
}
async function updateListing(id, b) {
  if (!(await db().get('listings', id))) return null;
  return db().upsert('listings', cleanListing(b, id));
}
async function deleteListing(id) {
  return db().remove('listings', id);
}
/** Import banyak baris sekaligus. mode: 'append' (tambah/perbarui) | 'replace' (hapus semua dulu) */
async function importListings(rows, mode) {
  const errors = [];
  const clean = [];
  rows.forEach((r, i) => {
    try { clean.push(cleanListing(r)); } catch (e) { errors.push(`Baris ${i + 2}: ${e.message}`); }
  });
  if (errors.length) throw new ValidationError(`Import dibatalkan, ada ${errors.length} baris bermasalah:\n` + errors.slice(0, 15).join('\n'));
  const ids = new Set();
  for (const d of clean) {
    if (ids.has(d.id)) throw new ValidationError(`Import dibatalkan, ID ${d.id} muncul lebih dari sekali di file.`);
    ids.add(d.id);
  }
  await ensureSeeded();
  return db().importListings(clean, mode === 'replace');
}

// ======================= GRID =======================
async function getGrid() {
  await ensureSeeded();
  return (await db().getSetting('grid')) || { type: 'FeatureCollection', meta: { tahun: [], tipe: TIPE }, features: [] };
}
/** Validasi GeoJSON grid: tiap fitur wajib punya properties.harga_m2[tipe][tahun]. */
async function setGrid(gj) {
  if (!gj || gj.type !== 'FeatureCollection' || !Array.isArray(gj.features) || !gj.features.length) {
    throw new ValidationError('File harus GeoJSON FeatureCollection dan berisi minimal satu fitur.');
  }
  const years = new Set();
  gj.features.forEach((f, i) => {
    const g = f.geometry?.type;
    if (g !== 'Polygon' && g !== 'MultiPolygon') throw new ValidationError(`Fitur ke-${i + 1} harus Polygon/MultiPolygon.`);
    const p = f.properties || (f.properties = {});
    p.id = str(p.id, 40) || `HX-${String(i + 1).padStart(3, '0')}`;
    p.zona = str(p.zona, 60) || '-';
    p.jumlah_listing = Number(p.jumlah_listing) || 0;
    if (!p.harga_m2 || typeof p.harga_m2 !== 'object') throw new ValidationError(`Fitur ${p.id}: properti harga_m2 tidak ada.`);
    for (const t of TIPE) {
      const per = p.harga_m2[t];
      if (!per || typeof per !== 'object') throw new ValidationError(`Fitur ${p.id}: harga_m2.${t} tidak ada.`);
      Object.entries(per).forEach(([y, v]) => {
        if (!/^\d{4}$/.test(y)) throw new ValidationError(`Fitur ${p.id}: tahun "${y}" tidak valid.`);
        if (v !== null && !Number.isFinite(Number(v))) throw new ValidationError(`Fitur ${p.id}: harga ${t} ${y} bukan angka.`);
        years.add(Number(y));
      });
    }
  });
  const tahun = [...years].sort((a, b) => a - b);
  const out = {
    type: 'FeatureCollection',
    meta: { ...(gj.meta || {}), tahun, tipe: TIPE, diperbarui: new Date().toISOString().slice(0, 10) },
    features: gj.features,
  };
  await db().setSetting('grid', out);
  return { jumlah: out.features.length, tahun };
}

// ======================= MODEL 3D =======================
function rowToModel(r) {
  return {
    id: r.id, nama: r.nama, file: r.file, poster: r.poster || '', lat: r.lat, lng: r.lng, tipe: r.tipe,
    deskripsi: r.deskripsi || '', akuisisi: r.akuisisi || {}, hotspots: r.hotspots || [],
  };
}
async function listModels() {
  await ensureSeeded();
  return (await db().list('models'))
    .sort((a, b) => (a.urutan || 0) - (b.urutan || 0) || (a.id < b.id ? -1 : 1)).map(rowToModel);
}
async function getModel(id) {
  const r = await db().get('models', id);
  return r ? rowToModel(r) : null;
}
function cleanModel(b, existing) {
  const ak = b.akuisisi || {};
  const hs = Array.isArray(b.hotspots) ? b.hotspots : [];
  const vec = /^-?\d+(\.\d+)?(e-?\d+)?m? -?\d+(\.\d+)?(e-?\d+)?m? -?\d+(\.\d+)?(e-?\d+)?m?$/i;
  return {
    id: existing?.id || safeId(b.id, 'M3D'),
    nama: str(b.nama, 150) || (() => { throw new ValidationError('Nama model wajib diisi.'); })(),
    file: str(b.file, 500) || existing?.file || (() => { throw new ValidationError('File model (.glb) wajib diunggah.'); })(),
    poster: str(b.poster, 500),
    lat: num(b.lat, 'Latitude', { required: true, min: -90, max: 90, desimal: true }),
    lng: num(b.lng, 'Longitude', { required: true, min: -180, max: 180, desimal: true }),
    tipe: TIPE.includes(b.tipe) ? b.tipe : null,
    deskripsi: str(b.deskripsi, 2000),
    akuisisi: {
      tanggal: str(ak.tanggal, 30), wahana: str(ak.wahana, 100),
      jumlah_foto: num(ak.jumlah_foto, 'Jumlah foto', { min: 0 }),
      gsd_cm: num(ak.gsd_cm, 'GSD', { min: 0, desimal: true }),
      jumlah_face: num(ak.jumlah_face, 'Jumlah face', { min: 0 }),
      software: str(ak.software, 100) || 'Agisoft Metashape',
    },
    hotspots: hs.slice(0, 30).map((h, i) => {
      const label = str(h.label, 80);
      if (!label) throw new ValidationError(`Label ke-${i + 1} belum diberi nama.`);
      if (!vec.test(String(h.posisi || '').trim())) throw new ValidationError(`Posisi label "${label}" tidak valid (format: "x y z" dalam meter).`);
      const normal = String(h.normal || '0m 1m 0m').trim();
      return { posisi: String(h.posisi).trim(), normal: vec.test(normal) ? normal : '0m 1m 0m', label };
    }),
    urutan: num(b.urutan, 'Urutan') ?? existing?.urutan ?? 0,
  };
}
async function saveModel(m) {
  return rowToModel(await db().upsert('models', m));
}
async function deleteModel(id) {
  return db().remove('models', id);
}

// ======================= RASTER (ortomosaik / DEM) =======================
function rowToRaster(r) {
  const o = { id: r.id, nama: r.nama, jenis: r.jenis, format: r.format, url: r.url, bounds: r.bounds, tanggal: r.tanggal };
  if (r.tms) o.tms = true;
  if (r.max_zoom != null) o.max_zoom = r.max_zoom;
  if (r.legenda) o.legenda = r.legenda;
  return o;
}
async function listRasters() {
  await ensureSeeded();
  return (await db().list('rasters'))
    .sort((a, b) => (a.jenis === b.jenis ? (a.id < b.id ? -1 : 1) : a.jenis === 'ortho' ? -1 : 1)).map(rowToRaster);
}
async function getRaster(id) {
  const r = await db().get('rasters', id);
  return r ? rowToRaster(r) : null;
}
function cleanRaster(b, existing) {
  const jenis = b.jenis === 'dem' ? 'dem' : b.jenis === 'ortho' ? 'ortho' : null;
  if (!jenis) throw new ValidationError('Jenis harus ortho atau dem.');
  const format = b.format === 'tiles' ? 'tiles' : 'image';
  const bd = b.bounds || [];
  const s = num(bd[0]?.[0], 'Batas selatan', { required: true, min: -90, max: 90, desimal: true });
  const w = num(bd[0]?.[1], 'Batas barat', { required: true, min: -180, max: 180, desimal: true });
  const n = num(bd[1]?.[0], 'Batas utara', { required: true, min: -90, max: 90, desimal: true });
  const e = num(bd[1]?.[1], 'Batas timur', { required: true, min: -180, max: 180, desimal: true });
  if (s >= n) throw new ValidationError('Batas selatan harus lebih kecil dari batas utara.');
  if (w >= e) throw new ValidationError('Batas barat harus lebih kecil dari batas timur.');
  let legenda = null;
  if (jenis === 'dem') {
    const lg = b.legenda || {};
    legenda = {
      min: num(lg.min, 'Elevasi minimum', { desimal: true }) ?? 0,
      max: num(lg.max, 'Elevasi maksimum', { desimal: true }) ?? 1,
      satuan: str(lg.satuan, 30) || 'm',
      warna: Array.isArray(lg.warna) && lg.warna.every((c) => /^#[0-9a-f]{6}$/i.test(c)) ? lg.warna
        : ['#2c7bb6', '#abd9e9', '#ffffbf', '#fdae61', '#d7191c'],
    };
  }
  const url = str(b.url, 500) || existing?.url;
  if (!url) throw new ValidationError(format === 'tiles' ? 'Isi pola URL tile.' : 'Unggah file gambar.');
  if (format === 'tiles' && !/\{z\}.*\{x\}.*\{y\}/.test(url)) throw new ValidationError('URL tile harus memuat {z}, {x}, dan {y}.');
  return {
    id: existing?.id || safeId(b.id, jenis.toUpperCase()), nama: str(b.nama, 150) || (jenis === 'ortho' ? 'Ortomosaik' : 'DEM'),
    jenis, format, url, bounds: [[s, w], [n, e]], tms: !!b.tms,
    max_zoom: num(b.max_zoom, 'Zoom maksimum', { min: 1, max: 24 }), legenda, tanggal: str(b.tanggal, 30),
  };
}
async function saveRaster(r) {
  return rowToRaster(await db().upsert('rasters', r));
}
async function deleteRaster(id) {
  return db().remove('rasters', id);
}

module.exports = {
  ValidationError, TIPE, LISTING_COLS,
  getIdentity, updateIdentity, getKonten, updateKonten,
  listListings, createListing, updateListing, deleteListing, importListings,
  getGrid, setGrid,
  listModels, getModel, cleanModel, saveModel, deleteModel,
  listRasters, getRaster, cleanRaster, saveRaster, deleteRaster,
};
