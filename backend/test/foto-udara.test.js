'use strict';
/* Uji konverter foto udara GeoTIFF (frontend/js/foto-udara.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

globalThis.Worker = globalThis.Worker || class {}; // bundel browser geotiff.js menyebut Worker saat dimuat
const GeoTIFF = require(path.join(__dirname, '../../frontend/vendor/geotiff/geotiff.min.js'));
const FU = require(path.join(__dirname, '../../frontend/js/foto-udara.js'));
const { writeGeoTiff } = require('./tiff-writer');

// Titik acuan di Graha Raya dalam UTM 48S (WGS 84), dari pyproj: lat -6.2395, lng 106.6765
const [E0, N0] = FU.utmForward(-6.2395, 106.6765, 48, true);

function pixelAt(res, lat, lng) {
  const [[s, w], [n, e]] = res.bounds;
  const merc = (la) => Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360));
  const x = Math.floor(((lng - w) / (e - w)) * res.width);
  const y = Math.floor(((merc(n) - merc(lat)) / (merc(n) - merc(s))) * res.height);
  const i = (y * res.width + x) * 4;
  return Array.from(res.rgba.slice(i, i + 4));
}

test('UTM maju lalu balik kembali ke titik semula (selisih < 1 cm)', () => {
  for (const [lat, lng] of [[-6.2395, 106.6765], [-7.9, 102.3], [-0.2, 107.9], [5.5, 95.3]]) {
    const zone = Math.floor((lng + 180) / 6) + 1;
    const south = lat < 0;
    const [x, y] = FU.utmForward(lat, lng, zone, south);
    const [la, lo] = FU.utmInverse(x, y, zone, south);
    assert.ok(Math.abs(la - lat) * 111320 < 0.01 && Math.abs(lo - lng) * 111320 < 0.01, `${lat},${lng}`);
  }
  // titik di meridian tengah zona 48 dan di ekuator: easting 500000, northing 10000000 (belahan selatan)
  const [x, y] = FU.utmForward(0, 105, 48, true);
  assert.ok(Math.abs(x - 500000) < 1e-6 && Math.abs(y - 10000000) < 1e-6);
});

test('ortomosaik RGBA di UTM 48S: batas, warna, dan alpha terbaca benar', async () => {
  const W = 200, H = 160, RES = 0.5; // 100 m x 80 m
  const r = new Uint8Array(W * H), g = new Uint8Array(W * H), b = new Uint8Array(W * H), a = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (x < W / 2) r[i] = 220; else b[i] = 210; // kiri merah, kanan biru
    a[i] = y < 10 ? 0 : 255;                    // 10 baris teratas transparan
  }
  const buf = writeGeoTiff({ width: W, height: H, bands: [r, g, b, a], geo: { res: [RES, RES], origin: [E0, N0], epsg: 32748 } });
  const res = await FU.read(buf, { GeoTIFF });

  assert.equal(res.jenis, 'ortho');
  assert.match(res.info.crs, /UTM zone 48S/);
  assert.equal(res.info.resolusi_m, 0.5);
  const [[s, w], [n, e]] = res.bounds;
  // batas = amplop keempat pojok. Grid UTM miring sekitar 0,18 derajat di sini (konvergensi meridian),
  // jadi pojok kanan atas sedikit lebih ke utara dari titik acuan di kiri atas.
  const pojok = [[E0, N0], [E0 + W * RES, N0], [E0, N0 - H * RES], [E0 + W * RES, N0 - H * RES]].map(([x, y]) => FU.utmInverse(x, y, 48, true));
  const near = (a, b) => Math.abs(a - b) < 1e-6; // sekitar 10 cm
  assert.ok(near(n, Math.max(...pojok.map((p) => p[0]))), `utara ${n}`);
  assert.ok(near(s, Math.min(...pojok.map((p) => p[0]))), `selatan ${s}`);
  assert.ok(near(w, Math.min(...pojok.map((p) => p[1]))), `barat ${w}`);
  assert.ok(near(e, Math.max(...pojok.map((p) => p[1]))), `timur ${e}`);
  assert.ok(Math.abs(pojok[0][0] - -6.2395) < 1e-7 && Math.abs(pojok[0][1] - 106.6765) < 1e-7, 'pojok kiri atas = titik acuan');
  // ukuran kira-kira 100 m x 80 m
  assert.ok(Math.abs((e - w) * 111320 * Math.cos(6.24 * Math.PI / 180) - 100) < 1.5);
  assert.ok(Math.abs((n - s) * 110600 - 80) < 1.5);
  // isi: kiri merah, kanan biru, baris atas transparan
  const [cS, cN] = [s + (n - s) * 0.4, s + (n - s) * 0.4];
  assert.deepEqual(pixelAt(res, cS, w + (e - w) * 0.25), [220, 0, 0, 255]);
  assert.deepEqual(pixelAt(res, cN, w + (e - w) * 0.75), [0, 0, 210, 255]);
  assert.equal(pixelAt(res, n - (n - s) * 0.02, w + (e - w) * 0.5)[3], 0);
});

test('ortomosaik YCbCr (ekspor TIFF berkompresi JPEG) dan berpalet tetap berwarna, bukan hitam putih', async () => {
  const W = 80, H = 60, geo = { res: [0.5, 0.5], origin: [E0, N0], epsg: 32748 };
  // merah murni (200,30,30) dan biru (30,30,200) dalam YCbCr JFIF
  const ycc = ([R, G, B]) => [0.299 * R + 0.587 * G + 0.114 * B, 128 - 0.168736 * R - 0.331264 * G + 0.5 * B, 128 + 0.5 * R - 0.418688 * G - 0.081312 * B].map(Math.round);
  const [kiri, kanan] = [ycc([200, 30, 30]), ycc([30, 30, 200])];
  const band = (k) => Uint8Array.from({ length: W * H }, (_, i) => ((i % W) < W / 2 ? kiri : kanan)[k]);
  const res = await FU.read(writeGeoTiff({ width: W, height: H, bands: [band(0), band(1), band(2)], photometric: 6, geo }), { GeoTIFF });
  const [[s, w], [n, e]] = res.bounds, la = (s + n) / 2;
  const dekat = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 2);
  assert.ok(dekat(pixelAt(res, la, w + (e - w) * 0.25), [200, 30, 30, 255]), String(pixelAt(res, la, w + (e - w) * 0.25)));
  assert.ok(dekat(pixelAt(res, la, w + (e - w) * 0.75), [30, 30, 200, 255]), String(pixelAt(res, la, w + (e - w) * 0.75)));

  const cm = new Array(3 * 256).fill(0);
  cm[1] = 200 * 257; cm[256 + 1] = 30 * 257; cm[512 + 1] = 30 * 257; // indeks 1 = merah
  cm[2] = 30 * 257; cm[256 + 2] = 120 * 257; cm[512 + 2] = 40 * 257; // indeks 2 = hijau
  const idx = Uint8Array.from({ length: W * H }, (_, i) => ((i % W) < W / 2 ? 1 : 2));
  const pal = await FU.read(writeGeoTiff({ width: W, height: H, bands: [idx], photometric: 3, colorMap: cm, geo }), { GeoTIFF, jenis: 'ortho' });
  assert.deepEqual(pixelAt(pal, la, w + (e - w) * 0.25), [200, 30, 30, 255]);
  assert.deepEqual(pixelAt(pal, la, w + (e - w) * 0.75), [30, 120, 40, 255]);
});

test('TIFF JPEG: ruang warna dibaca dari aliran JPEG, bukan hanya dari tag TIFF', async () => {
  // Aliran 4:2:0 YCbCr (dibuat Pillow, penanda JFIF dibuang seperti di dalam TIFF) tetapi tag TIFF menulis RGB.
  // GDAL dan QGIS tetap menampilkannya berwarna, jadi WebGIS juga harus begitu.
  const YCC = Buffer.from('/9j/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAAIABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8h6/P+iiv7g/Yxf8AOSP/AHh7/wCCkf6OftZ/+bA/95U/+Bwf/9k=', 'base64'); // 16 x 8, kiri merah (200,30,30), kanan biru (30,30,200)
  // Aliran RGB sungguhan (ID komponen R, G, B) dari TIFF JPEG Pillow: tidak boleh diubah lagi
  const RGB = Buffer.from('/9j/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/xAAfAAABBQEBAQEBAQAAAAAAAAAAAQIDBAUGBwgJCgv/xAC1EAACAQMDAgQDBQUEBAAAAX0BAgMABBEFEiExQQYTUWEHInEUMoGRoQgjQrHBFVLR8CQzYnKCCQoWFxgZGiUmJygpKjQ1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4eLj5OXm5+jp6vHy8/T19vf4+fr/wAARCABAAEADUhEARxEAQhEA/9oADANSAEcAQgAAPwD0ivHa8dooooooooor5Vor6qooooooooor6qor5Vooooooooor5Vor6qooooooooor6qor5Vooooooooor5Vor6qooooooooor6qor5Vooooooooor5Vor6qooooooooor6qor5Vooooooooor5Vor6qooooooooor6qor5Vooooooooor5Vor6qooooooooor6qor5Vooooooooor5Vor6qooooooooor6qor5Vooooooooor5Vor6qooooooooor/9k=', 'base64'); // 64 x 64, warna sama
  const dekat = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 6);
  for (const [jpeg, W, H, photometric] of [[YCC, 16, 8, 2], [YCC, 16, 8, 6], [RGB, 64, 64, 2]]) {
    const res = await FU.read(writeGeoTiff({ width: W, height: H, bands: [], jpeg, photometric, geo: { res: [0.5, 0.5], origin: [E0, N0], epsg: 32748 } }), { GeoTIFF });
    const [[s, w], [n, e]] = res.bounds, la = (s + n) / 2;
    const ki = pixelAt(res, la, w + (e - w) * 0.2), ka = pixelAt(res, la, w + (e - w) * 0.8);
    assert.ok(dekat(ki, [200, 30, 30, 255]) && dekat(ka, [30, 30, 200, 255]), `${W}x${H} tag ${photometric}: ${ki} / ${ka}`);
  }
});

test('DEM float32 EPSG:4326 dengan nodata -32767: legenda dan transparansi', async () => {
  const W = 120, H = 90;
  const v = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) v[y * W + x] = x < 10 ? -32767 : 20 + (x / W) * 30; // 20..50 m
  const buf = writeGeoTiff({ width: W, height: H, bands: [v], float: true, nodata: -32767, geo: { res: [0.00001, 0.00001], origin: [106.6765, -6.2395], epsg: 4326, epsgType: 'geographic' } });
  const res = await FU.read(buf, { GeoTIFF });

  assert.equal(res.jenis, 'dem');
  assert.equal(res.legenda.satuan, 'm');
  assert.ok(res.legenda.min > 20 && res.legenda.min < 25, `min ${res.legenda.min}`);
  assert.ok(res.legenda.max > 45 && res.legenda.max <= 50, `max ${res.legenda.max}`);
  assert.deepEqual(res.legenda.warna, FU.RAMP_DEM);
  const [[s, w], [n, e]] = res.bounds;
  assert.ok(Math.abs(w - 106.6765) < 1e-7 && Math.abs(e - (106.6765 + W * 0.00001)) < 1e-7);
  assert.ok(Math.abs(n - -6.2395) < 1e-7 && Math.abs(s - (-6.2395 - H * 0.00001)) < 1e-7);
  assert.equal(pixelAt(res, (s + n) / 2, w + (e - w) * 0.03)[3], 0, 'kolom nodata harus transparan');
  const lo = pixelAt(res, (s + n) / 2, w + (e - w) * 0.2), hi = pixelAt(res, (s + n) / 2, w + (e - w) * 0.97);
  assert.equal(lo[3], 255);
  assert.ok(lo[2] > lo[0], 'elevasi rendah berwarna biru');
  assert.ok(hi[0] > hi[2], 'elevasi tinggi berwarna merah');
});

test('DEM tanpa GeoKey (misalnya DEMNAS yang diolah ulang): sistem koordinat ditebak dari angka', async () => {
  const W = 50, H = 40;
  const v = new Float32Array(W * H).map((_, i) => 20 + (i % W));
  const derajat = writeGeoTiff({ width: W, height: H, bands: [v], float: true, geo: { res: [0.0001, 0.0001], origin: [106.67, -6.25], tanpaKunci: true } });
  const a = await FU.read(derajat, { GeoTIFF });
  assert.equal(a.info.epsg, 4326);
  assert.ok(Math.abs(a.bounds[0][1] - 106.67) < 1e-9 && Math.abs(a.bounds[1][0] - -6.25) < 1e-9);
  assert.match(a.info.crs, /ditebak/);

  const utm = writeGeoTiff({ width: W, height: H, bands: [v], float: true, geo: { res: [10, 10], origin: [E0, N0], tanpaKunci: true } });
  const b = await FU.read(utm, { GeoTIFF });
  assert.equal(b.info.epsg, 32748);
  assert.ok(Math.abs(b.bounds[1][0] - -6.25) < 0.05 && Math.abs(b.bounds[0][1] - 106.67) < 0.05);

  const aneh = writeGeoTiff({ width: W, height: H, bands: [v], float: true, geo: { res: [1, 1], origin: [2500000, 4000000], tanpaKunci: true } });
  await assert.rejects(FU.read(aneh, { GeoTIFF }), /tidak dicantumkan/);
});

test('gambar besar diperkecil sesuai maxSize', async () => {
  const W = 600, H = 300;
  const k = new Uint8Array(W * H).fill(128);
  const buf = writeGeoTiff({ width: W, height: H, bands: [k, k, k], geo: { res: [0.2, 0.2], origin: [E0, N0], epsg: 32748 } });
  const res = await FU.read(buf, { GeoTIFF, maxSize: 256 });
  assert.ok(Math.max(res.width, res.height) <= 256);
  assert.deepEqual(res.info.dibaca, [256, 128]);
  assert.deepEqual(res.info.asli, [600, 300]);
});

test('pesan jelas untuk file yang tidak bisa dipakai', async () => {
  const px = new Uint8Array(16).fill(1);
  const noGeo = writeGeoTiff({ width: 4, height: 4, bands: [px, px, px] });
  await assert.rejects(FU.read(noGeo, { GeoTIFF }), (e) => e instanceof FU.FotoUdaraError && /georeferensi/.test(e.message) && /QGIS/.test(e.message));

  const lambert = writeGeoTiff({ width: 4, height: 4, bands: [px, px, px], geo: { res: [1, 1], origin: [650000, 6860000], epsg: 2154 } });
  await assert.rejects(FU.read(lambert, { GeoTIFF }), (e) => /EPSG:2154 belum didukung/.test(e.message) && /EPSG:32748/.test(e.message));

  await assert.rejects(FU.read(new ArrayBuffer(10), { GeoTIFF }), /tidak terbaca sebagai TIFF/);
  assert.ok(FU.isTiff({ name: 'Ortho_Vazza.TIF' }) && FU.isTiff({ name: 'dem.tiff' }) && !FU.isTiff({ name: 'foto.png' }));
});
