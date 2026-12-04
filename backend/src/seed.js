/**
 * Isi awal database dari data contoh di frontend/data, supaya web langsung tampil
 * saat database masih kosong. Hanya jalan sekali (penanda "seeded"), dan hanya
 * menambah baris yang belum ada, jadi aman bila dua permintaan datang bersamaan.
 */
const fs = require('node:fs');
const path = require('node:path');
const { FRONTEND_DIR } = require('./paths');
const { getStore } = require('./store');

const DEFAULT_IDENTITAS = {
  nama: null, panggilan: 'Zahra', nim: null, prodi: null, fakultas: null,
  universitas: 'Universitas Pendidikan Indonesia', email: null,
  tempat_magang: 'PT Jaya Real Property', divisi_magang: null, periode_magang: null,
  pembimbing_akademik: null, pembimbing_lapangan: null,
  logo_kampus: 'assets/logo/logo-upi.png', foto: null,
};

function readJSON(rel) {
  const p = path.join(FRONTEND_DIR, 'data', rel);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
}

async function seed(store) {
  if (await store.getSetting('seeded')) return;
  if (!(await store.getSetting('identitas'))) await store.setSetting('identitas', DEFAULT_IDENTITAS);
  if (!(await store.getSetting('konten'))) { const k = readJSON('konten.json'); if (k) await store.setSetting('konten', k); }
  if (!(await store.getSetting('grid'))) { const g = readJSON('grid.geojson'); if (g) await store.setSetting('grid', g); }

  const listings = readJSON('listings.json')?.data || [];
  await store.insertMissing('listings', listings.map((d) => ({ ...d, luas_bangunan: d.luas_bangunan || 0 })));

  const models = readJSON('models.json')?.data || [];
  await store.insertMissing('models', models.map((m, i) => ({
    ...m, poster: m.poster || null, tipe: m.tipe || null, deskripsi: m.deskripsi || null,
    akuisisi: m.akuisisi || {}, hotspots: m.hotspots || [], urutan: i,
  })));

  const rasters = readJSON('rasters.json')?.data || [];
  await store.insertMissing('rasters', rasters.map((r) => ({
    ...r, tms: !!r.tms, max_zoom: r.max_zoom ?? null, legenda: r.legenda || null, tanggal: r.tanggal ?? null,
  })));

  await store.setSetting('seeded', true);
}

let ready;
/** Siapkan penyimpanan (cek tabel/bucket) lalu isi awal. Dijalankan sekali per proses. */
function ensureSeeded() {
  if (!ready) {
    ready = (async () => { const s = getStore(); await s.init(); await seed(s); })();
    ready.catch(() => { ready = null; }); // coba lagi di permintaan berikutnya
  }
  return ready;
}

module.exports = { DEFAULT_IDENTITAS, ensureSeeded };
