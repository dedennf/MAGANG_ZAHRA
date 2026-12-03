/**
 * Konfigurasi front end.
 *
 * DATA_MODE:
 *   "static" -> baca file JSON di folder data/ (prototipe, tanpa server)
 *   "api"    -> ambil dari back end di API_BASE_URL (dipakai setelah back end jadi)
 */
window.APP_CONFIG = {
  /* ---------- IDENTITAS PEMBUAT (ubah di sini saja) ----------
     Nilai null akan tampil sebagai "[belum diisi]" agar mudah ketahuan. */
  IDENTITAS: {
    nama: null,                 // nama lengkap, contoh: 'Zahra ...'
    panggilan: 'Zahra',         // dipakai di inisial avatar
    nim: null,
    prodi: null,
    fakultas: null,
    universitas: 'Universitas Pendidikan Indonesia',
    email: null,                // opsional
    tempat_magang: 'PT Jaya Real Property',
    divisi_magang: null,        // opsional
    periode_magang: null,       // contoh: 'Agustus–Desember 2026'
    pembimbing_akademik: null,  // dosen pembimbing
    pembimbing_lapangan: null,  // pembimbing di perusahaan
    logo_kampus: 'assets/logo/logo-upi.png',
    foto: 'assets/logo/foto-pembuat.jpg',
  },

  DATA_MODE: 'static',
  API_BASE_URL: '/api',

  MAP_CENTER: [-6.274, 106.72],
  MAP_ZOOM: 14,

  // Palet sekuensial 6 kelas (terang -> gelap = murah -> mahal)
  COLORS: ['#fff3c4', '#fdd49e', '#fc9f67', '#e8604c', '#b8304f', '#6b1a4f'],

  TYPE_COLORS: { rumah: '#0f6b5c', ruko: '#d1492a', kavling: '#6a4bd1' },
  TYPE_LABELS: { rumah: 'Rumah', ruko: 'Ruko', kavling: 'Kavling' },

  BASEMAPS: {
    light: {
      url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
      attribution: '&copy; OpenStreetMap &copy; CARTO',
    },
    osm: {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; OpenStreetMap contributors',
    },
    sat: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Tiles &copy; Esri',
    },
  },
};
