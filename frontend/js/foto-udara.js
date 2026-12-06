/**
 * Konverter foto udara GeoTIFF (ortomosaik / DEM hasil Metashape, DEMNAS BIG, dan sejenisnya) untuk peta Leaflet.
 *
 * Alur: baca GeoTIFF di browser -> kenali sistem koordinat -> perkecil bila terlalu besar
 * -> proyeksikan ulang ke Web Mercator (proyeksi peta Leaflet) -> gambar RGBA + batas lat/lng.
 * Hasilnya bisa langsung dipakai L.imageOverlay atau diunggah sebagai WebP/PNG.
 *
 * Sistem koordinat yang didukung: WGS 84 (EPSG:4326), Web Mercator (EPSG:3857),
 * WGS 84 / UTM utara dan selatan (EPSG:326xx dan 327xx, misalnya 32748 untuk Tangerang).
 *
 * Bisa dipakai di browser (window.FotoUdara, butuh window.GeoTIFF) dan di Node (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FotoUdara = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ======================= proyeksi =======================
  const A = 6378137;               // sumbu panjang WGS 84 (m)
  const F = 1 / 298.257223563;     // penggepengan WGS 84
  const E2 = F * (2 - F);
  const EP2 = E2 / (1 - E2);
  const K0 = 0.9996;
  const D2R = Math.PI / 180;
  const R2D = 180 / Math.PI;

  /** lat/lng (derajat) -> UTM (m), rumus deret Snyder (USGS PP 1395, hlm. 61) */
  function utmForward(lat, lng, zone, south) {
    const phi = lat * D2R;
    const lam0 = ((zone - 1) * 6 - 180 + 3) * D2R;
    const sin = Math.sin(phi), cos = Math.cos(phi), tan = Math.tan(phi);
    const N = A / Math.sqrt(1 - E2 * sin * sin);
    const T = tan * tan;
    const C = EP2 * cos * cos;
    const Aa = cos * (lng * D2R - lam0);
    const e4 = E2 * E2, e6 = e4 * E2;
    const M = A * ((1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi
      - (3 * E2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * phi)
      + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * phi)
      - (35 * e6 / 3072) * Math.sin(6 * phi));
    const x = K0 * N * (Aa + (1 - T + C) * Aa ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5 / 120) + 500000;
    let y = K0 * (M + N * tan * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24
      + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6 / 720));
    if (south) y += 10000000;
    return [x, y];
  }

  /** UTM (m) -> [lat, lng] (derajat), kebalikan rumus di atas */
  function utmInverse(x, y, zone, south) {
    const lam0 = ((zone - 1) * 6 - 180 + 3) * D2R;
    const e4 = E2 * E2, e6 = e4 * E2;
    const M = (south ? y - 10000000 : y) / K0;
    const mu = M / (A * (1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256));
    const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
    const phi1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
      + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
      + (151 * e1 ** 3 / 96) * Math.sin(6 * mu)
      + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
    const sin = Math.sin(phi1), cos = Math.cos(phi1), tan = Math.tan(phi1);
    const N1 = A / Math.sqrt(1 - E2 * sin * sin);
    const T1 = tan * tan;
    const C1 = EP2 * cos * cos;
    const R1 = A * (1 - E2) / (1 - E2 * sin * sin) ** 1.5;
    const D = (x - 500000) / (N1 * K0);
    const phi = phi1 - (N1 * tan / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * D ** 4 / 24
      + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * D ** 6 / 720);
    const lam = lam0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6
      + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * D ** 5 / 120) / cos;
    return [phi * R2D, lam * R2D];
  }

  const mercX = (lng) => A * lng * D2R;
  const mercY = (lat) => A * Math.log(Math.tan(Math.PI / 4 + (lat * D2R) / 2));
  const mercLng = (x) => (x / A) * R2D;
  const mercLat = (y) => (2 * Math.atan(Math.exp(y / A)) - Math.PI / 2) * R2D;

  class FotoUdaraError extends Error {}

  const SARAN_CRS = 'Ekspor ulang dari Metashape atau QGIS dengan sistem koordinat WGS 84 (EPSG:4326) atau WGS 84 / UTM zone 48S (EPSG:32748).';
  const SARAN_POSISI = 'Data DEMNAS dari BIG sudah membawa posisi bila diunduh langsung dari portalnya. Bila file sudah dipotong atau diolah di aplikasi lain, simpan ulang di QGIS lewat menu Raster > Konversi > Terjemahkan (Translate), isi "Tetapkan SRS keluaran" dengan EPSG:4326, lalu unggah file hasilnya.';
  const geografis = (epsg, nama) => ({ epsg, nama, toLatLng: (x, y) => [y, x], fromLatLng: (lat, lng) => [lng, lat] });

  /**
   * File tanpa GeoKey tapi punya tie point / transformasi: sistem koordinat ditebak dari angka koordinatnya.
   * Angka dalam rentang derajat dianggap WGS 84 geografis (DEMNAS dan sebagian besar DEM global memakai ini).
   * Angka meter yang jatuh di Jawa bagian barat bila dibaca sebagai UTM 48S dianggap EPSG:32748.
   */
  function tebakCrs(bbox) {
    const [minx, miny, maxx, maxy] = bbox;
    if (minx >= -180 && maxx <= 180 && miny >= -90 && maxy <= 90 && maxx > minx && maxy > miny) {
      return geografis(4326, 'WGS 84 geografis (EPSG:4326, ditebak dari koordinat karena file tidak mencantumkan sistem koordinat)');
    }
    if (minx > 100000 && maxx < 900000 && miny > 8.9e6 && maxy < 1e7) {
      const [lat, lng] = utmInverse((minx + maxx) / 2, (miny + maxy) / 2, 48, true);
      if (lat > -9 && lat < -5 && lng > 104 && lng < 109.5) {
        return { epsg: 32748, nama: 'WGS 84 / UTM zone 48S (EPSG:32748, ditebak dari koordinat karena file tidak mencantumkan sistem koordinat)', toLatLng: (x, y) => utmInverse(x, y, 48, true), fromLatLng: (lat2, lng2) => utmForward(lat2, lng2, 48, true) };
      }
    }
    throw new FotoUdaraError('File ini punya titik posisi, tetapi sistem koordinatnya tidak dicantumkan dan angkanya tidak cocok dengan WGS 84 atau UTM 48S. ' + SARAN_CRS);
  }

  /** Kenali sistem koordinat dari GeoKey. Hasil: { epsg, nama, toLatLng(x,y), fromLatLng(lat,lng) } */
  function crsFromKeys(keys) {
    if (!keys) return null; // ditangani tebakCrs bila file punya tie point
    const proj = keys.ProjectedCSTypeGeoKey;
    const geog = keys.GeographicTypeGeoKey;
    const epsg = proj && proj !== 32767 ? proj : (!proj ? geog : null);
    if (!epsg || epsg === 32767) throw new FotoUdaraError('Sistem koordinat file ini buatan sendiri (user-defined) dan belum bisa dibaca. ' + SARAN_CRS);
    if (!proj && [4326, 4258, 4269, 4167].includes(geog)) {
      return geografis(geog, `WGS 84 geografis (EPSG:${geog})`);
    }
    if (proj === 3857 || proj === 900913 || proj === 3785) {
      return { epsg: proj, nama: 'Web Mercator (EPSG:3857)', toLatLng: (x, y) => [mercLat(y), mercLng(x)], fromLatLng: (lat, lng) => [mercX(lng), mercY(lat)] };
    }
    if ((proj >= 32601 && proj <= 32660) || (proj >= 32701 && proj <= 32760)) {
      const south = proj > 32700;
      const zone = proj - (south ? 32700 : 32600);
      return {
        epsg: proj, nama: `WGS 84 / UTM zone ${zone}${south ? 'S' : 'N'} (EPSG:${proj})`,
        toLatLng: (x, y) => utmInverse(x, y, zone, south),
        fromLatLng: (lat, lng) => utmForward(lat, lng, zone, south),
      };
    }
    throw new FotoUdaraError(`Sistem koordinat EPSG:${epsg} belum didukung. ${SARAN_CRS}`);
  }

  // ======================= warna =======================
  const RAMP_DEM = ['#2c7bb6', '#abd9e9', '#ffffbf', '#fdae61', '#d7191c']; // sama dengan bawaan backend
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  function rampColor(stops, t) {
    const c = stops.map(hex);
    const x = Math.min(1, Math.max(0, t)) * (c.length - 1);
    const i = Math.min(c.length - 2, Math.floor(x));
    const f = x - i;
    return [0, 1, 2].map((k) => Math.round(c[i][k] + (c[i + 1][k] - c[i][k]) * f));
  }
  /** persentil dari sampel nilai valid (cepat, tidak perlu mengurutkan semua piksel) */
  function percentiles(values, isValid, ps) {
    const step = Math.max(1, Math.floor(values.length / 200000));
    const s = [];
    for (let i = 0; i < values.length; i += step) if (isValid(values[i])) s.push(values[i]);
    if (!s.length) return null;
    s.sort((a, b) => a - b);
    return ps.map((p) => s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]);
  }
  const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

  // ======================= baca GeoTIFF =======================
  /**
   * @param source  File/Blob (browser) atau ArrayBuffer (Node / pengujian)
   * @param opts    { GeoTIFF, maxSize = 4096, jenis: 'ortho'|'dem'|undefined, onStatus(text) }
   * @returns { width, height, rgba (Uint8ClampedArray), bounds [[s,w],[n,e]], jenis, legenda, info }
   */
  /**
   * Ruang warna aliran JPEG di dalam TIFF, ditebak seperti libjpeg (yang dipakai GDAL dan QGIS):
   * penanda Adobe (transform 0 = RGB, 1 = YCbCr), lalu penanda JFIF (YCbCr), lalu ID komponen
   * 'R','G','B' (RGB), selain itu 3 komponen dianggap YCbCr. geotiff.js tidak mengubah warna sama
   * sekali, sehingga aliran YCbCr harus diubah sendiri walaupun tag TIFF-nya menulis RGB.
   */
  function ruangWarnaJpeg(potongan) {
    let adobe = null, jfif = false, ids = null;
    for (const u of potongan) {
      if (!u) continue;
      let i = 0;
      while (i + 4 <= u.length) {
        if (u[i] !== 0xff) { i++; continue; }
        const m = u[i + 1];
        if (m === 0xd8 || m === 0xff || (m >= 0xd0 && m <= 0xd7) || m === 0x01) { i += m === 0xff ? 1 : 2; continue; }
        if (m === 0xd9 || m === 0xda) break; // akhir gambar atau awal data scan
        const len = (u[i + 2] << 8) | u[i + 3];
        const d = i + 4;
        if (m === 0xe0 && u[d] === 0x4a && u[d + 1] === 0x46 && u[d + 2] === 0x49 && u[d + 3] === 0x46) jfif = true;
        if (m === 0xee && u[d] === 0x41 && u[d + 1] === 0x64 && u[d + 2] === 0x6f && u[d + 3] === 0x62 && u[d + 4] === 0x65) adobe = u[d + 11];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
          const nc = u[d + 5];
          ids = Array.from({ length: nc }, (_, k) => u[d + 6 + k * 3]);
        }
        i += 2 + len;
      }
    }
    if (!ids || ids.length !== 3) return null;
    if (adobe != null) return adobe === 1 ? 'ycc' : 'rgb';
    if (jfif) return 'ycc';
    if (ids[0] === 82 && ids[1] === 71 && ids[2] === 66) return 'rgb';
    return 'ycc';
  }
  async function bacaPotongan(source, off, len) {
    const n = Math.min(len, 65536);
    if (source instanceof ArrayBuffer) return new Uint8Array(source, off, Math.min(n, source.byteLength - off));
    if (source && typeof source.slice === 'function') return new Uint8Array(await source.slice(off, off + n).arrayBuffer());
    return null;
  }

  async function read(source, opts = {}) {
    const GT = opts.GeoTIFF || (typeof window !== 'undefined' && window.GeoTIFF);
    if (!GT) throw new FotoUdaraError('Pustaka geotiff.js belum dimuat.');
    const status = opts.onStatus || (() => {});
    const maxSize = opts.maxSize || 4096;

    status('Membaca struktur GeoTIFF...');
    let tiff;
    try {
      tiff = source instanceof ArrayBuffer ? await GT.fromArrayBuffer(source) : await GT.fromBlob(source);
    } catch (e) {
      throw new FotoUdaraError('File tidak terbaca sebagai TIFF. Pastikan formatnya .tif atau .tiff (GeoTIFF).');
    }
    const img = await tiff.getImage();
    const W = img.getWidth(), H = img.getHeight();
    const fd = img.getFileDirectory();
    if (fd.ModelTransformation && (fd.ModelTransformation[1] || fd.ModelTransformation[4])) {
      throw new FotoUdaraError('GeoTIFF ini berputar (rotated) dan belum didukung. Ekspor ulang tanpa rotasi (utara di atas).');
    }
    let bbox;
    try { bbox = img.getBoundingBox(); } catch { bbox = null; }
    const adaPosisi = bbox && (fd.ModelTiepoint || fd.ModelTransformation);
    const keys = img.getGeoKeys();
    if (!adaPosisi) {
      throw new FotoUdaraError(keys
        ? 'Sistem koordinat file ini ada, tetapi titik posisinya (tie point) tidak ditemukan. ' + SARAN_POSISI
        : 'File ini tidak punya informasi posisi (georeferensi), jadi tidak bisa diletakkan di peta. ' + SARAN_POSISI);
    }
    const crs = crsFromKeys(keys) || tebakCrs(bbox);
    const [minx, miny, maxx, maxy] = bbox;

    const nImages = await tiff.getImageCount();
    if (nImages < 2 && W * H > 60e6) {
      throw new FotoUdaraError(`Ukurannya ${W.toLocaleString('id-ID')} x ${H.toLocaleString('id-ID')} piksel tanpa overview, terlalu berat untuk dibaca browser. Potong dulu ke kawasan yang dibutuhkan (QGIS: Raster > Ekstraksi > Potong Raster dengan Luasan), atau di Metashape centang "Generate TIFF overviews" saat ekspor.`);
    }

    const spp = img.getSamplesPerPixel();
    const fmt = (fd.SampleFormat && fd.SampleFormat[0]) || 1; // 1 uint, 2 int, 3 float
    const bits = (fd.BitsPerSample && fd.BitsPerSample[0]) || 8;
    const nodata = img.getGDALNoData();
    const jenis = opts.jenis || (spp >= 3 && fmt === 1 ? 'ortho' : (fmt === 3 || bits > 8 ? 'dem' : 'ortho'));

    const k = Math.min(1, maxSize / Math.max(W, H));
    const rw = Math.max(1, Math.round(W * k)), rh = Math.max(1, Math.round(H * k));
    status(`Membaca piksel (${rw.toLocaleString('id-ID')} x ${rh.toLocaleString('id-ID')})...`);
    const bands = await tiff.readRasters({ width: rw, height: rh, resampleMethod: 'nearest', interleave: false });

    // ---------- warnai piksel sumber ----------
    const src = new Uint8ClampedArray(rw * rh * 4);
    let legenda = null, warna = null;
    const isNo = (v) => (nodata != null && v === nodata) || Number.isNaN(v) || v <= -1e30 || v >= 1e30;
    if (jenis === 'dem') {
      const v = bands[0];
      const alpha = spp >= 2 ? bands[spp - 1] : null;
      const ok = (x) => !isNo(x) && x > -1000 && x < 10000; // elevasi masuk akal (m); buang -32767 dkk
      const pc = percentiles(v, ok, [0.02, 0.98]);
      if (!pc) throw new FotoUdaraError('Semua piksel DEM kosong (nodata).');
      const [lo, hi] = pc[0] === pc[1] ? [pc[0] - 1, pc[1] + 1] : pc;
      for (let i = 0; i < v.length; i++) {
        if (!ok(v[i]) || (alpha && alpha[i] === 0)) continue;
        const [r, g, b] = rampColor(RAMP_DEM, (v[i] - lo) / (hi - lo));
        src[i * 4] = r; src[i * 4 + 1] = g; src[i * 4 + 2] = b; src[i * 4 + 3] = 255;
      }
      legenda = { min: round(lo), max: round(hi), satuan: 'm', warna: RAMP_DEM };
    } else {
      let [r, g, b] = spp >= 3 ? [bands[0], bands[1], bands[2]] : [bands[0], bands[0], bands[0]];
      const foto = fd.PhotometricInterpretation;
      let ycc = foto === 6;
      if (fd.Compression === 7 && spp >= 3 && bits === 8) {
        try {
          const off = (fd.TileOffsets || fd.StripOffsets || [])[0], len = (fd.TileByteCounts || fd.StripByteCounts || [])[0];
          const tabel = fd.JPEGTables ? Uint8Array.from(fd.JPEGTables) : null;
          const jw = off != null && len ? ruangWarnaJpeg([tabel, await bacaPotongan(source, off, len)]) : null;
          if (jw) ycc = jw === 'ycc';
        } catch { /* biarkan tebakan dari tag TIFF */ }
      }
      if (ycc && spp >= 3 && bits === 8) {
        // YCbCr: bawaan ekspor TIFF berkompresi JPEG (Metashape, GDAL), kadang dengan tag TIFF tetap RGB.
        // geotiff.js mengembalikan Y, Cb, Cr apa adanya, jadi harus diubah ke RGB (JFIF / ITU-R BT.601).
        // Tanpa ini foto tampak hampir hitam putih.
        const n = r.length, R = new Uint8ClampedArray(n), G = new Uint8ClampedArray(n), B = new Uint8ClampedArray(n);
        for (let i = 0; i < n; i++) {
          const y = r[i], cb = g[i] - 128, cr = b[i] - 128;
          R[i] = Math.round(y + 1.402 * cr);
          G[i] = Math.round(y - 0.344136 * cb - 0.714136 * cr);
          B[i] = Math.round(y + 1.772 * cb);
        }
        [r, g, b] = [R, G, B];
        warna = 'YCbCr diubah ke RGB';
      } else if (foto === 3 && spp === 1 && fd.ColorMap) {
        // gambar berpalet: indeks warna diterjemahkan lewat ColorMap (nilai 16 bit)
        const cm = fd.ColorMap, m = cm.length / 3, n = r.length;
        const R = new Uint8Array(n), G = new Uint8Array(n), B = new Uint8Array(n);
        for (let i = 0; i < n; i++) { const k = r[i]; R[i] = cm[k] >> 8; G[i] = cm[m + k] >> 8; B[i] = cm[2 * m + k] >> 8; }
        [r, g, b] = [R, G, B];
        warna = 'palet warna';
      } else if (foto === 5) {
        throw new FotoUdaraError('Warna file ini memakai CMYK. Ekspor ulang ortomosaik dalam RGB.');
      }
      const alpha = spp === 4 || spp === 2 ? bands[spp - 1] : null;
      let scale = (x) => x;
      if (bits > 8 || fmt === 3) {
        // 16 bit / float: regangkan 2-98 persen supaya tidak gelap
        const pc = percentiles(r, (x) => !isNo(x) && x > 0, [0.02, 0.98]) || [0, 255];
        const lo = pc[0], span = Math.max(1, pc[1] - pc[0]);
        scale = (x) => ((x - lo) / span) * 255;
      }
      const aMax = alpha && (bits > 8 ? 65535 : 255);
      for (let i = 0; i < r.length; i++) {
        if (alpha && alpha[i] === 0) continue;
        if (nodata != null && r[i] === nodata && g[i] === nodata && b[i] === nodata) continue;
        src[i * 4] = scale(r[i]); src[i * 4 + 1] = scale(g[i]); src[i * 4 + 2] = scale(b[i]);
        src[i * 4 + 3] = alpha ? Math.round((alpha[i] / aMax) * 255) : 255;
      }
    }

    // ---------- batas lat/lng: sampel di sepanjang tepi gambar ----------
    status('Menyesuaikan proyeksi ke peta...');
    let s = 90, n = -90, w = 180, e = -180;
    for (let t = 0; t <= 16; t++) {
      const fx = minx + (maxx - minx) * (t / 16), fy = miny + (maxy - miny) * (t / 16);
      [[fx, miny], [fx, maxy], [minx, fy], [maxx, fy]].forEach(([x, y]) => {
        const [la, lo] = crs.toLatLng(x, y);
        s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, lo); e = Math.max(e, lo);
      });
    }
    if (!(s >= -85 && n <= 85 && w >= -180 && e <= 180 && s < n && w < e)) {
      throw new FotoUdaraError('Koordinat hasil bacaan tidak masuk akal. Periksa kembali sistem koordinat saat ekspor. ' + SARAN_CRS);
    }

    // ---------- proyeksikan ulang ke grid Web Mercator ----------
    const X0 = mercX(w), X1 = mercX(e), Y0 = mercY(s), Y1 = mercY(n);
    let ow = rw, oh = Math.round(rw * (Y1 - Y0) / (X1 - X0));
    if (oh > maxSize) { ow = Math.round(ow * maxSize / oh); oh = maxSize; }
    ow = Math.max(1, ow); oh = Math.max(1, oh);
    const out = new Uint8ClampedArray(ow * oh * 4);
    const sx = rw / (maxx - minx), sy = rh / (maxy - miny);
    // posisi sumber dihitung tepat di titik grid tiap STEP piksel lalu diinterpolasi (galat jauh di bawah 1 piksel)
    const STEP = 8;
    const gw = Math.ceil(ow / STEP) + 1, gh = Math.ceil(oh / STEP) + 1;
    const gx = new Float64Array(gw * gh), gy = new Float64Array(gw * gh);
    for (let j = 0; j < gh; j++) {
      const lat = mercLat(Y1 - (Math.min(oh, j * STEP) / oh) * (Y1 - Y0));
      for (let i = 0; i < gw; i++) {
        const lng = mercLng(X0 + (Math.min(ow, i * STEP) / ow) * (X1 - X0));
        const [x, y] = crs.fromLatLng(lat, lng);
        gx[j * gw + i] = (x - minx) * sx;
        gy[j * gw + i] = (maxy - y) * sy;
      }
    }
    for (let oy = 0; oy < oh; oy++) {
      const j = Math.min(gh - 2, Math.floor(oy / STEP));
      const fy = (oy + 0.5 - j * STEP) / (Math.min(oh, (j + 1) * STEP) - j * STEP);
      for (let ox = 0; ox < ow; ox++) {
        const i = Math.min(gw - 2, Math.floor(ox / STEP));
        const fx = (ox + 0.5 - i * STEP) / (Math.min(ow, (i + 1) * STEP) - i * STEP);
        const a = j * gw + i, b = a + 1, c = a + gw, d = c + 1;
        const px = (gx[a] * (1 - fx) + gx[b] * fx) * (1 - fy) + (gx[c] * (1 - fx) + gx[d] * fx) * fy;
        const py = (gy[a] * (1 - fx) + gy[b] * fx) * (1 - fy) + (gy[c] * (1 - fx) + gy[d] * fx) * fy;
        const cx = Math.floor(px), cy = Math.floor(py);
        if (cx < 0 || cy < 0 || cx >= rw || cy >= rh) continue;
        const si = (cy * rw + cx) * 4, oi = (oy * ow + ox) * 4;
        out[oi] = src[si]; out[oi + 1] = src[si + 1]; out[oi + 2] = src[si + 2]; out[oi + 3] = src[si + 3];
      }
    }

    const resM = crs.epsg === 4326 ? null : round((maxx - minx) / W, 3);
    status('Selesai.');
    return {
      width: ow, height: oh, rgba: out,
      bounds: [[round(s, 7), round(w, 7)], [round(n, 7), round(e, 7)]],
      jenis, legenda,
      info: { crs: crs.nama, epsg: crs.epsg, asli: [W, H], dibaca: [rw, rh], resolusi_m: resM, band: spp, bit: bits, overview: nImages - 1, warna: warna || (jenis === 'dem' ? null : spp >= 3 ? 'RGB' : 'abu-abu (1 band)'), kompresi: fd.Compression },
    };
  }

  /** Ubah hasil read() jadi Blob gambar (browser). WebP bila didukung, kalau tidak PNG. */
  function toBlob(res, quality = 0.88) {
    const c = document.createElement('canvas');
    c.width = res.width; c.height = res.height;
    c.getContext('2d').putImageData(new ImageData(res.rgba, res.width, res.height), 0, 0);
    return new Promise((ok, no) => c.toBlob((b) => {
      if (!b) return no(new FotoUdaraError('Browser gagal membuat gambar.'));
      if (b.type === 'image/webp') return ok(b);
      c.toBlob((p) => (p ? ok(p) : no(new FotoUdaraError('Browser gagal membuat gambar.'))), 'image/png');
    }, 'image/webp', quality));
  }

  /** Data URL untuk pratinjau langsung di peta tanpa unggah. */
  async function toObjectURL(res) { return URL.createObjectURL(await toBlob(res)); }

  const isTiff = (file) => /\.(tif|tiff)$/i.test(file?.name || '') || /tiff/i.test(file?.type || '');

  return { read, toBlob, toObjectURL, isTiff, crsFromKeys, utmForward, utmInverse, FotoUdaraError, RAMP_DEM };
});
