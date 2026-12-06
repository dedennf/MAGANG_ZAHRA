'use strict';
/* Uji pembacaan angka di validasi server: koordinat tidak boleh dibaca sebagai format ribuan. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanRaster } = require('../src/repo');

test('batas koordinat dengan tepat tiga desimal tetap desimal', () => {
  const r = cleanRaster({ jenis: 'dem', url: 'x.webp', bounds: [['-6.23981', '106.6758'], ['-6.239', '106.677']], legenda: { min: '28.500', max: '41,2' } });
  assert.deepEqual(r.bounds, [[-6.23981, 106.6758], [-6.239, 106.677]]);
  assert.equal(r.legenda.min, 28.5);
  assert.equal(r.legenda.max, 41.2);
});
