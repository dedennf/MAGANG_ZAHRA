/**
 * Isi awal database: identitas pembuat. Hanya jalan sekali (penanda "seeded").
 * Data WebGIS Vazza (fasilitas OSM) diisi terpisah oleh vazza.js.
 */
const { getStore } = require('./store');

const DEFAULT_IDENTITAS = {
  nama: null, panggilan: 'Zahra', nim: null, prodi: null, fakultas: null,
  universitas: 'Universitas Pendidikan Indonesia', email: null,
  tempat_magang: 'PT Jaya Real Property', divisi_magang: null, periode_magang: null,
  pembimbing_akademik: null, pembimbing_lapangan: null,
  logo_kampus: 'assets/logo/logo-upi.png', foto: null,
};

async function seed(store) {
  if (await store.getSetting('seeded')) return;
  if (!(await store.getSetting('identitas'))) await store.setSetting('identitas', DEFAULT_IDENTITAS);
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
