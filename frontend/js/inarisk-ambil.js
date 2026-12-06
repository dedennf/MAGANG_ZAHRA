/**
 * Pengambil data bahaya bencana inaRISK BNPB (layanan ArcGIS ImageServer di gis.bnpb.go.id).
 * Satu file dipakai dua tempat:
 *   - browser admin (menu Lokasi & fasilitas, tombol "Perbarui dari inaRISK"), sebagai window.InaRISK
 *   - Node (scripts/ambil-inarisk.js dan backend/src/inarisk.js), lewat require()
 *
 * Yang diambil:
 *   1. grid indeks per 100 m untuk tiap jenis bahaya dalam radius tertentu dari titik pusat
 *      (untuk lapisan peta yang bisa dipilih dan persentase luas tiap kelas di dalam cincin radius)
 *   2. nilai indeks beberapa jenis bahaya tepat di titik pusat
 *
 * Kelas indeks 0 sampai 1 mengikuti dokumen Kajian Risiko Bencana BNPB:
 *   0 sampai 0,333 rendah, 0,334 sampai 0,666 sedang, 0,667 sampai 1 tinggi.
 * Piksel tanpa nilai (NoData) berarti tidak ada bahaya yang terpetakan di sana.
 * Server membatasi 1000 titik per permintaan getSamples dan kadang membalas error 522,
 * jadi permintaan dibagi per 1000 titik dan diulang bila gagal.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.InaRISK = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const BASE = 'https://gis.bnpb.go.id/server/rest/services/inarisk';
  const PORTAL = 'https://inarisk.bnpb.go.id';
  const BATCH = 1000;
  const DI_NODE = typeof window === 'undefined';

  /**
   * Jenis bahaya yang dicek di titik pusat. Nama layanan sudah dicek ada di server BNPB.
   * Banjir bandang dan tanah longsor tidak dipakai karena di luar cakupan kawasan ini (dataran rendah
   * Tangerang, bukan lereng atau alur sungai berhulu pegunungan).
   */
  const BAHAYA = [
    { id: 'banjir', label: 'Banjir', layanan: 'INDEKS_BAHAYA_BANJIR' },
    { id: 'cuaca_ekstrem', label: 'Cuaca ekstrem', layanan: 'INDEKS_BAHAYA_CUACAEKSTRIM' },
    { id: 'gempabumi', label: 'Gempa bumi', layanan: 'INDEKS_BAHAYA_GEMPABUMI' },
    { id: 'kekeringan', label: 'Kekeringan', layanan: 'INDEKS_BAHAYA_KEKERINGAN' },
  ];
  const KELAS = ['Tidak terpetakan', 'Rendah', 'Sedang', 'Tinggi'];

  /** Nilai indeks -> kelas 0 (NoData), 1 rendah, 2 sedang, 3 tinggi. */
  function kelasDari(v) {
    if (v === null || v === undefined || v === '') return 0;
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    const r = Math.round(n * 1000) / 1000; // ambang resmi ditulis tiga desimal
    if (r <= 0.333) return 1;
    if (r <= 0.666) return 2;
    return 3;
  }

  /** Titik grid di dalam lingkaran. Indeks i = baris * sisi + kolom, baris 0 paling utara. */
  function buatGrid(center, radius, step) {
    const lat = center[0], lng = center[1];
    const n = Math.floor(radius / step);
    const dlat = step / 111320;
    const dlng = step / (111320 * Math.cos((lat * Math.PI) / 180));
    const sisi = 2 * n + 1;
    const titik = [];
    for (let r = 0; r < sisi; r++) {
      for (let c = 0; c < sisi; c++) {
        const dy = (n - r) * step, dx = (c - n) * step;
        if (dx * dx + dy * dy > radius * radius) continue;
        titik.push({ i: r * sisi + c, lat: lat + (n - r) * dlat, lng: lng + (c - n) * dlng });
      }
    }
    return { n, sisi, dlat, dlng, titik };
  }

  const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

  /** Satu permintaan getSamples (maks. 1000 titik), diulang bila server sibuk. Hasil: nilai per titik atau null. */
  async function getSamples(layanan, points, opt = {}) {
    const { fetchImpl = (...a) => fetch(...a), tries = 3, timeoutMs = 15000, deadline } = opt;
    const body = new URLSearchParams({
      geometry: JSON.stringify({ points, spatialReference: { wkid: 4326 } }),
      geometryType: 'esriGeometryMultipoint',
      returnFirstValueOnly: 'true',
      sampleCount: String(points.length + 10),
      f: 'json',
    });
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    if (DI_NODE) headers['User-Agent'] = 'WebGIS-Vazza/2.0 (tugas magang)';
    let terakhir;
    for (let t = 0; t < tries; t++) {
      if (deadline && Date.now() > deadline) break;
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        const res = await fetchImpl(`${BASE}/${layanan}/ImageServer/getSamples`, { method: 'POST', body, headers, signal: ctl.signal });
        const txt = await res.text();
        if (!res.ok) throw new Error(`status ${res.status}`);
        let j;
        try { j = JSON.parse(txt); } catch (e) { throw new Error('balasan bukan JSON'); }
        if (j.error) throw new Error(j.error.message || 'error layanan');
        if (!Array.isArray(j.samples)) throw new Error('tidak ada sampel');
        const out = new Array(points.length).fill(null);
        j.samples.forEach((s) => { if (s.locationId >= 0 && s.locationId < points.length) out[s.locationId] = s.value === '' ? null : Number(s.value); });
        return out;
      } catch (e) {
        terakhir = e.name === 'AbortError' ? new Error('waktu habis') : e;
        if (t < tries - 1) await tidur(1500 * (t + 1));
      } finally { clearTimeout(timer); }
    }
    throw terakhir || new Error('waktu habis');
  }

  /**
   * Ambil cuplikan lengkap.
   * opt: center [lat, lng], radius (m), step (m), fetchImpl, tries, timeoutMs, totalMs, paralel, onProgress(selesai, total)
   */
  async function ambil(opt) {
    const { center, radius = 5000, step = 100, fetchImpl, tries = 3, timeoutMs = 15000, totalMs, paralel = 3, onProgress = () => {} } = opt;
    const deadline = totalMs ? Date.now() + totalMs : null;
    const g = buatGrid(center, radius, step);
    const batches = [];
    for (let k = 0; k < g.titik.length; k += BATCH) batches.push(g.titik.slice(k, k + BATCH));
    // satu tugas = satu jenis bahaya x satu potongan 1000 titik
    const tugas = [];
    const kelas = {};
    BAHAYA.forEach((jenis) => { kelas[jenis.id] = new Array(g.sisi * g.sisi).fill(' '); batches.forEach((b) => tugas.push({ jenis, b })); });
    const total = tugas.length + BAHAYA.length;
    let selesai = 0;
    const gagalJenis = new Map();
    let idx = 0;
    async function kerja() {
      while (idx < tugas.length) {
        const { jenis, b } = tugas[idx++];
        if (gagalJenis.has(jenis.id)) { onProgress(++selesai, total); continue; }
        try {
          const v = await getSamples(jenis.layanan, b.map((p) => [+p.lng.toFixed(6), +p.lat.toFixed(6)]), { fetchImpl, tries, timeoutMs, deadline });
          b.forEach((p, k) => { kelas[jenis.id][p.i] = String(kelasDari(v[k])); });
        } catch (e) { gagalJenis.set(jenis.id, e.message); }
        onProgress(++selesai, total);
      }
    }
    await Promise.all(Array.from({ length: paralel }, kerja));
    if (gagalJenis.size === BAHAYA.length) {
      const e = new Error(`Server inaRISK BNPB sedang tidak bisa dihubungi (${[...gagalJenis.values()][0]}). Coba lagi beberapa menit lagi.`);
      e.status = 502; e.expose = true;
      throw e;
    }
    const lapisan = {};
    BAHAYA.forEach((jenis) => { if (!gagalJenis.has(jenis.id)) lapisan[jenis.id] = kelas[jenis.id].join(''); });

    const titik = [];
    for (const b of BAHAYA) {
      let nilai = null, ok = true;
      try { [nilai] = await getSamples(b.layanan, [[center[1], center[0]]], { fetchImpl, tries, timeoutMs, deadline }); } catch (e) { ok = false; }
      titik.push({ id: b.id, label: b.label, layanan: b.layanan, nilai: ok && nilai !== null ? Math.round(nilai * 1000) / 1000 : null, kelas: ok ? kelasDari(nilai) : null });
      onProgress(++selesai, total);
    }

    return {
      sumber: 'inaRISK BNPB, indeks bahaya (ArcGIS ImageServer)',
      layanan: `${BASE}`,
      portal: PORTAL,
      diambil: new Date().toISOString().slice(0, 10),
      pusat: center, radius_m: radius, step_m: step,
      ambang: 'rendah 0 sampai 0,333; sedang 0,334 sampai 0,666; tinggi 0,667 sampai 1',
      grid: { sisi: g.sisi, dlat: g.dlat, dlng: g.dlng, lapisan },
      titik,
    };
  }

  /** Cuplikan versi awal hanya punya grid banjir (grid.kelas). Diubah ke bentuk baru grid.lapisan. */
  function normalisasi(d) {
    if (!d || !d.grid) return d || null;
    if (!d.grid.lapisan) {
      const { kelas, ...g } = d.grid;
      d = { ...d, grid: { ...g, lapisan: typeof kelas === 'string' ? { banjir: kelas } : {} } };
    }
    // cuplikan lama bisa berisi jenis bahaya yang sudah tidak dipakai: buang
    const pakai = new Set(BAHAYA.map((b) => b.id));
    const lapisan = Object.fromEntries(Object.entries(d.grid.lapisan).filter(([k]) => pakai.has(k)));
    const titik = Array.isArray(d.titik) ? d.titik.filter((t) => pakai.has(t.id)) : d.titik;
    return { ...d, titik, grid: { ...d.grid, lapisan } };
  }

  return { BASE, PORTAL, BAHAYA, KELAS, kelasDari, buatGrid, getSamples, ambil, normalisasi };
}));
