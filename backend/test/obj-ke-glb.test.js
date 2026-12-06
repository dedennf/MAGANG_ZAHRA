/* Uji pengubah OBJ + MTL + tekstur (ekspor Metashape) menjadi GLB, tanpa browser. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const K = require('../../frontend/js/obj-ke-glb.js');

// JPEG terkecil yang dikenali dari tanda awalnya (isi gambar tidak dibaca pengubah)
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const x0 = 683500, y0 = 9307900;
const OBJ = `mtllib model.mtl
v ${x0} ${y0} 40
v ${x0 + 2} ${y0} 40
v ${x0 + 2} ${y0 + 2} 40
v ${x0} ${y0 + 2} 43
vt 0 0
vt 1 0
vt 1 1
vt 0 1
usemtl bahan0
f 1/1 2/2 3/3 4/4
`;
const MTL = 'newmtl bahan0\nKd 1 1 1\nmap_Kd -s 1 1 1 D:\\ekspor\\Model.JPG\n';

function bacaGlb(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  assert.equal(dv.getUint32(0, true), 0x46546c67, 'magic glTF');
  assert.equal(dv.getUint32(8, true), u8.byteLength, 'panjang total');
  const jl = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jl)));
  const bin = u8.subarray(20 + jl + 8);
  return { json, bin };
}

test('OBJ bertekstur jadi GLB: segitiga, tekstur, unlit, dan titik 0', () => {
  const { glb, info } = K.konversi({ obj: OBJ, mtl: MTL, gambar: { 'model.jpg': JPG } });
  assert.equal(info.segitiga, 2, 'poligon 4 sudut dipecah jadi 2 segitiga');
  assert.equal(info.tekstur, 1);
  assert.deepEqual(info.hilang, []);
  assert.deepEqual(info.pusat, [x0 + 1, y0 + 1, 40]);
  const { json, bin } = bacaGlb(glb);
  assert.equal(json.images[0].mimeType, 'image/jpeg');
  assert.ok(json.extensionsUsed.includes('KHR_materials_unlit'));
  const pos = json.accessors[json.meshes[0].primitives[0].attributes.POSITION];
  // Z ke atas diputar jadi Y ke atas, dasar model di 0, tengah datar di 0
  assert.deepEqual(pos.min.map((v) => Math.round(v * 1000) / 1000), [-1, 0, -1]);
  assert.deepEqual(pos.max.map((v) => Math.round(v * 1000) / 1000), [1, 3, 1]);
  assert.equal(json.buffers[0].byteLength, bin.byteLength);
  const img = json.bufferViews[json.images[0].bufferView];
  assert.deepEqual([...bin.subarray(img.byteOffset, img.byteOffset + 2)], [0xff, 0xd8]);
});

test('tekstur yang tidak ikut dipilih dilaporkan, model tetap jadi', () => {
  const { info } = K.konversi({ obj: OBJ, mtl: MTL, gambar: {} });
  assert.deepEqual(info.hilang, ['Model.JPG']);
  assert.equal(info.tekstur, 0);
});

test('indeks negatif, sumbu Y, dan pesan file kosong', () => {
  const obj = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf -3 -2 -1\n';
  const { info, glb } = K.konversi({ obj, atasZ: false });
  assert.equal(info.segitiga, 1);
  const pos = bacaGlb(glb).json.accessors[0];
  assert.deepEqual(pos.max, [0.5, 1, 0]);
  assert.throws(() => K.konversi({ obj: '# kosong\n' }), /tidak berisi titik/);
  assert.throws(() => K.konversi({ obj: 'v 0 0 0\n' }), /tidak berisi sisi/);
});
