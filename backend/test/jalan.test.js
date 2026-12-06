/* Uji jarak lewat jalan: graf, jalan satu arah, Dijkstra, dan pohon ringkas (tanpa internet). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const jalan = require('../src/jalan');

// grid kecil: pusat di (0,0). Ruas lurus ke timur 1-2-3, jalan pintas 1-4 satu arah ke arah 1 saja.
const g = (lat, lon) => ({ lat, lon });
const E = 0.001; // sekitar 111 m
const ways = [
  { type: 'way', nodes: [1, 2, 3], geometry: [g(0, 0), g(0, E), g(0, 2 * E)], tags: { highway: 'residential' } },
  { type: 'way', nodes: [3, 4], geometry: [g(0, 2 * E), g(E, 2 * E)], tags: { highway: 'residential' } },
  { type: 'way', nodes: [4, 1], geometry: [g(E, 2 * E), g(0, 0)], tags: { highway: 'residential', oneway: 'yes' } },
  { type: 'way', nodes: [1, 5], geometry: [g(0, 0), g(-E, 0)], tags: { highway: 'residential', access: 'no' } },
];

test('arah jalan satu arah', () => {
  assert.equal(jalan.arah({ oneway: 'yes' }), 1);
  assert.equal(jalan.arah({ oneway: '-1' }), -1);
  assert.equal(jalan.arah({ junction: 'roundabout' }), 1);
  assert.equal(jalan.arah({ highway: 'motorway', oneway: 'no' }), 0);
  assert.equal(jalan.arah({ highway: 'residential' }), 0);
});

test('rute terpendek menghormati jalan satu arah dan melewati jalan tertutup', () => {
  const { P, adj } = jalan.buatGraf(ways);
  assert.equal(P.length, 4, 'ruas access=no tidak masuk graf');
  const { dist } = jalan.dijkstra(adj, 0);
  const ke4 = dist[3];
  // dari 1 ke 4 tidak boleh lewat pintas (satu arah 4 -> 1), harus memutar lewat 3
  assert.ok(Math.abs(ke4 - 3 * 111.2) < 2, `jarak ${ke4}`);
});

test('pohon ringkas: jarak jalan lebih panjang dari garis lurus dan titik lurus dibuang', () => {
  const center = [0, 0.00001];
  const fas = [{ lat: E + 0.00005, lng: 2 * E }];
  const h = jalan.hitung({ center, elements: ways, fasilitas: fas });
  const n = h.simpul.length / 4;
  assert.equal(h.simpul[2], -1, 'simpul pertama adalah akar');
  // titik 2 berada di garis lurus 1-3 sehingga dibuang: tersisa akar, 3, 4
  assert.equal(n, 3);
  const jarakAkhir = h.simpul[(n - 1) * 4 + 3];
  const lurus = jalan.haversine(center, [fas[0].lat, fas[0].lng]);
  assert.ok(jarakAkhir > lurus * 1.3, `${jarakAkhir} vs ${lurus}`);
  for (let i = 1; i < n; i++) assert.ok(h.simpul[i * 4 + 2] < i, 'induk selalu lebih dulu');
});

test('cuplikan frontend/js/jalan.js cocok dengan titik pusat bawaan', () => {
  global.window = {};
  require('../../frontend/js/jalan.js');
  const { DEFAULT_VAZZA } = require('../src/vazza');
  const J = window.VAZZA_JALAN;
  assert.ok(jalan.haversine(J.pusat, [DEFAULT_VAZZA.pusat.lat, DEFAULT_VAZZA.pusat.lng]) < 30);
  assert.equal(J.simpul.length % 4, 0);
  assert.ok(J.simpul.length / 4 > 100);
});
