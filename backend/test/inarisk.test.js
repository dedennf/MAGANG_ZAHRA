/* Uji klasifikasi indeks dan pembuatan grid inaRISK (tanpa internet). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { kelasDari, buatGrid } = require('../src/inarisk');

test('kelas indeks mengikuti ambang Kajian Risiko Bencana BNPB', () => {
  assert.equal(kelasDari(''), 0);
  assert.equal(kelasDari(null), 0);
  assert.equal(kelasDari(0), 1);
  assert.equal(kelasDari('0.333333343'), 1);
  assert.equal(kelasDari(0.334), 2);
  assert.equal(kelasDari(0.666), 2);
  assert.equal(kelasDari(0.6669), 3);
  assert.equal(kelasDari(1), 3);
});

test('grid hanya berisi titik di dalam lingkaran, berjarak sesuai step', () => {
  const g = buatGrid([-6.257708, 106.684198], 1000, 100);
  assert.equal(g.sisi, 21);
  assert.ok(g.titik.length > 300 && g.titik.length < 21 * 21);
  const tengah = g.titik.find((p) => p.i === 10 * 21 + 10);
  assert.ok(Math.abs(tengah.lat + 6.257708) < 1e-9 && Math.abs(tengah.lng - 106.684198) < 1e-9);
  assert.ok(!g.titik.some((p) => p.i === 0), 'pojok grid di luar lingkaran');
});

test('cuplikan lama: banjir bandang dan tanah longsor dibuang saat dinormalisasi', () => {
  const { normalisasi, BAHAYA } = require('../src/inarisk');
  assert.deepEqual(BAHAYA.map((b) => b.id), ['banjir', 'cuaca_ekstrem', 'gempabumi', 'kekeringan']);
  const lama = { grid: { sisi: 1, lapisan: { banjir: '1', banjir_bandang: '0', tanah_longsor: '2', gempabumi: '3' } },
    titik: [{ id: 'banjir' }, { id: 'banjir_bandang' }, { id: 'tanah_longsor' }, { id: 'gempabumi' }] };
  const n = normalisasi(lama);
  assert.deepEqual(Object.keys(n.grid.lapisan), ['banjir', 'gempabumi']);
  assert.deepEqual(n.titik.map((t) => t.id), ['banjir', 'gempabumi']);
});
