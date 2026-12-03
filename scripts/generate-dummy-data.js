/**
 * Generator DATA CONTOH (dummy) untuk prototipe front end.
 *
 * Semua angka di sini SINTETIS, dibuat acak dengan seed tetap supaya hasilnya
 * selalu sama. Data ini BUKAN data resmi PT Jaya Real Property maupun data pasar.
 * Nanti diganti dengan data asli lewat back end (lihat docs/API_CONTRACT.md).
 *
 * Jalankan:  node scripts/generate-dummy-data.js
 * Output:    frontend/data/grid.geojson, frontend/data/listings.json
 */
const fs = require('fs');
const path = require('path');

// ---------- RNG ber-seed (mulberry32) ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261203);
const between = (min, max) => min + rand() * (max - min);
const round = (v, step) => Math.round(v / step) * step;

// ---------- Area studi (perkiraan kasar kawasan Bintaro, Tangerang Selatan) ----------
const BBOX = { minLat: -6.305, maxLat: -6.245, minLng: 106.685, maxLng: 106.755 };
const CENTER = { lat: -6.272, lng: 106.722 }; // titik "pusat aktivitas" fiktif
const YEARS = [2021, 2022, 2023, 2024, 2025];
const TYPES = {
  rumah:   { base: 17_000_000, growth: [0.035, 0.07] },
  ruko:    { base: 26_000_000, growth: [0.02, 0.06] },
  kavling: { base: 13_000_000, growth: [0.04, 0.09] },
};

function zonaOf(lat, lng) {
  const dLat = lat - CENTER.lat, dLng = lng - CENTER.lng;
  if (Math.hypot(dLat, dLng) < 0.012) return 'Pusat';
  if (Math.abs(dLat) > Math.abs(dLng)) return dLat > 0 ? 'Utara' : 'Selatan';
  return dLng > 0 ? 'Timur' : 'Barat';
}

// Faktor lokasi: makin dekat pusat makin mahal (0.6 .. 1.5)
function locFactor(lat, lng) {
  const d = Math.hypot(lat - CENTER.lat, lng - CENTER.lng);
  return 0.6 + 0.9 * Math.exp(-d / 0.02);
}

// ---------- Grid heksagon ----------
const R = 0.0042; // "jari-jari" heksagon dalam derajat
const W = Math.sqrt(3) * R; // lebar (pointy-top)
const H = 1.5 * R;          // jarak antar baris

function hexagon(lat, lng) {
  const ring = [];
  for (let i = 0; i < 6; i++) {
    const ang = (Math.PI / 180) * (60 * i - 30);
    ring.push([+(lng + R * Math.cos(ang)).toFixed(6), +(lat + R * Math.sin(ang)).toFixed(6)]);
  }
  ring.push(ring[0]);
  return [ring];
}

const features = [];
let row = 0, idx = 1;
for (let lat = BBOX.minLat; lat <= BBOX.maxLat; lat += H, row++) {
  const offset = row % 2 ? W / 2 : 0;
  for (let lng = BBOX.minLng + offset; lng <= BBOX.maxLng; lng += W) {
    const f = locFactor(lat, lng) * between(0.9, 1.1);
    const harga = {};
    for (const [tipe, cfg] of Object.entries(TYPES)) {
      harga[tipe] = {};
      let v = cfg.base * f * between(0.92, 1.08);
      for (const y of YEARS) {
        harga[tipe][y] = round(v, 50_000);
        v *= 1 + between(...cfg.growth);
      }
    }
    features.push({
      type: 'Feature',
      properties: {
        id: `HX-${String(idx++).padStart(3, '0')}`,
        zona: zonaOf(lat, lng),
        jumlah_listing: Math.round(between(3, 40) * f),
        harga_m2: harga,
      },
      geometry: { type: 'Polygon', coordinates: hexagon(lat, lng) },
    });
  }
}

// ---------- Titik listing contoh ----------
const listings = [];
for (let i = 1; i <= 120; i++) {
  const lat = between(BBOX.minLat, BBOX.maxLat);
  const lng = between(BBOX.minLng, BBOX.maxLng);
  const tipeKeys = Object.keys(TYPES);
  const tipe = tipeKeys[Math.floor(rand() * tipeKeys.length)];
  const tahun = YEARS[Math.floor(rand() * YEARS.length)];
  const yIdx = YEARS.indexOf(tahun);
  const hargaM2 = round(TYPES[tipe].base * locFactor(lat, lng) * Math.pow(1.05, yIdx) * between(0.85, 1.15), 50_000);
  const luasTanah = Math.round(tipe === 'ruko' ? between(60, 120) : between(90, 400));
  const luasBangunan = tipe === 'kavling' ? 0 : Math.round(luasTanah * between(0.9, 2.2));
  listings.push({
    id: `LS-${String(i).padStart(3, '0')}`,
    nama: `Listing Contoh ${i}`,
    tipe,
    tahun,
    zona: zonaOf(lat, lng),
    lat: +lat.toFixed(6),
    lng: +lng.toFixed(6),
    luas_tanah: luasTanah,
    luas_bangunan: luasBangunan,
    harga_m2: hargaM2,
    harga_total: round(hargaM2 * luasTanah, 1_000_000),
  });
}

const outDir = path.join(__dirname, '..', 'frontend', 'data');
fs.mkdirSync(outDir, { recursive: true });
const meta = {
  sumber: 'DATA CONTOH (dummy) hasil generator, bukan data resmi',
  dibuat: new Date().toISOString().slice(0, 10),
  tahun: YEARS,
  tipe: Object.keys(TYPES),
};
fs.writeFileSync(path.join(outDir, 'grid.geojson'), JSON.stringify({ type: 'FeatureCollection', meta, features }));
fs.writeFileSync(path.join(outDir, 'listings.json'), JSON.stringify({ meta, data: listings }, null, 1));
console.log(`grid: ${features.length} heksagon, listing: ${listings.length} titik`);
