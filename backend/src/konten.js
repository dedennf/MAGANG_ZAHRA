/**
 * Konten WebGIS Vazza yang bisa diubah lewat admin (menu "Konten WebGIS"):
 * judul, logo, teks proyek, tipe unit beserta denah, tempat dari brosur, dan teks "Tentang".
 * Gambar boleh berupa file bawaan (assets/...) atau hasil unggahan jenis "gambar".
 */
'use strict';
const { getStore } = require('./store');
const up = require('./files');
const { ValidationError } = require('./repo');
const { KATEGORI } = require('./vazza');

const db = () => getStore();
const KEY = 'vazza_konten';

const DEFAULT_KONTEN = {
  judul: 'WebGIS Vazza Living',
  subjudul: 'Aksesibilitas fasilitas publik · Graha Raya',
  logo: 'assets/logo-jrp.png',
  proyek: {
    judul: 'Vazza Living at Graha Raya',
    deskripsi: 'Cluster rumah dua lantai di kawasan Graha Raya, Pondok Aren, Tangerang Selatan, dikelola PT Jaya Real Property. Titik ini menjadi pusat analisis radius di peta.',
    foto: 'assets/pearl-fasad.webp',
    keterangan_foto: 'Simulasi fasad · tipe Pearl',
  },
  unit_label: 'brosur resmi',
  unit_catatan: 'Spesifikasi dari brosur resmi PT Jaya Real Property. Harga tidak ditampilkan karena di luar cakupan analisis.',
  unit: [
    { nama: 'Pearl', lt: 60, lb: 69, kt: 2, km: 2, carport: 1, lantai: 2, dimensi: '5 x 12', denah: 'assets/pearl-denah.png',
      ruang: ['Lantai 1: carport, ruang tamu, ruang makan, dapur, kamar mandi, taman belakang', 'Lantai 2: 2 kamar tidur, kamar mandi, area terbuka di atas carport'] },
  ],
  brosur: {
    gambar: 'assets/brosur-lokasi.webp',
    catatan: 'Foto dan peta dari materi pemasaran PT Jaya Real Property.',
    tempat: [
      { nama: 'Shuttle Bus Graha Raya', kategori: 'transportasi', foto: 'assets/fasilitas/shuttle-graha-raya.webp' },
      { nama: 'Tol Simpang Susun Parigi', kategori: 'transportasi', foto: 'assets/fasilitas/tol-simpang-susun-parigi.webp' },
      { nama: 'RS Pondok Indah Bintaro', kategori: 'kesehatan', foto: 'assets/fasilitas/rs-pondok-indah-bintaro.webp' },
      { nama: 'Universitas Pembangunan Jaya', kategori: 'pendidikan', foto: 'assets/fasilitas/univ-pembangunan-jaya.webp' },
      { nama: 'Bintaro Jaya Xchange Mall', kategori: 'belanja', foto: 'assets/fasilitas/bintaro-xchange.webp' },
      { nama: 'Driving Range Bintaro', kategori: 'ruang', foto: 'assets/fasilitas/driving-range-bintaro.webp' },
      { nama: 'Pintu Exit Tol Parigi Bintaro', kategori: 'transportasi', foto: null },
      { nama: 'Tol Serpong–Kunciran', kategori: 'transportasi', foto: null },
      { nama: 'RS Insan Permata', kategori: 'kesehatan', foto: null },
      { nama: 'Transmart Graha Raya', kategori: 'belanja', foto: null },
      { nama: 'Masjid Bani Umar', kategori: 'ibadah', foto: null },
      { nama: 'Burger King, McDonald\'s, Starbucks', kategori: 'belanja', foto: null },
    ],
  },
  tentang: {
    tujuan: 'Memetakan seberapa dekat fasilitas publik dari Vazza Living at Graha Raya, sehingga keterjangkauan lokasi bisa dibaca dengan angka dan peta, bukan sekadar klaim.',
    batasan: 'Jarak dihitung lewat jaringan jalan OpenStreetMap memakai rute terpendek untuk kendaraan, dengan jalan satu arah ikut diperhitungkan. Fasilitas berasal dari OpenStreetMap dan survei lapangan.',
  },
};

// ---------- validasi ----------
const str = (v, max = 300) => (v === undefined || v === null || String(v).trim() === '') ? null : String(v).trim().slice(0, max);
function angka(v, label, max = 100000) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(String(v).trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > max) throw new ValidationError(`${label} harus angka 0 sampai ${max}.`);
  return n;
}
const ASSET = /^assets\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp|svg)$/;

/** Kumpulkan semua URL gambar di konten (untuk cek file lama yang tidak dipakai lagi). */
function imagesOf(k) {
  return [k.logo, k.proyek?.foto, k.brosur?.gambar, ...(k.unit || []).map((u) => u.denah), ...(k.brosur?.tempat || []).map((t) => t.foto)].filter(Boolean);
}

/**
 * Bersihkan masukan admin. Gambar: file bawaan assets/..., gambar yang sudah dipakai sebelumnya,
 * atau unggahan baru yang dicek dulu ke penyimpanan.
 */
async function cleanKonten(b, old) {
  const lama = new Set(imagesOf(old));
  const gambar = async (v, label) => {
    const s = str(v, 600);
    if (!s) return null;
    if (lama.has(s) || (ASSET.test(s) && !s.includes('..'))) return s;
    try { return await up.acceptFile(s, 'gambar', null); } catch (e) {
      throw new ValidationError(`${label}: ${e.message}`);
    }
  };
  const p = b.proyek || {};
  const br = b.brosur || {};
  const t = b.tentang || {};
  const units = Array.isArray(b.unit) ? b.unit : [];
  const tempat = Array.isArray(br.tempat) ? br.tempat : [];
  if (units.length > 12) throw new ValidationError('Tipe unit paling banyak 12.');
  if (tempat.length > 30) throw new ValidationError('Tempat dari brosur paling banyak 30.');

  const out = {
    judul: str(b.judul, 80) || DEFAULT_KONTEN.judul,
    subjudul: str(b.subjudul, 120),
    logo: await gambar(b.logo, 'Logo'),
    proyek: {
      judul: str(p.judul, 120) || DEFAULT_KONTEN.proyek.judul,
      deskripsi: str(p.deskripsi, 1500),
      foto: await gambar(p.foto, 'Foto proyek'),
      keterangan_foto: str(p.keterangan_foto, 120),
    },
    unit_label: str(b.unit_label, 40),
    unit_catatan: str(b.unit_catatan, 600),
    unit: [],
    brosur: { gambar: await gambar(br.gambar, 'Peta brosur'), catatan: str(br.catatan, 600), tempat: [] },
    tentang: { tujuan: str(t.tujuan, 1500), batasan: str(t.batasan, 1500) },
  };
  for (const [i, u] of units.entries()) {
    const label = `Tipe unit ke-${i + 1}`;
    const nama = str(u.nama, 60);
    if (!nama) throw new ValidationError(`${label}: nama tipe wajib diisi.`);
    const ruang = (Array.isArray(u.ruang) ? u.ruang : String(u.ruang || '').split('\n')).map((r) => str(r, 200)).filter(Boolean).slice(0, 10);
    out.unit.push({
      nama,
      lt: angka(u.lt, `${label}: luas tanah`), lb: angka(u.lb, `${label}: luas bangunan`),
      kt: angka(u.kt, `${label}: kamar tidur`, 20), km: angka(u.km, `${label}: kamar mandi`, 20),
      carport: angka(u.carport, `${label}: carport`, 10), lantai: angka(u.lantai, `${label}: jumlah lantai`, 10),
      dimensi: str(u.dimensi, 30), denah: await gambar(u.denah, `${label}: denah`), ruang,
    });
  }
  for (const [i, x] of tempat.entries()) {
    const nama = str(x.nama, 120);
    if (!nama) throw new ValidationError(`Tempat brosur ke-${i + 1}: nama wajib diisi.`);
    if (!KATEGORI.includes(x.kategori)) throw new ValidationError(`Tempat brosur "${nama}": kategori tidak dikenal.`);
    out.brosur.tempat.push({ nama, kategori: x.kategori, foto: await gambar(x.foto, `Foto ${nama}`) });
  }
  return out;
}

/** Konten tersimpan dari versi awal masih memuat teks bawaan lama: diganti teks bawaan baru (isian admin sendiri tidak disentuh). */
const LAMA = {
  unit_label: 'perlu verifikasi JRP',
  unit_catatan: 'Spesifikasi Pearl dari brosur resmi, tipe lain dari listing publik. Harga tidak ditampilkan karena di luar cakupan analisis.',
  brosur_catatan: 'Foto dan peta dari materi pemasaran PT Jaya Real Property. Titik koordinatnya masuk ke peta setelah diverifikasi.',
  batasan: 'Jarak garis lurus selalu lebih pendek dari jarak tempuh di jalan. Fasilitas berasal dari OpenStreetMap dan survei lapangan, sehingga tempat yang belum dipetakan bisa saja tidak muncul.',
  unit: { Ruby: [72, 83], Jewell: [85, 112], Sapphire: [90, 112] },
};
function perbaruiTeksLama(k) {
  const out = { ...k };
  if (out.unit_label === LAMA.unit_label) out.unit_label = DEFAULT_KONTEN.unit_label;
  if (out.unit_catatan === LAMA.unit_catatan) out.unit_catatan = DEFAULT_KONTEN.unit_catatan;
  if (out.brosur && out.brosur.catatan === LAMA.brosur_catatan) out.brosur = { ...out.brosur, catatan: DEFAULT_KONTEN.brosur.catatan };
  if (out.tentang && out.tentang.batasan === LAMA.batasan) out.tentang = { ...out.tentang, batasan: DEFAULT_KONTEN.tentang.batasan };
  if (Array.isArray(out.unit)) {
    out.unit = out.unit.filter((u) => {
      const l = LAMA.unit[u.nama];
      return !(l && u.lt === l[0] && u.lb === l[1] && !u.denah && !(u.ruang || []).length);
    });
  }
  return out;
}

async function getKonten() {
  const k = await db().getSetting(KEY);
  return k ? perbaruiTeksLama({ ...DEFAULT_KONTEN, ...k }) : DEFAULT_KONTEN;
}

async function updateKonten(body) {
  const old = await getKonten();
  const k = await cleanKonten(body || {}, old);
  await db().setSetting(KEY, k);
  const dipakai = new Set(imagesOf(k));
  for (const u of imagesOf(old)) if (!dipakai.has(u)) await up.removeIfUploaded(u);
  return k;
}

module.exports = { DEFAULT_KONTEN, getKonten, updateKonten };
