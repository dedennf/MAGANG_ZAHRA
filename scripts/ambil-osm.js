#!/usr/bin/env node
/**
 * Ambil fasilitas publik di sekitar Vazza Living dari OpenStreetMap (Overpass API)
 * lalu tulis ke frontend/vazza/fasilitas-osm.js.
 *
 *   node scripts/ambil-osm.js            (radius bawaan 5000 m)
 *   node scripts/ambil-osm.js --radius 3000
 *
 * Data OSM: © OpenStreetMap contributors, lisensi ODbL 1.0 (https://www.openstreetmap.org/copyright).
 * Hasilnya hanya sebaik data OSM di wilayah itu, jadi tetap perlu dicek ulang di lapangan.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const CENTER = [-6.257708, 106.684198]; // samakan dengan CENTER di frontend/vazza/vazza-data.js
const arg = process.argv.indexOf('--radius');
const RADIUS = arg > 0 ? Number(process.argv[arg + 1]) : 5000;
const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const OUT = path.join(__dirname, '..', 'frontend', 'vazza', 'fasilitas-osm.js');

const A = `(around:${RADIUS},${CENTER[0]},${CENTER[1]})`;
const QUERY = `[out:json][timeout:120];
(
  nwr["amenity"~"^(school|kindergarten|university|college|hospital|clinic|doctors|pharmacy|place_of_worship|marketplace|townhall|police|fire_station|post_office|bank|atm|fuel|charging_station|bus_station)$"]${A};
  nwr["shop"~"^(mall|supermarket|convenience|department_store)$"]${A};
  nwr["leisure"~"^(park|pitch|sports_centre|stadium)$"]${A};
  nwr["railway"="station"]${A};
  nwr["highway"="bus_stop"]${A};
  nwr["barrier"="toll_booth"]${A};
  nwr["office"="government"]${A};
);
out center tags;`;

const has = (s, re) => re.test(String(s || '').toLowerCase());

/** Petakan tag OSM ke kategori dan tipe yang dipakai peta Vazza. null = dilewati. */
function classify(t) {
  const nm = t.name || '';
  const a = t.amenity, sh = t.shop, le = t.leisure;
  if (t.barrier === 'toll_booth') return ['transportasi', 'Gerbang tol'];
  if (t.railway === 'station') return ['transportasi', 'Stasiun KRL'];
  if (a === 'bus_station') return ['transportasi', 'Terminal bus'];
  if (t.highway === 'bus_stop') return ['transportasi', has(nm, /transjakarta|tj\b/) ? 'Halte TransJakarta' : 'Halte bus'];

  if (a === 'kindergarten' || (a === 'school' && has(nm, /\b(tk|paud|ra|kb)\b|taman kanak/))) return ['pendidikan', 'TK'];
  if (a === 'school' || a === 'university' || a === 'college') {
    if (has(nm, /\b(sma|smk|ma|man|sman|smkn|slta)\b/)) return ['pendidikan', 'SMA'];
    if (has(nm, /\b(smp|mts|smpn|sltp)\b/)) return ['pendidikan', 'SMP'];
    if (has(nm, /\b(sd|sdn|sdit|mi|min)\b|sekolah dasar/)) return ['pendidikan', 'SD'];
    if (a !== 'school') return ['pendidikan', 'Kampus'];
    return ['pendidikan', 'Sekolah'];
  }

  // nama lebih bisa dipercaya daripada tag: banyak bidan dan puskesmas ditandai hospital
  if ((a === 'hospital' || a === 'clinic' || a === 'doctors') && has(nm, /puskesmas/)) return ['kesehatan', 'Puskesmas'];
  if (a === 'hospital' && !has(nm, /bidan|klinik|praktek|praktik|dokter|dr\./)) return ['kesehatan', 'Rumah sakit'];
  if (a === 'hospital') return ['kesehatan', 'Klinik'];
  if (a === 'clinic' || a === 'doctors') return ['kesehatan', 'Klinik'];
  if (a === 'pharmacy') return ['kesehatan', 'Apotek'];

  if (a === 'place_of_worship') {
    const r = t.religion;
    if (r === 'muslim') return ['ibadah', has(nm, /mus(h)?all?a|mushol|langgar|surau/) ? 'Musala' : 'Masjid'];
    if (r === 'christian') return ['ibadah', 'Gereja'];
    if (r === 'buddhist') return ['ibadah', 'Vihara'];
    if (r === 'hindu') return ['ibadah', 'Pura'];
    if (r === 'confucian' || r === 'taoist' || r === 'chinese_folk') return ['ibadah', 'Klenteng'];
    if (has(nm, /gereja|church|paroki/)) return ['ibadah', 'Gereja'];
    if (has(nm, /masjid|mesjid/)) return ['ibadah', 'Masjid'];
    if (has(nm, /mus(h)?all?a|mushol/)) return ['ibadah', 'Musala'];
    if (has(nm, /vihara|wihara/)) return ['ibadah', 'Vihara'];
    if (has(nm, /\bpura\b/)) return ['ibadah', 'Pura'];
    return ['ibadah', 'Tempat ibadah'];
  }

  // amenity=marketplace kadang dipakai untuk toko biasa, jadi wajib bernama pasar
  if (a === 'marketplace') return has(nm, /pasar|market/) ? ['belanja', 'Pasar'] : null;
  if (sh === 'mall' || sh === 'department_store') return ['belanja', 'Pusat belanja'];
  if (sh === 'supermarket') return ['belanja', 'Supermarket'];
  if (sh === 'convenience') return ['belanja', 'Minimarket'];

  if (a === 'townhall' || t.office === 'government') {
    if (has(nm, /kecamatan|\bcamat\b/)) return ['layanan', 'Kantor kecamatan'];
    if (has(nm, /kelurahan|\blurah\b|desa/)) return ['layanan', 'Kantor kelurahan'];
    if (a === 'townhall') return ['layanan', 'Kantor pemerintahan'];
    return nm ? ['layanan', 'Kantor pemerintahan'] : null;
  }
  if (a === 'police') return ['layanan', 'Polsek'];
  if (a === 'fire_station') return ['layanan', 'Pemadam kebakaran'];
  if (a === 'post_office') return ['layanan', 'Kantor pos'];

  if (le === 'park') return ['ruang', 'Taman'];
  if (le === 'pitch' || le === 'sports_centre' || le === 'stadium') return ['ruang', 'Lapangan olahraga'];

  if (a === 'bank') return ['keuangan', 'Kantor bank'];
  if (a === 'atm') return ['keuangan', 'ATM'];
  if (a === 'fuel') return ['spbu', 'SPBU'];
  if (a === 'charging_station') return ['spbu', 'Pengisian kendaraan listrik'];
  return null;
}

async function fetchOverpass() {
  let last;
  for (const url of SERVERS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'webgis-vazza-magang/1.0' },
        body: `data=${encodeURIComponent(QUERY)}`,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      // server Overpass yang bermasalah sering membalas HTML berisi pesan error, bukan JSON
      if (!text.trimStart().startsWith('{')) throw new Error((text.match(/Error<\/strong>:([^<]+)/) || [, 'balasan bukan JSON'])[1].trim());
      const json = JSON.parse(text);
      if (!Array.isArray(json.elements)) throw new Error('balasan tanpa daftar elements');
      return { json, url };
    } catch (e) { last = e; console.warn(`Gagal di ${url}: ${e.message}`); }
  }
  throw last;
}

const haversine = ([la1, lo1], [la2, lo2]) => {
  const R = 6371008.8, r = Math.PI / 180;
  const a = Math.sin(((la2 - la1) * r) / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(((lo2 - lo1) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};

if (require.main !== module) { module.exports = { classify, QUERY }; return; }

(async () => {
  const { json, url } = await fetchOverpass();
  const seen = new Set();
  const out = [];
  const tanpaNama = {};
  for (const el of json.elements) {
    const t = el.tags || {};
    const c = classify(t);
    if (!c) continue;
    const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
    if (lat == null) continue;
    // lapangan dan halte tanpa nama terlalu banyak dan sulit dikenali, jadi dilewati
    if (!t.name && ['Lapangan olahraga', 'Halte bus', 'ATM', 'Sekolah'].includes(c[1])) continue;
    // hindari dobel (misalnya node dan bangunan untuk masjid yang sama)
    const key = `${c[1]}|${(t.name || '').toLowerCase()}|${lat.toFixed(3)}|${lng.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!t.name) tanpaNama[c[1]] = (tanpaNama[c[1]] || 0) + 1;
    out.push({
      id: `osm-${el.type[0]}${el.id}`, cat: c[0], type: c[1],
      nama: t.name || `${c[1]} (tanpa nama di OSM)`,
      lat: +lat.toFixed(6), lng: +lng.toFixed(6),
      garis: Math.round(haversine(CENTER, [lat, lng])),
      osm: `${el.type}/${el.id}`,
    });
  }
  out.sort((a, b) => a.garis - b.garis);
  out.forEach((f) => delete f.garis);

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
  console.log(Object.entries(ringkas).sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${k}: ${v}${tanpaNama[k] ? ` (${tanpaNama[k]} tanpa nama)` : ''}`).join('\n'));
})().catch((e) => { console.error(e.message); process.exit(1); });
