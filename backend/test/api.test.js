/* Uji API end-to-end dengan database sementara. Jalankan: npm test */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'geoproperti-'));
process.env.STORAGE_DIR = tmp;
process.env.ADMIN_USER = 'admin';
process.env.ADMIN_PASSWORD = 'rahasia-uji-123';

const app = require('../server');
let server, base, cookie = '';

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const call = async (method, url, body, { form, noHeader } = {}) => {
  const headers = { cookie };
  if (!noHeader) headers['X-Requested-With'] = 'fetch';
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method, headers, body: payload });
  const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = res.headers.get('content-type') || '';
  return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text() };
};

test('API publik mengembalikan data awal (seed)', async () => {
  const g = await call('GET', '/api/grid');
  assert.equal(g.status, 200);
  assert.equal(g.body.type, 'FeatureCollection');
  assert.ok(g.body.features.length > 0);
  const l = await call('GET', '/api/listings');
  assert.ok(l.body.data.length > 0);
  const id = await call('GET', '/api/identity');
  assert.equal(id.body.universitas, 'Universitas Pendidikan Indonesia');
});

test('admin wajib login', async () => {
  const r = await call('PUT', '/api/admin/identity', { nim: '123' });
  assert.equal(r.status, 401);
});

test('login salah ditolak, login benar diterima', async () => {
  assert.equal((await call('POST', '/api/admin/login', { username: 'admin', password: 'salah' })).status, 401);
  const ok = await call('POST', '/api/admin/login', { username: 'admin', password: 'rahasia-uji-123' });
  assert.equal(ok.status, 200);
  assert.match(cookie, /^sid=/);
});

test('perubahan tanpa header X-Requested-With ditolak (anti-CSRF)', async () => {
  const r = await call('PUT', '/api/admin/identity', { nim: '1' }, { noHeader: true });
  assert.equal(r.status, 403);
});

test('ubah identitas tampil di API publik', async () => {
  const r = await call('PUT', '/api/admin/identity', { nama: 'Zahra Uji', nim: '2200001', email: 'bukan-email' });
  assert.equal(r.status, 400);
  const ok = await call('PUT', '/api/admin/identity', { nama: 'Zahra Uji', nim: '2200001' });
  assert.equal(ok.status, 200);
  assert.equal((await call('GET', '/api/identity')).body.nim, '2200001');
});

test('CRUD listing + harga dihitung otomatis', async () => {
  const c = await call('POST', '/api/admin/listings', { id: 'T-1', nama: 'Uji', tipe: 'rumah', tahun: 2025, lat: -6.27, lng: 106.72, luas_tanah: 100, harga_total: 2000000000 });
  assert.equal(c.status, 201);
  assert.equal(c.body.harga_m2, 20000000);
  assert.equal((await call('POST', '/api/admin/listings', { id: 'T-1', nama: 'x', tipe: 'rumah', tahun: 2025, lat: 0, lng: 0, luas_tanah: 1, harga_m2: 1 })).status, 400);
  assert.equal((await call('POST', '/api/admin/listings', { nama: 'x', tipe: 'villa', tahun: 2025, lat: 0, lng: 0, luas_tanah: 1, harga_m2: 1 })).status, 400);
  const u = await call('PUT', '/api/admin/listings/T-1', { nama: 'Uji 2', tipe: 'ruko', tahun: 2024, lat: -6.27, lng: 106.72, luas_tanah: 100, harga_m2: 30000000 });
  assert.equal(u.body.harga_total, 3000000000);
  assert.equal((await call('DELETE', '/api/admin/listings/T-1')).status, 200);
  assert.equal((await call('DELETE', '/api/admin/listings/T-1')).status, 404);
});

test('import CSV (titik koma, angka format Indonesia) dan validasi baris', async () => {
  const csv = 'id;nama;tipe;tahun;zona;lat;lng;luas_tanah;luas_bangunan;harga_m2;harga_total\nC-1;Satu;rumah;2025;Pusat;-6,27;106,72;120;150;;2.400.000.000\n';
  const fd = new FormData(); fd.append('file', new Blob([csv]), 'a.csv'); fd.append('mode', 'replace');
  const r = await call('POST', '/api/admin/listings/import', undefined, { form: fd });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const all = (await call('GET', '/api/listings')).body.data;
  assert.equal(all.length, 1);
  assert.equal(all[0].harga_m2, 20000000);
  assert.equal(all[0].lat, -6.27);
  const bad = new FormData(); bad.append('file', new Blob(['id,nama,tipe\nX,Y,villa\n']), 'b.csv');
  const rb = await call('POST', '/api/admin/listings/import', undefined, { form: bad });
  assert.equal(rb.status, 400);
  assert.equal((await call('GET', '/api/listings')).body.data.length, 1, 'data lama tidak berubah bila import gagal');
});

test('ganti grid GeoJSON dengan validasi', async () => {
  const bad = new FormData(); bad.append('file', new Blob(['{"type":"FeatureCollection","features":[]}']), 'g.geojson');
  assert.equal((await call('PUT', '/api/admin/grid', undefined, { form: bad })).status, 400);
  const gj = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { id: 'A', zona: 'Pusat', harga_m2: { rumah: { 2024: 1, 2025: 2 }, ruko: { 2025: 3 }, kavling: { 2025: 4 } } }, geometry: { type: 'Polygon', coordinates: [[[106.7, -6.2], [106.71, -6.2], [106.71, -6.21], [106.7, -6.2]]] } }] };
  const fd = new FormData(); fd.append('file', new Blob([JSON.stringify(gj)]), 'g.geojson');
  const r = await call('PUT', '/api/admin/grid', undefined, { form: fd });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.tahun, [2024, 2025]);
});

test('unggah model GLB: tolak file palsu, terima GLB asli, file tersaji', async () => {
  const fake = new FormData(); fake.append('file', new Blob(['bukan glb']), 'x.glb');
  fake.append('data', JSON.stringify({ nama: 'X', lat: -6.27, lng: 106.72 }));
  assert.equal((await call('POST', '/api/admin/models', undefined, { form: fake })).status, 400);

  const glb = fs.readFileSync(path.join(__dirname, '../../frontend/models/rumah-contoh.glb'));
  const fd = new FormData(); fd.append('file', new Blob([glb]), 'rumah.glb');
  fd.append('data', JSON.stringify({ id: 'M-UJI', nama: 'Rumah Uji', lat: -6.27, lng: 106.72, hotspots: [{ label: 'Atap', posisi: '0m 7m 0m' }] }));
  const r = await call('POST', '/api/admin/models', undefined, { form: fd });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.match(r.body.file, /^uploads\/models\/.+\.glb$/);
  const f = await fetch(`${base}/${r.body.file}`);
  assert.equal(f.status, 200);

  const exe = new FormData(); exe.append('file', new Blob(['x']), 'jahat.exe'); exe.append('data', '{}');
  assert.equal((await call('POST', '/api/admin/models', undefined, { form: exe })).status, 400);

  assert.equal((await call('DELETE', '/api/admin/models/M-UJI')).status, 200);
  assert.equal((await fetch(`${base}/${r.body.file}`)).status, 404, 'file ikut terhapus');
});

test('raster: validasi batas koordinat', async () => {
  const bad = await call('POST', '/api/admin/rasters', { jenis: 'ortho', format: 'tiles', url: 'x/{z}/{x}/{y}.png', bounds: [[-6.2, 106.8], [-6.3, 106.7]] });
  assert.equal(bad.status, 400);
  const ok = await call('POST', '/api/admin/rasters', { id: 'R1', jenis: 'dem', format: 'tiles', url: 't/{z}/{x}/{y}.png', bounds: [[-6.3, 106.7], [-6.2, 106.8]], legenda: { min: 20, max: 45, satuan: 'm' } });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.legenda.max, 45);
});

test('ganti password lalu logout', async () => {
  assert.equal((await call('PUT', '/api/admin/password', { lama: 'salah', baru: 'abcdefgh1' })).status, 400);
  assert.equal((await call('PUT', '/api/admin/password', { lama: 'rahasia-uji-123', baru: 'pendek' })).status, 400);
  assert.equal((await call('PUT', '/api/admin/password', { lama: 'rahasia-uji-123', baru: 'passwordBaru99' })).status, 200);
  await call('POST', '/api/admin/logout');
  assert.equal((await call('GET', '/api/admin/me')).status, 401);
});
