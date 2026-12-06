#!/usr/bin/env node
/**
 * Hitung jarak lewat jalan dari Vazza Living ke fasilitas, memakai jaringan jalan OpenStreetMap.
 * Hasil ditulis ke frontend/js/jalan.js (pohon jalur terpendek ringkas, dipakai halaman peta).
 *
 *   node scripts/ambil-jalan.js                 (ambil jalan dari Overpass, radius 7 km)
 *   node scripts/ambil-jalan.js --file jalan.json  (pakai hasil Overpass yang sudah diunduh)
 *
 * Jalankan ulang setelah fasilitas OSM diperbarui atau titik pusat dipindah.
 * Data OSM: (c) OpenStreetMap contributors, lisensi ODbL 1.0.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { fetchOverpass } = require('../backend/src/osm');
const jalan = require('../backend/src/jalan');
const { DEFAULT_VAZZA } = require('../backend/src/vazza');

global.window = {};
require('../frontend/js/fasilitas-osm.js');
const FAS = window.VAZZA_OSM.fasilitas;
const CENTER = [DEFAULT_VAZZA.pusat.lat, DEFAULT_VAZZA.pusat.lng];
const RADIUS = 7000; // lebih lebar dari 5 km supaya rute yang memutar ke luar tetap terhitung
const OUT = path.join(__dirname, '..', 'frontend', 'js', 'jalan.js');
const argFile = process.argv.indexOf('--file');

(async () => {
  const json = argFile > 0
    ? JSON.parse(fs.readFileSync(process.argv[argFile + 1], 'utf8'))
    : (await fetchOverpass(jalan.overpassQuery(CENTER, RADIUS), { totalMs: 400000, log: console.warn })).json;
  const t = Date.now();
  const hasil = jalan.hitung({ center: CENTER, elements: json.elements, fasilitas: FAS });
  const tanggal = new Date().toISOString().slice(0, 10);
  const data = {
    sumber: 'Jaringan jalan OpenStreetMap (Overpass API), rute terpendek Dijkstra',
    lisensi: 'ODbL 1.0, © OpenStreetMap contributors',
    diambil: tanggal, radius_m: RADIUS, ...hasil,
  };
  const body = `/* Dibuat otomatis oleh scripts/ambil-jalan.js pada ${tanggal}. Jangan diedit manual, jalankan ulang skripnya. */\nwindow.VAZZA_JALAN = ${JSON.stringify(data)};\n`;
  fs.writeFileSync(OUT, body);
  console.log(`graf ${hasil.jumlah_simpul_graf} simpul, pohon ${hasil.simpul.length / 4} simpul, ${(body.length / 1024).toFixed(0)} KB, ${Date.now() - t} ms`);
  console.log('ditulis ke', path.relative(process.cwd(), OUT));
})().catch((e) => { console.error(e.message); process.exit(1); });
