/**
 * Jarak lewat jalan dari Vazza Living ke tiap fasilitas.
 *
 * Cara kerja (dijalankan sekali lewat scripts/ambil-jalan.js, hasilnya frontend/js/jalan.js):
 *   1. ambil ruas jalan kendaraan OpenStreetMap di sekitar titik pusat (Overpass API)
 *   2. susun graf berarah (jalan satu arah dihormati), bobot = panjang ruas (haversine)
 *   3. algoritma Dijkstra dari simpul jalan terdekat ke titik pusat, hasilnya pohon jalur terpendek
 *   4. pohon dipangkas: hanya cabang yang menuju fasilitas, lalu titik lengkung yang tidak mengubah bentuk dibuang
 *
 * Halaman peta cukup mencari simpul pohon terdekat dari fasilitas, lalu menjumlahkan
 * jarak simpul itu dengan sambungan pendek dari jalan ke fasilitas.
 */
'use strict';

const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
function haversine(a, b) {
  const x = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Jenis jalan yang bisa dilalui kendaraan. Jalan setapak, jalur sepeda, dan tangga tidak dipakai. */
const HIGHWAY = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'road',
  'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'];

function overpassQuery(center, radius) {
  return `[out:json][timeout:120];way(around:${Math.round(radius)},${center[0]},${center[1]})[highway~"^(${HIGHWAY.join('|')})$"];out geom qt;`;
}

/** Arah ruas: 1 searah urutan titik, -1 berlawanan, 0 dua arah. */
function arah(t) {
  if (t.oneway === 'no') return 0;
  if (t.oneway === '-1') return -1;
  if (t.oneway === 'yes' || t.oneway === '1' || t.junction === 'roundabout' || t.highway === 'motorway' || t.highway === 'motorway_link') return 1;
  return 0;
}

/** Graf dari hasil Overpass (out geom). Jalan berlabel access=no atau motor_vehicle=no dilewati. */
function buatGraf(elements) {
  const id = new Map(), P = [], adj = [];
  const nid = (n, g) => {
    let i = id.get(n);
    if (i === undefined) { i = P.length; id.set(n, i); P.push([g.lat, g.lon]); adj.push([]); }
    return i;
  };
  for (const w of elements) {
    const t = w.tags || {};
    if (w.type !== 'way' || !w.geometry || t.access === 'no' || t.motor_vehicle === 'no' || t.motorcar === 'no') continue;
    const ow = arah(t);
    for (let k = 0; k < w.nodes.length - 1; k++) {
      if (!w.geometry[k] || !w.geometry[k + 1]) continue;
      const a = nid(w.nodes[k], w.geometry[k]), b = nid(w.nodes[k + 1], w.geometry[k + 1]);
      const d = haversine(P[a], P[b]);
      if (ow >= 0) adj[a].push(b, d);
      if (ow <= 0) adj[b].push(a, d);
    }
  }
  return { P, adj };
}

function terdekat(P, p, boleh) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < P.length; i++) {
    if (!boleh(i)) continue;
    const d = haversine(p, P[i]);
    if (d < bd) { bd = d; best = i; }
  }
  return [best, bd];
}

/** Dijkstra dengan heap biner. Hasil: jarak dan induk tiap simpul. */
function dijkstra(adj, s) {
  const n = adj.length;
  const dist = new Float64Array(n).fill(Infinity), par = new Int32Array(n).fill(-1);
  const h = [];
  const push = (d, v) => {
    h.push([d, v]);
    for (let i = h.length - 1; i;) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; }
  };
  const pop = () => {
    const top = h[0], last = h.pop();
    if (h.length) {
      h[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < h.length && h[l][0] < h[m][0]) m = l;
        if (r < h.length && h[r][0] < h[m][0]) m = r;
        if (m === i) break;
        [h[m], h[i]] = [h[i], h[m]]; i = m;
      }
    }
    return top;
  };
  dist[s] = 0; push(0, s);
  while (h.length) {
    const [d, v] = pop();
    if (d > dist[v]) continue;
    const a = adj[v];
    for (let k = 0; k < a.length; k += 2) {
      const nd = d + a[k + 1];
      if (nd < dist[a[k]]) { dist[a[k]] = nd; par[a[k]] = v; push(nd, a[k]); }
    }
  }
  return { dist, par };
}

/** Jarak titik p ke garis a-b (meter, proyeksi datar lokal). Dipakai penyederhanaan bentuk. */
function jarakKeGaris(p, a, b) {
  const k = Math.cos(rad(p[0])) * 111320, m = 111320;
  const ax = (a[1] - p[1]) * k, ay = (a[0] - p[0]) * m, bx = (b[1] - p[1]) * k, by = (b[0] - p[0]) * m;
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Douglas-Peucker: indeks titik yang dipertahankan. */
function sederhanakan(pts, tol) {
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    let md = -1, mi = -1;
    for (let k = i + 1; k < j; k++) { const d = jarakKeGaris(pts[k], pts[i], pts[j]); if (d > md) { md = d; mi = k; } }
    if (md > tol) { keep[mi] = 1; stack.push([i, mi], [mi, j]); }
  }
  return keep;
}

/**
 * Hitung pohon jalur terpendek ringkas.
 * opt: center [lat,lng], elements (hasil Overpass), fasilitas [{lat,lng}], tol (m, default 2)
 * Hasil: { pusat, snap_pusat, simpul: [dlat_e6, dlng_e6, induk, jarak_m, ...], jumlah_simpul_graf }
 */
function hitung({ center, elements, fasilitas, tol = 2 }) {
  const { P, adj } = buatGraf(elements);
  if (!P.length) throw new Error('Tidak ada ruas jalan di data Overpass.');
  const [s, snapPusat] = terdekat(P, center, (i) => adj[i].length > 0);
  const { dist, par } = dijkstra(adj, s);

  // simpul tujuan: simpul terjangkau terdekat dari tiap fasilitas
  const anak = new Map();
  const jangkar = new Set([s]);
  for (const f of fasilitas) {
    const [t] = terdekat(P, [f.lat, f.lng], (i) => dist[i] < Infinity);
    jangkar.add(t);
    for (let v = t; par[v] !== -1; v = par[v]) {
      const p = par[v];
      if (!anak.has(p)) anak.set(p, new Set());
      if (anak.get(p).has(v)) break;
      anak.get(p).add(v);
    }
  }

  // potong pohon jadi rantai antara simpul penting (akar, cabang, jangkar), lalu sederhanakan tiap rantai
  const penting = (v) => jangkar.has(v) || (anak.get(v)?.size || 0) !== 1;
  const pakai = new Map(); // simpul asli -> induk asli yang dipertahankan
  const antre = [s];
  pakai.set(s, -1);
  while (antre.length) {
    const u = antre.pop();
    for (const c of anak.get(u) || []) {
      const rantai = [u, c];
      let v = c;
      while (!penting(v)) { v = [...anak.get(v)][0]; rantai.push(v); }
      const keep = sederhanakan(rantai.map((i) => P[i]), tol);
      let induk = u;
      for (let k = 1; k < rantai.length; k++) if (keep[k]) { pakai.set(rantai[k], induk); induk = rantai[k]; }
      antre.push(v);
    }
  }

  // susun urutan induk lebih dulu dari anak
  const urut = [], idx = new Map();
  const tambah = (v) => { idx.set(v, urut.length); urut.push(v); };
  tambah(s);
  const anakPakai = new Map();
  for (const [v, p] of pakai) if (p !== -1) { if (!anakPakai.has(p)) anakPakai.set(p, []); anakPakai.get(p).push(v); }
  for (let k = 0; k < urut.length; k++) for (const c of anakPakai.get(urut[k]) || []) tambah(c);

  const simpul = [];
  for (const v of urut) {
    const p = pakai.get(v);
    simpul.push(Math.round((P[v][0] - center[0]) * 1e6), Math.round((P[v][1] - center[1]) * 1e6), p === -1 ? -1 : idx.get(p), Math.round(dist[v]));
  }
  return { pusat: center, snap_pusat: Math.round(snapPusat), simpul, jumlah_simpul_graf: P.length };
}

module.exports = { HIGHWAY, haversine, overpassQuery, arah, buatGraf, dijkstra, sederhanakan, hitung };
