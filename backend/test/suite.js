/**
 * Rangkaian uji API end-to-end, dipakai dua kali:
 *   api.test.js       -> penyimpanan lokal (SQLite + disk)
 *   supabase.test.js  -> driver Supabase dengan tiruan Supabase lokal
 * Berkas ini tidak diawali/diakhiri .test.js sehingga tidak dijalankan sendiri.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = function suite({ cleanup } = {}) {
const app = require('../server');
/** URL file: relatif (lokal, uploads/..) atau penuh (Supabase). */
const fileUrl = (u) => (/^https?:/.test(u) ? u : `${base}/${u}`);
let server, base, cookie = '';

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.close(); if (cleanup) await cleanup(); });

const call = async (method, url, body, { noHeader } = {}) => {
  const headers = { cookie };
  if (!noHeader) headers['X-Requested-With'] = 'fetch';
  let payload;
  if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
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

/** Alur unggah dua langkah seperti di admin: minta tiket, lalu PUT isi file ke URL tiket. */
const upload = async (kind, name, content) => {
  const buf = Buffer.isBuffer(content) ? content : Buffer.from(content);
  const t = await call('POST', '/api/admin/uploads', { kind, name, size: buf.length });
  if (t.status !== 200) return t;
  const put = await fetch(new URL(t.body.upload.url, base), { method: t.body.upload.method, headers: { ...t.body.upload.headers, cookie }, body: buf });
  assert.equal(put.status, 200, await put.text());
  return t;
};

test('tiket unggah: jenis & ekstensi & ukuran dicek, tanda tangan tidak bisa dipalsukan', async () => {
  assert.equal((await call('POST', '/api/admin/uploads', { kind: 'model', name: 'jahat.exe', size: 10 })).status, 400);
  assert.equal((await call('POST', '/api/admin/uploads', { kind: 'apa', name: 'a.glb', size: 10 })).status, 400);
  assert.equal((await call('POST', '/api/admin/uploads', { kind: 'logo', name: 'a.png', size: 999 * 1024 * 1024 })).status, 400);
  const t = await call('POST', '/api/admin/uploads', { kind: 'logo', name: 'a.png', size: 4 });
  assert.equal(t.status, 200);
  assert.match(t.body.path, /^logo\/[a-z0-9]+-[0-9a-f]{8}\.png$/);
  if (!t.body.upload.sameOrigin) return; // mode Supabase: tanda tangan dicek Supabase Storage
  const u = new URL(t.body.upload.url, base);
  u.searchParams.set('path', 'logo/../../server.js');
  const bad = await fetch(u, { method: 'PUT', headers: { ...t.body.upload.headers, cookie }, body: 'abcd' });
  assert.equal(bad.status, 400);
  // tanpa login tidak bisa mengunggah
  const anon = await fetch(new URL(t.body.upload.url, base), { method: 'PUT', headers: t.body.upload.headers, body: 'abcd' });
  assert.equal(anon.status, 401);
});

test('import CSV (titik koma, angka format Indonesia) dan validasi baris', async () => {
  const csv = 'id;nama;tipe;tahun;zona;lat;lng;luas_tanah;luas_bangunan;harga_m2;harga_total\nC-1;Satu;rumah;2025;Pusat;-6,27;106,72;120;150;;2.400.000.000\n';
  const t = await upload('csv', 'a.csv', csv);
  const r = await call('POST', '/api/admin/listings/import', { path: t.body.path, mode: 'replace' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const all = (await call('GET', '/api/listings')).body.data;
  assert.equal(all.length, 1);
  assert.equal(all[0].harga_m2, 20000000);
  assert.equal(all[0].lat, -6.27);
  // file sementara dihapus setelah dibaca, jadi tidak bisa dipakai dua kali
  assert.equal((await call('POST', '/api/admin/listings/import', { path: t.body.path, mode: 'replace' })).status, 400);
  const tb = await upload('csv', 'b.csv', 'id,nama,tipe\nX,Y,villa\n');
  assert.equal((await call('POST', '/api/admin/listings/import', { path: tb.body.path, mode: 'replace' })).status, 400);
  assert.equal((await call('GET', '/api/listings')).body.data.length, 1, 'data lama tidak berubah bila import gagal');
  const dup = await upload('csv', 'c.csv', 'id,nama,tipe,tahun,lat,lng,luas_tanah,harga_m2\nD,a,rumah,2025,-6.27,106.72,100,1\nD,b,rumah,2025,-6.27,106.72,100,1\n');
  assert.equal((await call('POST', '/api/admin/listings/import', { path: dup.body.path, mode: 'append' })).status, 400);
  // path di luar folder tmp ditolak
  assert.equal((await call('POST', '/api/admin/listings/import', { path: 'models/x.csv', mode: 'append' })).status, 400);
});

test('ganti grid GeoJSON dengan validasi', async () => {
  const bad = await upload('geojson', 'g.geojson', '{"type":"FeatureCollection","features":[]}');
  assert.equal((await call('PUT', '/api/admin/grid', { path: bad.body.path })).status, 400);
  const gj = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { id: 'A', zona: 'Pusat', harga_m2: { rumah: { 2024: 1, 2025: 2 }, ruko: { 2025: 3 }, kavling: { 2025: 4 } } }, geometry: { type: 'Polygon', coordinates: [[[106.7, -6.2], [106.71, -6.2], [106.71, -6.21], [106.7, -6.2]]] } }] };
  const t = await upload('geojson', 'g.geojson', JSON.stringify(gj));
  const r = await call('PUT', '/api/admin/grid', { path: t.body.path });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.tahun, [2024, 2025]);
  assert.equal((await call('GET', '/api/grid')).body.features.length, 1);
});

test('identitas: unggah logo lewat URL hasil unggahan', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const t = await upload('logo', 'logo.png', png);
  const r = await call('POST', '/api/admin/identity/logo_kampus', { url: t.body.url });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.logo_kampus, t.body.url);
  assert.equal((await fetch(fileUrl(t.body.url))).status, 200);
  // URL yang bukan hasil unggahan ditolak
  assert.equal((await call('POST', '/api/admin/identity/foto', { url: 'https://contoh.com/x.png' })).status, 400);
});

test('unggah model GLB: tolak file palsu, terima GLB asli, file tersaji', async () => {
  const fake = await upload('model', 'x.glb', 'bukan glb');
  assert.equal((await call('POST', '/api/admin/models', { nama: 'X', lat: -6.27, lng: 106.72, file: fake.body.url })).status, 400);
  assert.equal((await fetch(fileUrl(fake.body.url))).status, 404, 'file palsu langsung dibuang');
  assert.equal((await call('POST', '/api/admin/models', { nama: 'X', lat: -6.27, lng: 106.72 })).status, 400, 'model wajib punya file');

  const glb = fs.readFileSync(path.join(__dirname, '../../frontend/models/rumah-contoh.glb'));
  const t = await upload('model', 'rumah.glb', glb);
  const r = await call('POST', '/api/admin/models', { id: 'M-UJI', nama: 'Rumah Uji', lat: -6.27, lng: 106.72, file: t.body.url, hotspots: [{ label: 'Atap', posisi: '0m 7m 0m' }] });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.match(r.body.file, /models\/[a-z0-9]+-[0-9a-f]{8}\.glb$/);
  assert.equal((await fetch(fileUrl(r.body.file))).status, 200);

  // edit tanpa file baru: file lama tetap
  const e = await call('PUT', '/api/admin/models/M-UJI', { nama: 'Rumah Uji 2', lat: -6.27, lng: 106.72, file: r.body.file });
  assert.equal(e.status, 200, JSON.stringify(e.body));
  assert.equal(e.body.file, r.body.file);

  assert.equal((await call('DELETE', '/api/admin/models/M-UJI')).status, 200);
  assert.equal((await fetch(fileUrl(r.body.file))).status, 404, 'file ikut terhapus');
});

test('konten artikel: baca, simpan, dibersihkan sesuai templat', async () => {
  const pub = await call('GET', '/api/konten');
  assert.equal(pub.status, 200);
  assert.equal(pub.body.draft, true);
  assert.ok(pub.body.latar.paragraf.length > 0);
  const k = (await call('GET', '/api/admin/konten')).body;
  k.draft = false;
  k.latar.lead = 'Lead baru';
  k.latar.paragraf = ['Paragraf **satu**', 'Paragraf dua'];
  k.analisis.akses.baris = [{ label: 'Dekat', nilai: 'Rp 30 jt', persen: 250 }];
  k.liar = '<script>';
  const r = await call('PUT', '/api/admin/konten', k);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const after = (await call('GET', '/api/konten')).body;
  assert.equal(after.draft, false);
  assert.equal(after.latar.lead, 'Lead baru');
  assert.deepEqual(after.latar.paragraf, ['Paragraf **satu**', 'Paragraf dua']);
  assert.equal(after.analisis.akses.baris[0].persen, 100, 'persen dibatasi 0 sampai 100');
  assert.equal(after.liar, undefined, 'kunci di luar templat dibuang');
  assert.ok(after.penutup.referensi.length > 0, 'bagian yang tidak dikirim tetap utuh');
});

test('raster: validasi batas koordinat', async () => {
  const bad = await call('POST', '/api/admin/rasters', { jenis: 'ortho', format: 'tiles', url: 'x/{z}/{x}/{y}.png', bounds: [[-6.2, 106.8], [-6.3, 106.7]] });
  assert.equal(bad.status, 400);
  const ok = await call('POST', '/api/admin/rasters', { id: 'R1', jenis: 'dem', format: 'tiles', url: 't/{z}/{x}/{y}.png', bounds: [[-6.3, 106.7], [-6.2, 106.8]], legenda: { min: 20, max: 45, satuan: 'm' } });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.legenda.max, 45);
});

test('Vazza: data awal dari file OSM, pengaturan, dan CRUD fasilitas survei', async () => {
  const pub = await call('GET', '/api/vazza');
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  assert.ok(pub.body.fasilitas.length > 100, 'fasilitas awal terisi dari frontend/vazza/fasilitas-osm.js');
  assert.equal(pub.body.pengaturan.pusat.lat, -6.257708);
  assert.equal(pub.body.pengaturan.wilayah.kelurahan, 'Pondok Kacang Barat');
  const f0 = pub.body.fasilitas[0];
  assert.deepEqual(Object.keys(f0).sort(), ['cat', 'id', 'lat', 'lng', 'nama', 'sumber', 'terverifikasi', 'type']);

  assert.equal((await call('GET', '/api/admin/vazza', undefined)).status, 200);
  // demografi: angka ribuan ditulis dengan titik
  const set = await call('PUT', '/api/admin/vazza', { demografi: { penduduk: '48.120', kepadatan: '9.650', tahun: '2024', sumber: 'BPS' } });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.equal(set.body.demografi.penduduk, 48120);
  assert.equal(set.body.pusat.lng, 106.684198, 'titik pusat tetap');
  assert.equal((await call('PUT', '/api/admin/vazza', { pusat: { lat: '-95' } })).status, 400);

  const bad = await call('POST', '/api/admin/vazza/fasilitas', { kategori: 'kuliner', tipe: 'Warung', nama: 'X', lat: -6.25, lng: 106.68 });
  assert.equal(bad.status, 400);
  const add = await call('POST', '/api/admin/vazza/fasilitas', { kategori: 'kesehatan', tipe: 'Klinik', nama: 'Klinik Survei', lat: '-6,2580', lng: '106.6845' });
  assert.equal(add.status, 201, JSON.stringify(add.body));
  assert.equal(add.body.sumber, 'survei');
  assert.equal(add.body.lat, -6.258);
  const edit = await call('PUT', `/api/admin/vazza/fasilitas/${f0.id}`, { kategori: f0.cat, tipe: f0.type, nama: 'Nama Hasil Survei', lat: f0.lat, lng: f0.lng, terverifikasi: true });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.disunting, true, 'fasilitas OSM yang disunting ditandai');
  const hide = await call('PUT', `/api/admin/vazza/fasilitas/${add.body.id}`, { kategori: 'kesehatan', tipe: 'Klinik', nama: 'Klinik Survei', lat: -6.258, lng: 106.6845, tampil: false });
  assert.equal(hide.body.tampil, false);
  const pub2 = await call('GET', '/api/vazza');
  assert.ok(!pub2.body.fasilitas.some((f) => f.id === add.body.id), 'yang disembunyikan tidak tampil di publik');
  assert.equal(pub2.body.fasilitas.find((f) => f.id === f0.id).nama, 'Nama Hasil Survei');
  assert.equal(pub2.body.pengaturan.demografi.penduduk, 48120);
  assert.equal((await call('DELETE', `/api/admin/vazza/fasilitas/${add.body.id}`)).status, 200);
  assert.equal((await call('DELETE', `/api/admin/vazza/fasilitas/${add.body.id}`)).status, 404);
});

test('Vazza: perbarui dari OSM tanpa menimpa suntingan admin dan hasil survei', async () => {
  const before = (await call('GET', '/api/admin/vazza')).body.fasilitas;
  const edited = before.find((f) => f.disunting);
  const plainOsm = before.filter((f) => f.sumber === 'osm' && !f.disunting);
  const survei = await call('POST', '/api/admin/vazza/fasilitas', { kategori: 'ibadah', tipe: 'Musala', nama: 'Musala Survei', lat: -6.2579, lng: 106.6843 });
  // server Overpass tiruan: satu fasilitas lama (nama berubah), satu baru, sisanya hilang
  const keep = plainOsm[0];
  const [type, num] = keep.osm.split('/');
  const asli = global.fetch;
  global.fetch = async (url, opt) => {
    if (!/overpass|mail\.ru/.test(String(url))) return asli(url, opt);
    return new Response(JSON.stringify({ elements: [
      { type, id: Number(num), lat: keep.lat, lon: keep.lng, tags: { amenity: 'pharmacy', name: 'Apotek Nama Baru' } },
      { type: 'node', id: 999001, lat: -6.2575, lon: 106.6845, tags: { amenity: 'fuel', name: 'SPBU Baru' } },
    ] }), { headers: { 'Content-Type': 'application/json' } });
  };
  let r;
  try { r = await call('POST', '/api/admin/vazza/osm'); } finally { global.fetch = asli; }
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.jumlah, 2);
  const after = (await call('GET', '/api/admin/vazza')).body;
  const byId = new Map(after.fasilitas.map((f) => [f.id, f]));
  assert.equal(byId.get(keep.id).nama, 'Apotek Nama Baru');
  assert.equal(byId.get(keep.id).cat, 'kesehatan');
  assert.ok(byId.has('osm-n999001'));
  assert.equal(byId.get(edited.id).nama, 'Nama Hasil Survei', 'suntingan admin dipertahankan');
  assert.ok(byId.has(survei.body.id), 'hasil survei tidak terhapus');
  assert.ok(!byId.has(plainOsm[1].id), 'fasilitas OSM yang hilang dari OSM dihapus');
  assert.equal(after.osm.jumlah, 2);
});

test('Vazza: server OSM tidak bisa dihubungi memberi pesan jelas', async () => {
  const asli = global.fetch;
  global.fetch = async (url, opt) => {
    if (!/overpass|mail\.ru/.test(String(url))) return asli(url, opt);
    return new Response('<p><strong>Error</strong>: runtime error: database hilang </p>', { status: 200 });
  };
  let r;
  try { r = await call('POST', '/api/admin/vazza/osm'); } finally { global.fetch = asli; }
  assert.equal(r.status, 502);
  assert.match(r.body.error, /tidak bisa dihubungi/);
});

test('ganti password: sesi lama gugur, sesi baru tetap jalan, lalu logout', async () => {
  assert.equal((await call('PUT', '/api/admin/password', { lama: 'salah', baru: 'abcdefgh1' })).status, 400);
  assert.equal((await call('PUT', '/api/admin/password', { lama: 'rahasia-uji-123', baru: 'pendek' })).status, 400);
  const lama = cookie;
  assert.equal((await call('PUT', '/api/admin/password', { lama: 'rahasia-uji-123', baru: 'passwordBaru99' })).status, 200);
  assert.notEqual(cookie, lama);
  assert.equal((await call('GET', '/api/admin/me')).status, 200);
  const r = await fetch(base + '/api/admin/me', { headers: { cookie: lama } });
  assert.equal(r.status, 401, 'cookie sebelum ganti password tidak berlaku lagi');
  await call('POST', '/api/admin/logout');
  assert.equal((await call('GET', '/api/admin/me')).status, 401);
});

};
