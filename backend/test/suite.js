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
  const v = await call('GET', '/api/vazza');
  assert.equal(v.status, 200);
  assert.equal(v.body.konten.judul, 'WebGIS Vazza Living');
  assert.ok(v.body.konten.unit.length > 0);
  assert.ok(v.body.fasilitas.length > 0);
  assert.equal(v.body.pembuat.nama, 'Zahra');
  const id = await call('GET', '/api/identity');
  assert.equal(id.body.universitas, 'Universitas Pendidikan Indonesia');
  // endpoint web lama sudah tidak ada
  for (const u of ['/api/listings', '/api/grid', '/api/konten']) assert.equal((await call('GET', u)).status, 404, u);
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
  assert.equal((await call('GET', '/api/vazza')).body.pembuat.nama, 'Zahra Uji');
});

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
  assert.equal(e.body.kamera, null);

  // titik putar kamera di objek utama: tersimpan tanpa kolom baru, tidak bocor ke data akuisisi
  const kam = { target: '1.5m 3m -2m', orbit: '30deg 65deg 18.5m', fov: '30deg' };
  const c = await call('PUT', '/api/admin/models/M-UJI', { nama: 'Rumah Uji 2', lat: -6.27, lng: 106.72, file: r.body.file, kamera: kam, akuisisi: { wahana: 'DJI' } });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.deepEqual(c.body.kamera, kam);
  assert.equal(c.body.akuisisi.kamera, undefined);
  assert.equal(c.body.akuisisi.wahana, 'DJI');
  const pubM = (await call('GET', '/api/models')).body.data.find((m) => m.id === 'M-UJI');
  assert.deepEqual(pubM.kamera, kam);
  assert.equal((await call('PUT', '/api/admin/models/M-UJI', { nama: 'X', lat: -6.27, lng: 106.72, file: r.body.file, kamera: { target: 'atap' } })).status, 400);
  // pusat sumbu (koordinat model), rotasi model, dan kecepatan putar otomatis
  const kam2 = { pusat: '1m 2m 3m', target: '3m 2m -1m', orbit: '-40deg 60deg 22m', orientasi: '0deg 0deg 90deg', putar: '-20deg' };
  const c2 = await call('PUT', '/api/admin/models/M-UJI', { nama: 'Rumah Uji 2', lat: -6.27, lng: 106.72, file: r.body.file, kamera: kam2 });
  assert.equal(c2.status, 200, JSON.stringify(c2.body));
  assert.deepEqual(c2.body.kamera, kam2);
  // rotasi nol dan kecepatan bawaan tidak disimpan
  const c3 = await call('PUT', '/api/admin/models/M-UJI', { nama: 'Rumah Uji 2', lat: -6.27, lng: 106.72, file: r.body.file, kamera: { orientasi: '0deg 0deg 0deg', putar: '14deg' } });
  assert.equal(c3.body.kamera, null);
  for (const salah of [{ orientasi: 'miring' }, { putar: '999deg' }, { pusat: '1 2' }]) {
    assert.equal((await call('PUT', '/api/admin/models/M-UJI', { nama: 'X', lat: -6.27, lng: 106.72, file: r.body.file, kamera: salah })).status, 400, JSON.stringify(salah));
  }

  assert.equal((await call('DELETE', '/api/admin/models/M-UJI')).status, 200);
  assert.equal((await fetch(fileUrl(r.body.file))).status, 404, 'file ikut terhapus');
});

test('konten lama: label tidak pasti dan tipe unit dari listing publik diganti otomatis', async () => {
  const db = require('../src/store').getStore;
  const k = (await call('GET', '/api/vazza')).body.konten;
  const lama = { ...k, unit_label: 'perlu verifikasi JRP', unit: [...k.unit, { nama: 'Ruby', lt: 72, lb: 83, kt: 3, km: 2, carport: null, lantai: null, dimensi: null, denah: null, ruang: [] }] };
  await db().setSetting('vazza_konten', lama);
  const pub = (await call('GET', '/api/vazza')).body.konten;
  assert.equal(pub.unit_label, 'brosur resmi');
  assert.deepEqual(pub.unit.map((u) => u.nama), ['Pearl']);
  await db().setSetting('vazza_konten', k);
});

test('konten WebGIS: teks, tipe unit, tempat brosur, dan gambar unggahan', async () => {
  const awal = await call('GET', '/api/admin/vazza/konten');
  assert.equal(awal.status, 200);
  const k = awal.body.konten;
  assert.ok(awal.body.kategori.includes('ibadah'));

  // validasi
  const salah = async (ubah, pesan) => {
    const r = await call('PUT', '/api/admin/vazza/konten', ubah(structuredClone(k)));
    assert.equal(r.status, 400, pesan);
    return r.body.error;
  };
  await salah((x) => { x.unit[0].nama = ''; return x; }, 'nama tipe kosong');
  await salah((x) => { x.unit[0].lt = 'banyak'; return x; }, 'luas bukan angka');
  await salah((x) => { x.brosur.tempat[0].kategori = 'kuliner'; return x; }, 'kategori tidak dikenal');
  await salah((x) => { x.logo = 'https://contoh.com/logo.png'; return x; }, 'gambar dari luar');
  await salah((x) => { x.proyek.foto = 'assets/../../server.js'; return x; }, 'path keluar folder');
  assert.equal((await call('POST', '/api/admin/uploads', { kind: 'gambar', name: 'a.svg', size: 10 })).status, 400, 'SVG tidak boleh untuk gambar konten');

  // simpan dengan denah hasil unggahan + tipe baru
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const t = await upload('gambar', 'denah.png', png);
  assert.match(t.body.path, /^konten\/[a-z0-9]+-[0-9a-f]{8}\.png$/);
  const baru = structuredClone(k);
  baru.judul = 'WebGIS Uji';
  baru.unit[0].denah = t.body.url;
  baru.unit.push({ nama: 'Opal', lt: '70', lb: '84,5', kt: 3, km: 2, ruang: 'Lantai 1: ruang tamu\n\nLantai 2: 3 kamar' });
  baru.brosur.tempat = [{ nama: 'Pasar Uji', kategori: 'belanja', foto: null }];
  const r = await call('PUT', '/api/admin/vazza/konten', baru);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const opal = r.body.unit.at(-1);
  assert.equal(opal.lb, 84.5);
  assert.deepEqual(opal.ruang, ['Lantai 1: ruang tamu', 'Lantai 2: 3 kamar']);

  const pub = (await call('GET', '/api/vazza')).body;
  assert.equal(pub.konten.judul, 'WebGIS Uji');
  assert.equal(pub.konten.unit[0].denah, t.body.url);
  assert.equal(pub.konten.brosur.tempat.length, 1);
  assert.equal((await fetch(fileUrl(t.body.url))).status, 200);

  // ganti denah ke file bawaan: unggahan lama ikut dihapus
  baru.unit[0].denah = 'assets/pearl-denah.png';
  assert.equal((await call('PUT', '/api/admin/vazza/konten', baru)).status, 200);
  assert.equal((await fetch(fileUrl(t.body.url))).status, 404, 'gambar yang tidak dipakai lagi dihapus');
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
  assert.ok(pub.body.fasilitas.length > 100, 'fasilitas awal terisi dari frontend/js/fasilitas-osm.js');
  assert.equal(pub.body.pengaturan.pusat.lat, -6.257708);
  assert.equal(pub.body.pengaturan.wilayah.kelurahan, 'Pondok Kacang Barat');
  const f0 = pub.body.fasilitas[0];
  assert.deepEqual(Object.keys(f0).sort(), ['cat', 'id', 'lat', 'lng', 'nama', 'sumber', 'terverifikasi', 'type']);

  assert.equal((await call('GET', '/api/admin/vazza', undefined)).status, 200);
  // wilayah bisa diubah, data demografi tidak disimpan lagi
  const set = await call('PUT', '/api/admin/vazza', { wilayah: { kota: 'Tangerang Selatan', kecamatan: 'Pondok Aren', kelurahan: 'Pondok Kacang Barat', sumber: 'BPS' }, demografi: { penduduk: '48.120' } });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.equal(set.body.wilayah.sumber, 'BPS');
  assert.equal(set.body.demografi, undefined);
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
  assert.equal(pub2.body.pengaturan.demografi, undefined);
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

test('inaRISK: data bawaan tampil, simpan cuplikan dari admin, data rusak ditolak', async () => {
  const ir = require('../../frontend/js/inarisk-ambil.js');
  const awal = (await call('GET', '/api/vazza')).body.inarisk;
  assert.ok(awal && awal.grid && awal.cadangan, 'cuplikan bawaan dari frontend/js/inarisk.js');
  assert.ok(typeof awal.grid.lapisan.banjir === 'string', 'bentuk lama (grid.kelas) diubah ke grid.lapisan');
  const pusat = (await call('GET', '/api/admin/vazza')).body.pengaturan.pusat;

  // ambil dari server BNPB tiruan: banjir 0,2 / 0,5 / 0,9 / NoData bergantian, bahaya lain 0,333333343, satu jenis gagal
  let panggil = 0;
  const palsu = async (url, opt) => {
    panggil++;
    if (/GEMPABUMI/.test(url)) return new Response('error code: 522', { status: 522 });
    const pts = JSON.parse(new URLSearchParams(String(opt.body)).get('geometry')).points;
    assert.ok(pts.length <= 1000, 'paling banyak 1000 titik per permintaan');
    const banjir = /INDEKS_BAHAYA_BANJIR\/ImageServer/.test(url) && pts.length > 1;
    const val = (i) => (banjir ? ['0.2', '0.5', '0.9', ''][i % 4] : '0.333333343');
    return new Response(JSON.stringify({ samples: pts.map((p, i) => ({ locationId: i, value: val(i) })) }));
  };
  const data = await ir.ambil({ center: [pusat.lat, pusat.lng], radius: 5000, step: 100, fetchImpl: palsu, tries: 1 });
  assert.ok(panggil >= 8 + 6);
  assert.equal(data.titik.find((t) => t.id === 'gempabumi').kelas, null, 'jenis yang gagal ditandai');
  assert.equal(data.titik[0].kelas, 1, '0,333 masuk kelas rendah');

  const r = await call('PUT', '/api/admin/vazza/inarisk', data);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const pub = (await call('GET', '/api/vazza')).body.inarisk;
  assert.ok(!pub.cadangan);
  assert.equal(pub.grid.lapisan.banjir, data.grid.lapisan.banjir);
  assert.equal(pub.grid.lapisan.gempabumi, undefined, 'grid yang gagal tidak ikut');
  assert.ok(pub.grid.lapisan.kekeringan, 'jenis bahaya lain ikut jadi lapisan');
  const hit = {};
  for (const ch of pub.grid.lapisan.banjir) if (ch !== ' ') hit[ch] = (hit[ch] || 0) + 1;
  assert.ok(hit['0'] && hit['1'] && hit['2'] && hit['3'], JSON.stringify(hit));

  // data rusak ditolak, data tersimpan tidak berubah
  const rusak = (ubah) => { const d = structuredClone(data); ubah(d); return call('PUT', '/api/admin/vazza/inarisk', d); };
  assert.equal((await rusak((d) => { d.grid.lapisan.banjir = d.grid.lapisan.banjir.slice(1); })).status, 400);
  assert.equal((await rusak((d) => { d.grid.lapisan.banjir = 'x' + d.grid.lapisan.banjir.slice(1); })).status, 400);
  assert.equal((await rusak((d) => { d.titik[2].nilai = 7; })).status, 400);
  assert.equal((await rusak((d) => { d.pusat = [-6.3, 106.7]; })).status, 400, 'titik pusat lain');
  assert.equal((await rusak((d) => { d.radius_m = 9000; })).status, 400);
  assert.equal((await call('GET', '/api/vazza')).body.inarisk.grid.lapisan.banjir, data.grid.lapisan.banjir);

  // server BNPB mati: pesan jelas
  await assert.rejects(ir.ambil({ center: [pusat.lat, pusat.lng], radius: 1000, fetchImpl: async () => new Response('x', { status: 522 }), tries: 1 }), /inaRISK BNPB sedang tidak bisa dihubungi/);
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
