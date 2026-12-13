/**
 * Akses data + validasi untuk identitas, model 3D, dan foto udara (lihat docs/API_CONTRACT.md).
 * Semua fungsi async karena penyimpanannya bisa SQLite (lokal) atau Supabase (online).
 */
const { getStore } = require('./store');
const { DEFAULT_IDENTITAS, ensureSeeded } = require('./seed');

const db = () => getStore();
class ValidationError extends Error {
  constructor(msg) { super(msg); this.status = 400; }
}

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

// ======================= MODEL 3D =======================
function rowToModel(r) {
  return {
    id: r.id, nama: r.nama, file: r.file, poster: r.poster || '', lat: r.lat, lng: r.lng, tipe: r.tipe,
    deskripsi: r.deskripsi || '', akuisisi: tanpaKamera(r.akuisisi), hotspots: r.hotspots || [],
    kamera: r.akuisisi?.kamera || null,
  };
}
// Sudut kamera awal (titik putar di objek utama) disimpan di kolom akuisisi (jsonb) supaya
// tabel models di Supabase tidak perlu kolom baru. Di API ia tampil terpisah sebagai "kamera".
function tanpaKamera(ak) { const o = { ...(ak || {}) }; delete o.kamera; return o; }
const VEC = /^-?\d+(\.\d+)?(e-?\d+)?m? -?\d+(\.\d+)?(e-?\d+)?m? -?\d+(\.\d+)?(e-?\d+)?m?$/i;
const ORBIT = /^-?\d+(\.\d+)?deg -?\d+(\.\d+)?deg (\d+(\.\d+)?(e-?\d+)?m|auto)$/i; // jarak "auto" = fit seluruh model
const FOV = /^\d+(\.\d+)?deg$/i;
const ORIENT = /^-?\d+(\.\d+)?deg -?\d+(\.\d+)?deg -?\d+(\.\d+)?deg$/i; // "roll pitch yaw" rotasi model
const PUTAR = /^-?\d+(\.\d+)?deg$/i; // kecepatan putar otomatis per detik
function cleanKamera(k) {
  if (!k || typeof k !== 'object') return null;
  const t = String(k.target || '').trim(), o = String(k.orbit || '').trim(), f = String(k.fov || '').trim();
  if (t && !VEC.test(t)) throw new ValidationError('Titik putar kamera tidak valid (format: "x y z" dalam meter).');
  const pz = String(k.pusat || '').trim(), ori = String(k.orientasi || '').trim(), pt = String(k.putar || '').trim();
  if (pz && !VEC.test(pz)) throw new ValidationError('Pusat sumbu putar tidak valid (format: "x y z" dalam meter).');
  if (ori && !ORIENT.test(ori)) throw new ValidationError('Rotasi model tidak valid (format: "0deg 0deg 0deg").');
  if (pt && (!PUTAR.test(pt) || Math.abs(parseFloat(pt)) > 360)) throw new ValidationError('Kecepatan putar otomatis harus antara -360 dan 360 derajat per detik.');
  const out = {};
  if (t) out.target = t;
  if (pz) out.pusat = pz;
  // rotasi nol dan kecepatan bawaan tidak perlu disimpan
  if (ori && ori.split(/\s+/).some((v) => parseFloat(v) !== 0)) out.orientasi = ori;
  if (pt && parseFloat(pt) !== 14) out.putar = pt;
  if (ORBIT.test(o)) out.orbit = o;
  if (FOV.test(f)) out.fov = f;
  return Object.keys(out).length ? out : null;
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
  const vec = VEC;
  return {
    id: existing?.id || safeId(b.id, 'M3D'),
    nama: str(b.nama, 150) || (() => { throw new ValidationError('Nama model wajib diisi.'); })(),
    file: str(b.file, 500) || existing?.file || (() => { throw new ValidationError('File model (.glb) wajib diunggah.'); })(),
    poster: str(b.poster, 500),
    lat: num(b.lat, 'Latitude', { required: true, min: -90, max: 90, desimal: true }),
    lng: num(b.lng, 'Longitude', { required: true, min: -180, max: 180, desimal: true }),
    tipe: str(b.tipe, 60), // tipe unit, misalnya Pearl
    deskripsi: str(b.deskripsi, 2000),
    akuisisi: {
      tanggal: str(ak.tanggal, 30), wahana: str(ak.wahana, 100),
      jumlah_foto: num(ak.jumlah_foto, 'Jumlah foto', { min: 0 }),
      gsd_cm: num(ak.gsd_cm, 'GSD', { min: 0, desimal: true }),
      jumlah_face: num(ak.jumlah_face, 'Jumlah face', { min: 0 }),
      software: str(ak.software, 100) || 'Agisoft Metashape',
      ...(cleanKamera(b.kamera) ? { kamera: cleanKamera(b.kamera) } : {}),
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
  ValidationError, num,
  getIdentity, updateIdentity,
  listModels, getModel, cleanModel, saveModel, deleteModel,
  listRasters, getRaster, cleanRaster, saveRaster, deleteRaster,
};
