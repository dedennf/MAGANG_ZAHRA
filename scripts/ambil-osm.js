#!/usr/bin/env node
/**
 * Ambil fasilitas publik di sekitar Vazza Living dari OpenStreetMap (Overpass API)
 * lalu tulis ke frontend/vazza/fasilitas-osm.js (data cadangan bila server tidak bisa diakses).
 *
 *   node scripts/ambil-osm.js            (radius bawaan 5000 m)
 *   node scripts/ambil-osm.js --radius 3000
 *
 * Versi online cukup lewat admin: menu Vazza > Perbarui dari OSM.
 * Data OSM: (c) OpenStreetMap contributors, lisensi ODbL 1.0 (https://www.openstreetmap.org/copyright).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { buildQuery, fetchOverpass, toFacilities } = require('../backend/src/osm');
const { DEFAULT_VAZZA } = require('../backend/src/vazza');

const CENTER = [DEFAULT_VAZZA.pusat.lat, DEFAULT_VAZZA.pusat.lng];
const arg = process.argv.indexOf('--radius');
const RADIUS = arg > 0 ? Number(process.argv[arg + 1]) : 5000;
const OUT = path.join(__dirname, '..', 'frontend', 'vazza', 'fasilitas-osm.js');

(async () => {
  const { json, url } = await fetchOverpass(buildQuery(CENTER, RADIUS), { totalMs: 300000, log: console.warn });
  const out = toFacilities(json, CENTER).map(({ garis, ...f }) => f);
  const ringkas = {};
  out.forEach((f) => { ringkas[f.type] = (ringkas[f.type] || 0) + 1; });
  const tanggal = new Date().toISOString().slice(0, 10);
  const meta = { sumber: 'OpenStreetMap via Overpass API', lisensi: 'ODbL 1.0, © OpenStreetMap contributors', diambil: tanggal, radius_m: RADIUS, pusat: CENTER, jumlah: out.length };
  const body = `/* Dibuat otomatis oleh scripts/ambil-osm.js pada ${tanggal}. Jangan diedit manual, jalankan ulang skripnya.
 * Data © OpenStreetMap contributors, lisensi ODbL 1.0 (https://www.openstreetmap.org/copyright). */
window.VAZZA_OSM = ${JSON.stringify({ meta, fasilitas: out })};
`;
  fs.writeFileSync(OUT, body);
  console.log(`Server: ${url}`);
  console.log(`${out.length} fasilitas ditulis ke ${path.relative(process.cwd(), OUT)}`);
  console.log(Object.entries(ringkas).sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${k}: ${v}`).join('\n'));
})().catch((e) => { console.error(e.message); process.exit(1); });
