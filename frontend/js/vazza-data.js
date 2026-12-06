/**
 * DATA CONTOH untuk prototipe UI. Bukan data resmi.
 * - Titik pusat Vazza Living: -6.257708, 106.684198.
 * - Nama dan posisi fasilitas dibuat acak (generator berbenih, hasil selalu sama).
 * - KONTEN dan PEMBUAT di bawah hanya cadangan. Isi sebenarnya diatur lewat admin (menu Konten WebGIS
 *   dan Identitas pembuat) lalu dibaca dari /api/vazza oleh vazza-server.js.
 * - Semua jarak dihitung garis lurus (haversine) dari CENTER.
 */
(function () {
  'use strict';
  const CENTER = [-6.257708, 106.684198]; // lokasi Vazza Living, koordinat dari tim

  const CATEGORIES = [
    { id: 'transportasi', label: 'Transportasi', color: '#2563eb', icon: 'M4 16V6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v10a2 2 0 0 1-1 1.7V20h-2.5v-2h-9v2H5v-2.3A2 2 0 0 1 4 16Zm2-9v4h12V7H6Zm1.5 6.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z',
      types: ['Gerbang tol', 'Stasiun KRL', 'Halte TransJakarta', 'Titik shuttle'], weights: [2, 2, 3, 3] },
    { id: 'pendidikan', label: 'Pendidikan', color: '#7c3aed', icon: 'M12 3 1 9l11 6 9-4.9V17h2V9L12 3ZM5 13.2v4L12 21l7-3.8v-4L12 17l-7-3.8Z',
      types: ['TK', 'SD', 'SMP', 'SMA', 'Kampus'], weights: [8, 10, 6, 5, 2] },
    { id: 'kesehatan', label: 'Kesehatan', color: '#dc2626', icon: 'M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7V3Z',
      types: ['Rumah sakit', 'Puskesmas', 'Klinik', 'Apotek'], weights: [2, 2, 6, 6] },
    { id: 'ibadah', label: 'Ibadah', color: '#0d9488', icon: 'M12 2c1.7 2 3 3.6 3 5.2A3 3 0 0 1 12.8 10H16v12h-3v-5h-2v5H8V10h3.2A3 3 0 0 1 9 7.2C9 5.6 10.3 4 12 2ZM2 14h4v8H2v-8Zm16 0h4v8h-4v-8Z',
      types: ['Masjid', 'Musala', 'Gereja', 'Vihara', 'Pura'], weights: [14, 8, 4, 1, 1] },
    { id: 'belanja', label: 'Belanja', color: '#ea580c', icon: 'M7 18a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm10 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM1 2h3.3l1 2H21l-3.6 7.2A2 2 0 0 1 15.6 12H8.1l-.9 1.6V14H19v2H5v-2.6L6.4 11 3 4H1V2Z',
      types: ['Pasar', 'Pusat belanja', 'Supermarket', 'Minimarket'], weights: [2, 2, 4, 20] },
    { id: 'layanan', label: 'Layanan publik', color: '#475569', icon: 'M12 2 2 7v2h20V7L12 2ZM4 11v7h3v-7H4Zm6.5 0v7h3v-7h-3ZM17 11v7h3v-7h-3ZM2 20v2h20v-2H2Z',
      types: ['Kantor kelurahan', 'Kantor kecamatan', 'Polsek', 'Pemadam kebakaran', 'Kantor pos'], weights: [4, 1, 2, 1, 1] },
    { id: 'ruang', label: 'Ruang terbuka', color: '#16a34a', icon: 'M12 2a6 6 0 0 1 6 6 6 6 0 0 1-2 4.5V13a4 4 0 0 1-3 3.9V22h-2v-5.1A4 4 0 0 1 8 13v-.5A6 6 0 0 1 12 2Z',
      types: ['Taman', 'Lapangan olahraga', 'Jogging track'], weights: [5, 5, 2] },
    { id: 'keuangan', label: 'Bank & ATM', color: '#0891b2', icon: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Zm2 2v2h14V8H5Zm0 5v5h14v-5H5Zm2 2h4v2H7v-2Z',
      types: ['Kantor bank', 'ATM'], weights: [2, 5] },
    { id: 'spbu', label: 'SPBU', color: '#a16207', icon: 'M4 3h9a1 1 0 0 1 1 1v8h1a2 2 0 0 1 2 2v3a1 1 0 0 0 2 0V9.4l-2.7-2.7 1.4-1.4L21 8.6V17a3 3 0 0 1-6 0v-3h-1v7H3V4a1 1 0 0 1 1-1Zm1 2v5h7V5H5Z',
      types: ['SPBU', 'Pengisian kendaraan listrik'], weights: [4, 1] },
  ];

  // Cincin bawaan (meter). Pengguna bisa mengubahnya lewat tombol "Atur cincin" di peta.
  const RINGS = [500, 1000, 2000, 5000];
  const RING_LIMIT = { min: 100, max: 5000, count: 5 }; // data contoh hanya mencakup 5 km

  // ---------- generator berbenih (mulberry32) ----------
  let seed = 20261206;
  const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pickW = (arr, w) => { const s = w.reduce((a, b) => a + b, 0); let r = rnd() * s; for (let i = 0; i < arr.length; i++) { r -= w[i]; if (r <= 0) return arr[i]; } return arr[arr.length - 1]; };
  const offset = ([lat, lng], dx, dy) => [lat + dy / 111320, lng + dx / (111320 * Math.cos(lat * Math.PI / 180))];

  /** Fasilitas besar lebih jarang dan cenderung lebih jauh. */
  const FAR = { 'SPBU': [600, 4900], 'Gerbang tol': [1800, 4800], 'Stasiun KRL': [3200, 4900], 'Rumah sakit': [1500, 4800], 'Pusat belanja': [1200, 4800], 'Kampus': [2000, 4900], 'Kantor kecamatan': [1500, 3500], 'Pemadam kebakaran': [1500, 4500] };
  const COUNTS = { transportasi: 10, pendidikan: 36, kesehatan: 18, ibadah: 30, belanja: 34, layanan: 9, ruang: 14, keuangan: 16, spbu: 7 };

  const FACILITIES = [];
  const seen = {};
  CATEGORIES.forEach((c) => {
    for (let i = 0; i < COUNTS[c.id]; i++) {
      const type = pickW(c.types, c.weights);
      const range = FAR[type] || [150, 4950];
      const r = Math.sqrt(range[0] ** 2 + rnd() * (range[1] ** 2 - range[0] ** 2));
      const a = rnd() * Math.PI * 2;
      const pos = offset(CENTER, Math.cos(a) * r, Math.sin(a) * r);
      seen[type] = (seen[type] || 0) + 1;
      FACILITIES.push({
        id: `${c.id}-${i}`, cat: c.id, type,
        nama: `${type} contoh ${seen[type]}`,
        lat: +pos[0].toFixed(6), lng: +pos[1].toFixed(6),
      });
    }
  });

  // ---------- poligon contoh ----------
  const blob = (c, rx, ry, n = 14, jitter = 0.28) => {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = 1 - jitter / 2 + rnd() * jitter;
      pts.push(offset(c, Math.cos(a) * rx * k, Math.sin(a) * ry * k));
    }
    return pts;
  };
  const FLOOD = [
    { kelas: 3, label: 'Sedang', poly: blob(offset(CENTER, 1300, -900), 650, 420) },
    { kelas: 4, label: 'Tinggi', poly: blob(offset(CENTER, 1450, -950), 320, 220) },
    { kelas: 3, label: 'Sedang', poly: blob(offset(CENTER, -1600, 1100), 520, 380) },
    { kelas: 2, label: 'Rendah', poly: blob(offset(CENTER, -300, -1700), 900, 500) },
    { kelas: 5, label: 'Sangat tinggi', poly: blob(offset(CENTER, -1700, 1150), 200, 160) },
  ];

  // Cadangan konten bila server tidak bisa diakses. Bentuknya sama dengan DEFAULT_KONTEN di backend/src/konten.js.
  // Pearl dari brosur resmi (denah 5 x 12, LT 60, LB 69). Tipe lain dari listing publik, perlu verifikasi.
  const KONTEN = {
    judul: 'WebGIS Vazza Living',
    subjudul: 'Aksesibilitas fasilitas publik · Graha Raya',
    logo: 'assets/logo-jrp.png',
    proyek: {
      judul: 'Vazza Living at Graha Raya',
      deskripsi: 'Cluster rumah dua lantai di kawasan Graha Raya, Pondok Aren, Tangerang Selatan, dikelola PT Jaya Real Property. Titik ini menjadi pusat analisis radius di peta.',
      foto: 'assets/pearl-fasad.webp',
      keterangan_foto: 'Simulasi fasad · tipe Pearl',
    },
    unit_label: 'perlu verifikasi JRP',
    unit_catatan: 'Spesifikasi Pearl dari brosur resmi, tipe lain dari listing publik. Harga tidak ditampilkan karena di luar cakupan analisis.',
    unit: [
      { nama: 'Pearl', lt: 60, lb: 69, kt: 2, km: 2, carport: 1, lantai: 2, dimensi: '5 x 12', denah: 'assets/pearl-denah.png',
        ruang: ['Lantai 1: carport, ruang tamu, ruang makan, dapur, kamar mandi, taman belakang', 'Lantai 2: 2 kamar tidur, kamar mandi, area terbuka di atas carport'] },
      { nama: 'Ruby', lt: 72, lb: 83, kt: 3, km: 2 },
      { nama: 'Jewell', lt: 85, lb: 112, kt: 3, km: 3 },
      { nama: 'Sapphire', lt: 90, lb: 112, kt: 3, km: 3 },
    ],
    brosur: {
      gambar: 'assets/brosur-lokasi.webp',
      catatan: 'Foto dan peta dari materi pemasaran PT Jaya Real Property. Titik koordinatnya masuk ke peta setelah diverifikasi.',
      tempat: [
        { nama: 'Shuttle Bus Graha Raya', kategori: 'transportasi', foto: 'assets/fasilitas/shuttle-graha-raya.webp' },
        { nama: 'Tol Simpang Susun Parigi', kategori: 'transportasi', foto: 'assets/fasilitas/tol-simpang-susun-parigi.webp' },
        { nama: 'RS Pondok Indah Bintaro', kategori: 'kesehatan', foto: 'assets/fasilitas/rs-pondok-indah-bintaro.webp' },
        { nama: 'Universitas Pembangunan Jaya', kategori: 'pendidikan', foto: 'assets/fasilitas/univ-pembangunan-jaya.webp' },
        { nama: 'Bintaro Jaya Xchange Mall', kategori: 'belanja', foto: 'assets/fasilitas/bintaro-xchange.webp' },
        { nama: 'Driving Range Bintaro', kategori: 'ruang', foto: 'assets/fasilitas/driving-range-bintaro.webp' },
        { nama: 'Pintu Exit Tol Parigi Bintaro', kategori: 'transportasi' },
        { nama: 'Tol Serpong–Kunciran', kategori: 'transportasi' },
        { nama: 'RS Insan Permata', kategori: 'kesehatan' },
        { nama: 'Transmart Graha Raya', kategori: 'belanja' },
        { nama: 'Masjid Bani Umar', kategori: 'ibadah' },
        { nama: 'Burger King, McDonald\'s, Starbucks', kategori: 'belanja' },
      ],
    },
    tentang: {
      tujuan: 'Memetakan seberapa dekat fasilitas publik dari Vazza Living at Graha Raya, sehingga keterjangkauan lokasi bisa dibaca dengan angka dan peta, bukan sekadar klaim.',
      batasan: 'Jarak garis lurus selalu lebih pendek dari jarak tempuh di jalan. Fasilitas berasal dari OpenStreetMap dan survei lapangan, sehingga tempat yang belum dipetakan bisa saja tidak muncul.',
    },
  };

  // Cadangan identitas pembuat. Yang tampil diambil dari menu Identitas pembuat di admin.
  const PEMBUAT = { nama: 'Zahra', kampus: 'Universitas Pendidikan Indonesia', tempat: 'PT Jaya Real Property' };

  /** Kalimat kredit di bawah panel, dipakai halaman peta dan halaman 3D. */
  const escH = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kredit = (P) => `Dibuat oleh <b>${escH(P.nama || 'mahasiswa magang')}</b>${P.kampus ? ` (${escH(P.kampus)})` : ''} sebagai output magang${P.tempat ? ` di ${escH(P.tempat)}` : ''}${P.periode ? `, ${escH(P.periode)}` : `, ${new Date().getFullYear()}`}.`;

  const HOTSPOTS = [
    { posisi: '0m 7.2m -1.5m', normal: '0m 1m 0m', label: 'Atap pelana' },
    { posisi: '1.6m 1.4m 5.1m', normal: '0m 0m 1m', label: 'Pintu utama' },
    { posisi: '0m 3.7m 5.3m', normal: '0m 1m 0m', label: 'Kanopi teras' },
    { posisi: '-1m 0.1m 7m', normal: '0m 1m 0m', label: 'Carport' },
  ];

  // Bila fasilitas-osm.js sudah berisi hasil scripts/ambil-osm.js, pakai data OSM itu.
  const OSM = window.VAZZA_OSM && Array.isArray(window.VAZZA_OSM.fasilitas) && window.VAZZA_OSM.fasilitas.length ? window.VAZZA_OSM : null;
  if (OSM) RING_LIMIT.max = Math.min(RING_LIMIT.max, OSM.meta.radius_m || RING_LIMIT.max);

  window.VAZZA = { CENTER, CATEGORIES, RINGS, RING_LIMIT, FACILITIES: OSM ? OSM.fasilitas : FACILITIES, SUMBER_FASILITAS: OSM ? OSM.meta : null, FLOOD, KONTEN, PEMBUAT, kredit, HOTSPOTS, DEFAULT_RING: 2000 };
})();
