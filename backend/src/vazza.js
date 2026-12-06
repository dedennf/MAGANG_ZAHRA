/**
 * Data WebGIS Vazza Living: pengaturan lokasi dan wilayah, serta daftar fasilitas publik.
 * Fasilitas berasal dari OpenStreetMap (diperbarui lewat admin) dan bisa ditambah hasil survei lapangan.
 * Bagian ini sengaja terpisah dari ensureSeeded() utama supaya web lain tetap jalan
 * walau tabel fasilitas belum dibuat di Supabase.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { FRONTEND_DIR } = require('./paths');
const { getStore } = require('./store');
const osm = require('./osm');

const db = () => getStore();
class ValidationError extends Error {
  constructor(msg) { super(msg); this.status = 400; }
}

const KATEGORI = ['transportasi', 'pendidikan', 'kesehatan', 'ibadah', 'belanja', 'layanan', 'ruang', 'keuangan', 'spbu'];
const SUMBER = ['osm', 'survei', 'brosur'];

const DEFAULT_VAZZA = {
  nama: 'Vazza Living at Graha Raya',
  pusat: { lat: -6.257708, lng: 106.684198 },
  wilayah: { kota: 'Tangerang Selatan', kecamatan: 'Pondok Aren', kelurahan: 'Pondok Kacang Barat', sumber: 'Batas wilayah OpenStreetMap' },
  demografi: { penduduk: null, kepadatan: null, usia_produktif: null, tahun: null, sumber: 'BPS Kota Tangerang Selatan, Kecamatan Pondok Aren Dalam Angka' },
  radius_osm: 5000,
};

// ---------- validasi kecil ----------
const str = (v, max = 300) => (v === undefined || v === null || String(v).trim() === '') ? null : String(v).trim().slice(0, max);
function num(v, label, { required = false, min = -Infinity, max = Infinity, bulat = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw new ValidationError(`${label} wajib diisi.`);
    return null;
  }
  // koordinat dan angka di sini memakai titik desimal, koma juga diterima ("-6,25" -> -6.25)
  const s = String(v).trim().replace(',', '.');
  const n = Number(s);
  if (!Number.isFinite(n)) throw new ValidationError(`${label} harus berupa angka.`);
  if (n < min || n > max) throw new ValidationError(`${label} di luar rentang (${min} s.d. ${max}).`);
  return bulat ? Math.round(n) : n;
}
/** Angka populasi boleh ditulis dengan titik ribuan ("48.120"). */
function jumlah(v, label) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim().replace(/[.\s]/g, '').replace(',', '.');
  return num(s, label, { min: 0 });
}

function cleanSettings(b, old = DEFAULT_VAZZA) {
  const p = b.pusat || {};
  const w = b.wilayah || {};
  const d = b.demografi || {};
  return {
    nama: str(b.nama, 150) || old.nama,
    pusat: {
      lat: num(p.lat, 'Latitude titik pusat', { required: true, min: -90, max: 90 }),
      lng: num(p.lng, 'Longitude titik pusat', { required: true, min: -180, max: 180 }),
    },
    wilayah: { kota: str(w.kota, 100), kecamatan: str(w.kecamatan, 100), kelurahan: str(w.kelurahan, 100), sumber: str(w.sumber, 200) },
    demografi: {
      penduduk: jumlah(d.penduduk, 'Jumlah penduduk'),
      kepadatan: jumlah(d.kepadatan, 'Kepadatan'),
      usia_produktif: num(d.usia_produktif, 'Usia produktif', { min: 0, max: 100 }),
      tahun: num(d.tahun, 'Tahun data', { min: 1990, max: 2100, bulat: true }),
      sumber: str(d.sumber, 300),
    },
    radius_osm: num(b.radius_osm, 'Radius OSM', { min: 500, max: 10000, bulat: true }) ?? old.radius_osm ?? 5000,
  };
}

const safeId = (v) => {
  const s = str(v, 60);
  if (s && !/^[A-Za-z0-9_-]+$/.test(s)) throw new ValidationError('ID hanya boleh huruf, angka, - dan _.');
  return s;
};

/** Validasi fasilitas dari form admin. existing = baris lama (untuk sunting). */
function cleanFasilitas(b, existing) {
  const kategori = b.kategori ?? b.cat;
  if (!KATEGORI.includes(kategori)) throw new ValidationError(`Kategori harus salah satu dari: ${KATEGORI.join(', ')}.`);
  const sumber = existing?.sumber || (SUMBER.includes(b.sumber) ? b.sumber : 'survei');
  return {
    id: existing?.id || safeId(b.id) || `SRV-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    kategori,
    tipe: str(b.tipe ?? b.type, 60) || (() => { throw new ValidationError('Tipe fasilitas wajib diisi (misalnya Masjid, SD, Minimarket).'); })(),
    nama: str(b.nama, 150) || (() => { throw new ValidationError('Nama fasilitas wajib diisi.'); })(),
    lat: num(b.lat, 'Latitude', { required: true, min: -90, max: 90 }),
    lng: num(b.lng, 'Longitude', { required: true, min: -180, max: 180 }),
    sumber,
    osm_ref: existing?.osm_ref ?? null,
    catatan: str(b.catatan, 500),
    tampil: b.tampil === undefined ? (existing ? existing.tampil : true) : !!b.tampil,
    terverifikasi: b.terverifikasi === undefined ? (existing ? existing.terverifikasi : false) : !!b.terverifikasi,
    // fasilitas OSM yang disunting admin tidak ditimpa saat "Perbarui dari OSM"
    disunting: sumber === 'osm' ? true : false,
  };
}

/** Bentuk baris database untuk front end (sama dengan data statis: cat, type). */
const toPublic = (r) => ({
  id: r.id, cat: r.kategori, type: r.tipe, nama: r.nama, lat: r.lat, lng: r.lng,
  sumber: r.sumber, terverifikasi: !!r.terverifikasi,
});
const toAdmin = (r) => ({ ...toPublic(r), osm: r.osm_ref, catatan: r.catatan || '', tampil: !!r.tampil, disunting: !!r.disunting });

// ---------- isi awal dari frontend/js/fasilitas-osm.js ----------
const OSM_FILE = path.join(FRONTEND_DIR, 'js', 'fasilitas-osm.js');
function readStaticOsm() {
  try {
    const txt = fs.readFileSync(OSM_FILE, 'utf8');
    const m = txt.match(/window\.VAZZA_OSM\s*=\s*([\s\S]*?);\s*$/);
    const data = m ? JSON.parse(m[1]) : null;
    return data && Array.isArray(data.fasilitas) ? data : null;
  } catch { return null; }
}
const osmRow = (f, prev) => ({
  id: f.id, kategori: f.cat, tipe: f.type, nama: f.nama, lat: f.lat, lng: f.lng,
  sumber: 'osm', osm_ref: f.osm || null, catatan: prev?.catatan ?? null,
  tampil: prev ? !!prev.tampil : true, terverifikasi: prev ? !!prev.terverifikasi : false, disunting: false,
});

let ready;
function ensureVazza() {
  if (!ready) {
    ready = (async () => {
      const s = db();
      await s.init();
      if (!(await s.getSetting('vazza'))) await s.setSetting('vazza', DEFAULT_VAZZA);
      if (await s.getSetting('vazza_seeded')) return;
      const data = readStaticOsm();
      if (data) {
        await s.insertMissing('fasilitas', data.fasilitas.filter((f) => KATEGORI.includes(f.cat)).map((f) => osmRow(f)));
        await s.setSetting('vazza_osm', { ...data.meta, server: 'data awal (file statis)' });
      }
      await s.setSetting('vazza_seeded', true);
    })();
    ready.catch(() => { ready = null; });
  }
  return ready;
}

async function getSettings() {
  await ensureVazza();
  return { ...DEFAULT_VAZZA, ...((await db().getSetting('vazza')) || {}) };
}
async function updateSettings(b) {
  const old = await getSettings();
  const next = cleanSettings({ ...old, ...b, pusat: { ...old.pusat, ...(b.pusat || {}) } }, old);
  await db().setSetting('vazza', next);
  return next;
}
async function getOsmMeta() { await ensureVazza(); return (await db().getSetting('vazza_osm')) || null; }

async function listFasilitas({ semua = false } = {}) {
  await ensureVazza();
  const [rows, set] = [await db().list('fasilitas'), await getSettings()];
  const c = [set.pusat.lat, set.pusat.lng];
  return rows.filter((r) => semua || r.tampil)
    .map((r) => ({ r, d: osm.haversine(c, [r.lat, r.lng]) }))
    .sort((a, b) => a.d - b.d)
    .map(({ r }) => (semua ? toAdmin(r) : toPublic(r)));
}
async function getFasilitas(id) { await ensureVazza(); return db().get('fasilitas', id); }
async function saveFasilitas(b, id) {
  await ensureVazza();
  const existing = id ? await db().get('fasilitas', id) : null;
  if (id && !existing) { const e = new Error('Fasilitas tidak ditemukan.'); e.status = 404; throw e; }
  const row = cleanFasilitas(b, existing);
  if (!existing && (await db().get('fasilitas', row.id))) throw new ValidationError(`ID ${row.id} sudah dipakai.`);
  return toAdmin(await db().upsert('fasilitas', row));
}
async function deleteFasilitas(id) { await ensureVazza(); return db().remove('fasilitas', id); }

/**
 * Ambil ulang dari OSM. Aturan penggabungan:
 * - fasilitas OSM yang belum disunting diperbarui (status tampil/terverifikasi dan catatan dipertahankan)
 * - fasilitas OSM yang sudah disunting admin dibiarkan
 * - fasilitas OSM lama yang hilang dari OSM dihapus, kecuali yang sudah disunting
 * - hasil survei dan brosur tidak disentuh
 */
async function refreshFromOsm({ fetchImpl } = {}) {
  await ensureVazza();
  const set = await getSettings();
  const center = [set.pusat.lat, set.pusat.lng];
  const radius = set.radius_osm || 5000;
  const { json, url } = await osm.fetchOverpass(osm.buildQuery(center, radius), { totalMs: 50000, fetchImpl });
  const baru = osm.toFacilities(json, center);
  const lama = new Map((await db().list('fasilitas')).filter((r) => r.sumber === 'osm').map((r) => [r.id, r]));
  const tulis = [];
  let dipertahankan = 0;
  for (const f of baru) {
    const prev = lama.get(f.id);
    lama.delete(f.id);
    if (prev?.disunting) { dipertahankan++; continue; }
    tulis.push(osmRow(f, prev));
  }
  const hapus = [...lama.values()].filter((r) => !r.disunting).map((r) => r.id);
  dipertahankan += lama.size - hapus.length;
  await db().bulkUpsert('fasilitas', tulis);
  await db().removeMany('fasilitas', hapus);
  const meta = {
    sumber: 'OpenStreetMap via Overpass API', lisensi: 'ODbL 1.0, © OpenStreetMap contributors',
    diambil: new Date().toISOString().slice(0, 10), radius_m: radius, pusat: center, jumlah: baru.length, server: new URL(url).host,
  };
  await db().setSetting('vazza_osm', meta);
  return { ...meta, diperbarui: tulis.length, dihapus: hapus.length, dipertahankan };
}

// ---------- bahaya bencana inaRISK ----------
const INARISK_FILE = path.join(FRONTEND_DIR, 'js', 'inarisk.js');
function readStaticInarisk() {
  try {
    const m = fs.readFileSync(INARISK_FILE, 'utf8').match(/window\.VAZZA_INARISK\s*=\s*([\s\S]*?);\s*$/);
    return m ? { ...JSON.parse(m[1]), cadangan: true } : null;
  } catch { return null; }
}
/** Cuplikan terakhir dari admin, atau file cadangan bawaan. */
async function getInarisk() {
  return (await db().getSetting('vazza_inarisk')) || readStaticInarisk();
}
/** Simpan cuplikan yang diambil browser admin dari server BNPB (dicek dulu bentuknya). */
async function saveInarisk(body) {
  const inarisk = require('./inarisk');
  const set = await getSettings();
  const data = inarisk.cleanSnapshot(body, [set.pusat.lat, set.pusat.lng]);
  await db().setSetting('vazza_inarisk', data);
  return data;
}

/** Identitas pembuat (menu Identitas di admin) dalam bentuk yang dipakai halaman. */
function pembuatDari(id) {
  return {
    nama: id.nama || id.panggilan || null, nim: id.nim, prodi: id.prodi, kampus: id.universitas,
    tempat: id.tempat_magang, divisi: id.divisi_magang, periode: id.periode_magang,
    pembimbing: [id.pembimbing_lapangan, id.pembimbing_akademik].filter(Boolean).join(', ') || null,
    foto: id.foto || null, logo_kampus: id.logo_kampus || null,
  };
}

/** Satu paket untuk halaman publik. Fasilitas tetap kosong (halaman pakai data statis) bila tabelnya belum ada. */
async function getPublic() {
  const repo = require('./repo');
  const konten = require('./konten');
  const pengaturan = await getSettings().catch(async () => ({ ...DEFAULT_VAZZA, ...((await db().getSetting('vazza')) || {}) }));
  const [kontenWeb, identitas] = [await konten.getKonten(), await repo.getIdentity()];
  let fasilitas = [], sumber = null;
  try { [fasilitas, sumber] = [await listFasilitas(), await getOsmMeta()]; } catch (e) {
    if (!e.expose) console.error('[WebGIS Vazza] Fasilitas belum bisa dibaca:', e.message);
  }
  const inarisk = await getInarisk().catch(() => readStaticInarisk());
  return { meta: { osm: sumber, jumlah: fasilitas.length }, pengaturan, konten: kontenWeb, pembuat: pembuatDari(identitas), inarisk, fasilitas };
}

module.exports = {
  KATEGORI, DEFAULT_VAZZA, ValidationError, cleanSettings, cleanFasilitas,
  ensureVazza, getSettings, updateSettings, getOsmMeta, listFasilitas, getFasilitas, saveFasilitas, deleteFasilitas,
  refreshFromOsm, getPublic, getInarisk, saveInarisk,
};
