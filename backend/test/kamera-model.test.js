const test = require('node:test');
const assert = require('node:assert');
const K = require('../../frontend/js/kamera-model.js');

const dekat = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} != ${b}`));

test('kamera-model: rotasi model mengikuti Euler YXZ model-viewer', () => {
  dekat(K.keScene([1, 2, 3], [0, 0, 0]), [1, 2, 3]);
  dekat(K.keScene([1, 0, 0], [0, 90, 0]), [0, 0, -1]); // yaw 90: X ke -Z
  dekat(K.keScene([0, 1, 0], [90, 0, 0]), [0, 0, 1]); // pitch 90: Y ke +Z
  dekat(K.keScene([1, 0, 0], [0, 0, 90]), [0, 1, 0]); // roll 90: X ke +Y
  // urutan: Z dulu, lalu X, lalu Y
  const bertahap = K.keScene(K.keScene(K.keScene([1, 2, 3], [0, 0, 30]), [40, 0, 0]), [0, 50, 0]);
  dekat(K.keScene([1, 2, 3], [40, 50, 30]), bertahap);
});

test('kamera-model: data tersimpan <-> pengaturan', () => {
  const c = K.dariData({ pusat: '1m 2m 3m', orbit: '400deg 60deg 22m', fov: '30deg', orientasi: '10deg 20deg 30deg', putar: '-5deg' });
  assert.deepEqual(c.pusat, [1, 2, 3]);
  assert.equal(c.theta, 40); // dinormalkan ke -180..180
  assert.deepEqual(c.rot, [20, 30, 10]); // [x=pitch, y=yaw, z=roll]
  const d = K.keData(c);
  assert.equal(d.orientasi, '10deg 20deg 30deg');
  assert.equal(d.pusat, '1m 2m 3m');
  assert.equal(d.orbit, '40deg 60deg 22m');
  assert.equal(d.putar, '-5deg');
  // target = pusat yang diputar
  assert.equal(d.target, K.keViewer(c).target);
  const bawaan = K.dariData(null);
  assert.equal(bawaan.pusat, null);
  assert.equal(K.keViewer(bawaan).target, 'auto auto auto');
  assert.equal(K.keData(bawaan).orbit, undefined); // jarak otomatis: sudut tidak dipaksakan
  // data lama (hanya target, tanpa pusat) tetap terbaca
  assert.deepEqual(K.dariData({ target: '4m 5m 6m' }).pusat, [4, 5, 6]);
  assert.equal(K.labelKeTarget('1m 0m 0m', '0deg 0deg 90deg'), '0m 0m -1m');
});
