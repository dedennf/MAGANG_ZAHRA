/**
 * Pengubah model OBJ (+ MTL + tekstur JPEG/PNG) hasil ekspor Agisoft Metashape menjadi satu file GLB.
 * Dipakai halaman admin (window.ObjKeGlb) dan pengujian Node (require).
 *
 * Kenapa diubah dulu: penampil 3D di web (model-viewer) hanya membaca glTF/GLB.
 * GLB juga lebih kecil dari OBJ karena angka disimpan biner, dan tekstur ikut di dalam satu file.
 *
 * Yang dilakukan:
 *   - baca titik (v, warna titik bila ada), koordinat tekstur (vt), normal (vn), dan sisi (f, poligon dipecah jadi segitiga)
 *   - kelompokkan per material (usemtl), tekstur diambil dari map_Kd di MTL
 *   - pindahkan model ke sekitar titik 0 (koordinat UTM jutaan meter tidak muat presisi float32)
 *   - Metashape memakai sumbu Z ke atas, glTF memakai Y ke atas, jadi sumbu diputar (bisa dimatikan)
 *   - material diberi KHR_materials_unlit: warna tekstur foto tampil apa adanya, tanpa bayangan ganda
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ObjKeGlb = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  class ObjError extends Error {}

  const dasar = (p) => String(p || '').replace(/\\/g, '/').split('/').pop().trim();
  const kecil = (s) => s.toLowerCase();

  function teks(x) {
    if (typeof x === 'string') return x;
    return new TextDecoder('utf-8').decode(x instanceof ArrayBuffer ? new Uint8Array(x) : x);
  }

  /** Jenis gambar dari beberapa byte awal. */
  function jenisGambar(b) {
    if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
    return null;
  }

  /** MTL: { nama: { warna:[r,g,b], alpha, tekstur:'nama file' } } */
  function bacaMtl(src) {
    const out = {};
    let cur = null;
    for (const raw of teks(src).split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line[0] === '#') continue;
      const sp = line.search(/\s/);
      const key = sp < 0 ? line : line.slice(0, sp);
      const rest = sp < 0 ? '' : line.slice(sp + 1).trim();
      if (key === 'newmtl') { cur = { warna: [1, 1, 1], alpha: 1, tekstur: null }; out[rest] = cur; continue; }
      if (!cur) continue;
      if (key === 'Kd') { const v = rest.split(/\s+/).map(Number); if (v.length >= 3 && v.every(Number.isFinite)) cur.warna = v.slice(0, 3); }
      else if (key === 'd') { const v = Number(rest); if (Number.isFinite(v)) cur.alpha = v; }
      else if (key === 'Tr') { const v = Number(rest); if (Number.isFinite(v)) cur.alpha = 1 - v; }
      else if (key === 'map_Kd') {
        // pilihan seperti "-s 1 1 1" dilewati, sisanya nama file (boleh mengandung spasi)
        const tok = rest.split(/\s+/);
        let i = 0;
        const argc = { '-blendu': 1, '-blendv': 1, '-bm': 1, '-boost': 1, '-cc': 1, '-clamp': 1, '-imfchan': 1, '-mm': 2, '-o': 3, '-s': 3, '-t': 3, '-texres': 1 };
        while (i < tok.length && argc[tok[i]] !== undefined) i += 1 + argc[tok[i]];
        cur.tekstur = dasar(tok.slice(i).join(' '));
      }
    }
    return out;
  }

  /**
   * @param opt.obj      isi file .obj (string / ArrayBuffer / Uint8Array)
   * @param opt.mtl      isi file .mtl (opsional)
   * @param opt.gambar   { 'nama.jpg': Uint8Array } tekstur yang ikut dipilih
   * @param opt.atasZ    true (bawaan): sumbu Z model dianggap ke atas, seperti ekspor Metashape
   * @returns { glb: Uint8Array, info }
   */
  function konversi(opt) {
    const { mtl = null, gambar = {}, atasZ = true } = opt;
    const src = teks(opt.obj);
    const V = [], C = [], T = [], N = [];
    const grup = new Map(); // nama material -> [indeks titik/tekstur/normal tiap sudut segitiga]
    let aktif = '';
    let adaWarna = false;
    const ambilGrup = (n) => { if (!grup.has(n)) grup.set(n, []); return grup.get(n); };

    let pos = 0;
    const len = src.length;
    while (pos < len) {
      let end = src.indexOf('\n', pos);
      if (end < 0) end = len;
      const line = src.slice(pos, end).trim();
      pos = end + 1;
      if (!line || line[0] === '#') continue;
      const c0 = line[0], c1 = line[1];
      if (c0 === 'v' && c1 === ' ') {
        const p = line.slice(2).trim().split(/\s+/);
        V.push(+p[0], +p[1], +p[2]);
        if (p.length >= 6) { C.push(+p[3], +p[4], +p[5]); adaWarna = true; } else C.push(1, 1, 1);
      } else if (c0 === 'v' && c1 === 't') {
        const p = line.slice(3).trim().split(/\s+/);
        T.push(+p[0], +(p[1] || 0));
      } else if (c0 === 'v' && c1 === 'n') {
        const p = line.slice(3).trim().split(/\s+/);
        N.push(+p[0], +p[1], +p[2]);
      } else if (c0 === 'f' && (c1 === ' ' || c1 === '\t')) {
        const p = line.slice(2).trim().split(/\s+/);
        const sudut = p.map((s) => {
          const [a, b, c] = s.split('/');
          const fix = (x, n) => { if (!x) return -1; const i = parseInt(x, 10); return i < 0 ? n + i : i - 1; };
          return [fix(a, V.length / 3), fix(b, T.length / 2), fix(c, N.length / 3)];
        });
        const g = ambilGrup(aktif);
        for (let k = 1; k + 1 < sudut.length; k++) g.push(sudut[0], sudut[k], sudut[k + 1]);
      } else if (line.startsWith('usemtl')) {
        aktif = line.slice(6).trim();
      }
    }
    if (!V.length) throw new ObjError('File OBJ tidak berisi titik (v). Pastikan yang dipilih file .obj hasil ekspor model.');
    let jumlahSegitiga = 0;
    for (const g of grup.values()) jumlahSegitiga += g.length / 3;
    if (!jumlahSegitiga) throw new ObjError('File OBJ tidak berisi sisi (f). Ekspor ulang model dari Metashape sebagai mesh, bukan titik awan.');

    // batas model (presisi double) untuk memindahkan ke titik 0
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) { const v = V[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    // pusat datar di tengah, sumbu atas dimulai dari dasar model
    const atas = atasZ ? 2 : 1;
    const pusat = [0, 1, 2].map((k) => (k === atas ? lo[k] : (lo[k] + hi[k]) / 2));
    const ubah = atasZ
      ? (x, y, z) => [x - pusat[0], z - pusat[2], -(y - pusat[1])]
      : (x, y, z) => [x - pusat[0], y - pusat[1], z - pusat[2]];
    const ubahN = atasZ ? (x, y, z) => [x, z, -y] : (x, y, z) => [x, y, z];

    const bahan = mtl ? bacaMtl(mtl) : {};
    const gbr = {};
    for (const [nama, b] of Object.entries(gambar)) gbr[kecil(dasar(nama))] = b instanceof Uint8Array ? b : new Uint8Array(b);

    // ---------- susun biner ----------
    const potongan = [];
    let panjang = 0;
    const bufferViews = [], accessors = [];
    function tambahView(bytes, target) {
      const pad = (4 - (panjang % 4)) % 4;
      if (pad) { potongan.push(new Uint8Array(pad)); panjang += pad; }
      const view = { buffer: 0, byteOffset: panjang, byteLength: bytes.byteLength };
      if (target) view.target = target;
      bufferViews.push(view);
      potongan.push(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      panjang += bytes.byteLength;
      return bufferViews.length - 1;
    }
    function tambahAccessor(arr, type, componentType, target, minmax) {
      const view = tambahView(arr, target);
      const n = { VEC2: 2, VEC3: 3, SCALAR: 1 }[type];
      const acc = { bufferView: view, componentType, count: arr.length / n, type };
      if (minmax) {
        const mn = Array(n).fill(Infinity), mx = Array(n).fill(-Infinity);
        for (let i = 0; i < arr.length; i += n) for (let k = 0; k < n; k++) { const v = arr[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
        acc.min = mn; acc.max = mx;
      }
      accessors.push(acc);
      return accessors.length - 1;
    }

    const images = [], textures = [], materials = [], primitives = [];
    const teksturDipakai = new Map();
    const hilang = new Set();
    let unlit = false;
    function teksturUntuk(namaFile) {
      const key = kecil(namaFile);
      if (teksturDipakai.has(key)) return teksturDipakai.get(key);
      const b = gbr[key];
      const mime = b && jenisGambar(b);
      if (!mime) { hilang.add(namaFile); teksturDipakai.set(key, null); return null; }
      images.push({ bufferView: tambahView(b), mimeType: mime, name: namaFile });
      textures.push({ source: images.length - 1, sampler: 0 });
      teksturDipakai.set(key, textures.length - 1);
      return textures.length - 1;
    }

    for (const [namaBahan, sudut] of grup) {
      const m = bahan[namaBahan] || { warna: [0.8, 0.8, 0.8], alpha: 1, tekstur: null };
      const tex = m.tekstur ? teksturUntuk(m.tekstur) : null;
      const pakaiUV = tex !== null && T.length > 0;
      const pakaiN = N.length > 0;
      const pakaiC = adaWarna && tex === null;
      const peta = new Map();
      const P = [], UV = [], NN = [], CC = [], I = [];
      for (const [vi, ti, ni] of sudut) {
        if (vi < 0 || vi * 3 >= V.length) throw new ObjError('File OBJ rusak: ada sisi yang menunjuk titik yang tidak ada.');
        const key = pakaiUV ? (pakaiN ? `${vi}/${ti}/${ni}` : `${vi}/${ti}`) : (pakaiN ? `${vi}//${ni}` : `${vi}`);
        let idx = peta.get(key);
        if (idx === undefined) {
          idx = P.length / 3;
          peta.set(key, idx);
          P.push(...ubah(V[vi * 3], V[vi * 3 + 1], V[vi * 3 + 2]));
          if (pakaiUV) UV.push(ti >= 0 ? T[ti * 2] : 0, ti >= 0 ? 1 - T[ti * 2 + 1] : 0); // glTF: v dari atas
          if (pakaiN) { const n = ni >= 0 ? ubahN(N[ni * 3], N[ni * 3 + 1], N[ni * 3 + 2]) : [0, 1, 0]; const l = Math.hypot(...n) || 1; NN.push(n[0] / l, n[1] / l, n[2] / l); }
          if (pakaiC) CC.push(C[vi * 3], C[vi * 3 + 1], C[vi * 3 + 2]);
        }
        I.push(idx);
      }
      const attributes = { POSITION: tambahAccessor(new Float32Array(P), 'VEC3', 5126, 34962, true) };
      if (pakaiN) attributes.NORMAL = tambahAccessor(new Float32Array(NN), 'VEC3', 5126, 34962);
      if (pakaiUV) attributes.TEXCOORD_0 = tambahAccessor(new Float32Array(UV), 'VEC2', 5126, 34962);
      if (pakaiC) attributes.COLOR_0 = tambahAccessor(new Float32Array(CC), 'VEC3', 5126, 34962);
      const besar = P.length / 3 > 65535;
      const indices = tambahAccessor(besar ? new Uint32Array(I) : new Uint16Array(I), 'SCALAR', besar ? 5125 : 5123, 34963);

      const mat = { name: namaBahan || 'bahan', doubleSided: true, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1 } };
      if (tex !== null) {
        mat.pbrMetallicRoughness.baseColorTexture = { index: tex };
        mat.extensions = { KHR_materials_unlit: {} };
        unlit = true;
      } else {
        mat.pbrMetallicRoughness.baseColorFactor = [...m.warna.map((v) => Math.min(1, Math.max(0, v))), Math.min(1, Math.max(0, m.alpha))];
        if (pakaiC) { mat.pbrMetallicRoughness.baseColorFactor = [1, 1, 1, 1]; mat.extensions = { KHR_materials_unlit: {} }; unlit = true; }
      }
      if (m.alpha < 1) mat.alphaMode = 'BLEND';
      materials.push(mat);
      primitives.push({ attributes, indices, material: materials.length - 1, mode: 4 });
    }

    const gltf = {
      asset: { version: '2.0', generator: 'WebGIS Vazza obj-ke-glb' },
      scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'model' }],
      meshes: [{ primitives, name: 'model' }],
      materials, accessors, bufferViews, buffers: [{ byteLength: 0 }],
    };
    if (images.length) { gltf.images = images; gltf.textures = textures; gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }]; }
    if (unlit) gltf.extensionsUsed = ['KHR_materials_unlit'];

    const binPad = (4 - (panjang % 4)) % 4;
    const binLen = panjang + binPad;
    gltf.buffers[0].byteLength = binLen;
    let json = new TextEncoder().encode(JSON.stringify(gltf));
    const jsonPad = (4 - (json.length % 4)) % 4;
    const total = 12 + 8 + json.length + jsonPad + 8 + binLen;
    const out = new Uint8Array(total);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, json.length + jsonPad, true); dv.setUint32(16, 0x4e4f534a, true);
    out.set(json, 20); out.fill(0x20, 20 + json.length, 20 + json.length + jsonPad);
    let o = 20 + json.length + jsonPad;
    dv.setUint32(o, binLen, true); dv.setUint32(o + 4, 0x004e4942, true); o += 8;
    for (const p of potongan) { out.set(p, o); o += p.byteLength; }
    json = null;

    return {
      glb: out,
      info: {
        segitiga: jumlahSegitiga, titik: V.length / 3, material: materials.length, tekstur: images.length,
        hilang: [...hilang], atasZ, pusat, ukuran: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
      },
    };
  }

  /** Dari daftar File yang dipilih: cari .obj, .mtl, dan gambar. Hasil: { obj, mtl, gambar[] } */
  function pilahFile(files) {
    const list = [...files];
    const ext = (f) => kecil(f.name.split('.').pop());
    return {
      glb: list.find((f) => ext(f) === 'glb') || null,
      obj: list.filter((f) => ext(f) === 'obj'),
      mtl: list.filter((f) => ext(f) === 'mtl'),
      gambar: list.filter((f) => ['jpg', 'jpeg', 'png'].includes(ext(f))),
    };
  }

  return { konversi, bacaMtl, pilahFile, jenisGambar, ObjError };
}));
