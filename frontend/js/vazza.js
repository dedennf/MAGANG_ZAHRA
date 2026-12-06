/* Prototipe WebGIS Vazza Living: analisis radius ke fasilitas publik. */
(async function () {
  'use strict';
  await window.VAZZA_READY; // data dari server bila ada (vazza-server.js)
  const D = window.VAZZA;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CAT = Object.fromEntries(D.CATEGORIES.map((c) => [c.id, c]));
  const icon = (d, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
  const fmtDist = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${nf.format(m / 1000)} km`);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- hitung jarak ----------
  const R = 6371008.8;
  const rad = (d) => (d * Math.PI) / 180;
  function haversine([la1, lo1], [la2, lo2]) {
    const a = Math.sin(rad(la2 - la1) / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(rad(lo2 - lo1) / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }
  // Jarak lewat jalan: pohon jalur terpendek dari jaringan jalan OSM (frontend/js/jalan.js, dibuat scripts/ambil-jalan.js).
  // Fasilitas disambungkan ke simpul jalan terdekat, lalu jaraknya dijumlah sampai titik pusat.
  const JALAN = (() => {
    const J = window.VAZZA_JALAN;
    if (!J || !J.simpul || haversine(J.pusat, D.CENTER) > 30) return null; // titik pusat dipindah, pohon tidak berlaku
    const n = J.simpul.length / 4, lat = new Float64Array(n), lng = new Float64Array(n), induk = new Int32Array(n), jarak = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      lat[i] = J.pusat[0] + J.simpul[i * 4] / 1e6; lng[i] = J.pusat[1] + J.simpul[i * 4 + 1] / 1e6;
      induk[i] = J.simpul[i * 4 + 2]; jarak[i] = J.simpul[i * 4 + 3];
    }
    const kx = Math.cos(rad(D.CENTER[0]));
    function ukur(p) {
      let best = 0, bd = Infinity;
      for (let i = 0; i < n; i++) { const dy = lat[i] - p[0], dx = (lng[i] - p[1]) * kx, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
      const sambung = haversine(p, [lat[best], lng[best]]);
      return { jarak: J.snap_pusat + jarak[best] + sambung, simpul: best };
    }
    function jalur(i, ujung) {
      const pts = [ujung];
      for (let v = i; v !== -1; v = induk[v]) pts.push([lat[v], lng[v]]);
      pts.push(D.CENTER);
      return pts.reverse();
    }
    return { ukur, jalur };
  })();
  const FAC = D.FACILITIES.map((f) => {
    const garis = haversine(D.CENTER, [f.lat, f.lng]);
    const u = JALAN && JALAN.ukur([f.lat, f.lng]);
    return { ...f, garis, jarak: u ? Math.max(u.jarak, garis) : garis, simpul: u ? u.simpul : null };
  }).sort((a, b) => a.jarak - b.jarak);
  const VIA = JALAN ? 'lewat jalan' : 'garis lurus';

  // ---------- cincin radius (bisa diatur, disimpan di peramban) ----------
  const LIM = D.RING_LIMIT;

  // teks sumber mengikuti data yang sedang dipakai (OSM asli atau contoh)
  const SRC = D.SUMBER_FASILITAS;
  if (SRC) {
    const tgl = new Date(`${SRC.diambil}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    document.getElementById('src-fasilitas').textContent = `Sumber fasilitas: OpenStreetMap (© OpenStreetMap contributors, ODbL), diambil ${tgl}, ${SRC.jumlah.toLocaleString('id-ID')} titik dalam radius ${SRC.radius_m / 1000} km.`;
    document.getElementById('about-src-fasilitas').textContent = `OpenStreetMap via Overpass API, diambil ${tgl} (lisensi ODbL)`;
    if (D.JUMLAH_SURVEI) document.getElementById('src-fasilitas').textContent += ` Termasuk ${D.JUMLAH_SURVEI.toLocaleString('id-ID')} titik hasil survei lapangan.`;
    const pill = document.querySelector('.proto-pill');
    pill.textContent = 'Data OSM';
    pill.title = `Fasilitas dari OpenStreetMap (${tgl}).`;
  }
  const RING_KEY = 'vazza.rings';
  const cleanRings = (arr) => [...new Set(arr.map(Number).filter((m) => Number.isFinite(m) && m >= LIM.min && m <= LIM.max).map(Math.round))].sort((a, b) => a - b).slice(0, LIM.count);
  function loadRings() {
    try { const r = cleanRings(JSON.parse(localStorage.getItem(RING_KEY)) || []); if (r.length) return r; } catch { /* abaikan */ }
    return [...D.RINGS];
  }
  const closest = (arr, m) => arr.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
  const startRings = loadRings();

  const state = { rings: startRings, ring: closest(startRings, D.DEFAULT_RING), cats: new Set(D.CATEGORIES.map((c) => c.id)), selected: null, sort: 'dist', shown: 12 };

  // ======================================================
  // PETA
  // ======================================================
  const map = L.map('map', { zoomControl: false, attributionControl: true, minZoom: 11, maxZoom: 19 }).setView(D.CENTER, 14);
  L.control.zoom({ position: 'topright' }).addTo(map);
  map.attributionControl.setPrefix(false);

  // Peta dasar gratis tanpa API key. Syarat pakai: atribusi tampil di pojok peta.
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
  const BASEMAPS = {
    polos: { label: 'Polos', layers: [{ url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', sub: 'abcd', max: 20 }], attr: '© OpenStreetMap contributors © CARTO' },
    osm: { label: 'OSM', layers: [{ url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', max: 19 }], attr: '© OpenStreetMap contributors' },
    citra: { label: 'Citra satelit', layers: [{ url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, max: 19 }], attr: 'Citra © Esri, Maxar, Earthstar Geographics' },
    hibrida: { label: 'Citra + label', layers: [
      { url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, max: 19 },
      { url: `${ESRI}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`, max: 19 },
      { url: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, max: 19 },
    ], attr: 'Citra dan label © Esri, Maxar, Earthstar Geographics' },
    topo: { label: 'Topografi', layers: [{ url: `${ESRI}/World_Topo_Map/MapServer/tile/{z}/{y}/{x}`, max: 19 }], attr: 'Peta © Esri, HERE, Garmin, © OpenStreetMap contributors' },
  };
  // gambar pratinjau: satu tile zoom 15 tepat di lokasi Vazza
  const THUMB_Z = 15;
  const tileXY = ([lat, lng], z) => {
    const n = 2 ** z, r = (lat * Math.PI) / 180;
    return [Math.floor(((lng + 180) / 360) * n), Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)];
  };
  const [TX, TY] = tileXY(D.CENTER, THUMB_Z);
  const thumbUrl = (u) => u.replace('{s}', 'a').replace('{r}', '').replace('{z}', THUMB_Z).replace('{x}', TX).replace('{y}', TY);
  let base;
  function setBase(id) {
    if (!BASEMAPS[id]) id = 'osm';
    if (base) map.removeLayer(base);
    const b = BASEMAPS[id];
    base = L.layerGroup(b.layers.map((l, i) => L.tileLayer(l.url, {
      attribution: i === 0 ? b.attr : '', subdomains: l.sub || 'abc', maxNativeZoom: l.max, maxZoom: 19, crossOrigin: true,
    }))).addTo(map);
    document.body.dataset.base = id; // dipakai CSS supaya cincin tetap terbaca di atas citra
    $$('#basemaps button').forEach((x) => x.setAttribute('aria-checked', String(x.dataset.id === id)));
    try { localStorage.setItem('vazza.basemap', id); } catch (e) { /* mode privat */ }
  }
  $('#basemaps').innerHTML = Object.entries(BASEMAPS).map(([id, b]) => `<button type="button" role="radio" data-id="${id}" aria-checked="false">
      <span class="bm__img">${b.layers.map((l) => `<img src="${thumbUrl(l.url)}" alt="" loading="lazy" decoding="async" />`).join('')}</span>
      <span class="bm__label">${b.label}</span></button>`).join('');
  $('#basemaps').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setBase(b.dataset.id); });
  let savedBase = 'osm';
  try { savedBase = localStorage.getItem('vazza.basemap') || 'osm'; } catch (e) { /* mode privat */ }
  setBase(savedBase);

  // ---------- titik Vazza ----------
  const homeIcon = L.divIcon({
    className: 'home-pin', iconSize: [52, 60], iconAnchor: [26, 56],
    html: `<span class="home-pin__pulse"></span><span class="home-pin__body">${icon('M12 3 3 10v11h6.5v-6h5v6H21V10l-9-7Z', 22)}</span><span class="home-pin__label">Vazza Living</span>`,
  });
  L.marker(D.CENTER, { icon: homeIcon, zIndexOffset: 1000, keyboard: true, title: 'Vazza Living at Graha Raya' })
    .addTo(map).on('click', () => openTab('proyek'));

  // ---------- cincin radius ----------
  const ringLayer = L.layerGroup().addTo(map);
  function drawRings() {
    ringLayer.clearLayers();
    state.rings.forEach((m) => {
      const active = m === state.ring;
      const inside = m <= state.ring;
      L.circle(D.CENTER, {
        radius: m, interactive: false, className: 'ring',
        color: active ? '#0f766e' : '#0f766e', weight: active ? 2.5 : 1.2, opacity: inside ? 0.9 : 0.35,
        dashArray: active ? null : '5 6', fillColor: '#14b8a6', fillOpacity: active ? 0.07 : 0,
      }).addTo(ringLayer);
      const top = [D.CENTER[0] + m / 111320, D.CENTER[1]];
      const px = map.latLngToContainerPoint(top).distanceTo(map.latLngToContainerPoint(D.CENTER));
      if (px < 70 && !active) return; // cincin terlalu kecil di layar: labelnya disembunyikan supaya tidak bertumpuk
      L.marker(top, { interactive: false, keyboard: false, icon: L.divIcon({ className: `ring-label${active ? ' is-active' : ''}`, html: fmtDist(m), iconSize: null }) }).addTo(ringLayer);
    });
  }

  map.on('zoomend', drawRings);

  // ---------- fasilitas ----------
  // Ratusan fasilitas digambar sebagai titik di satu kanvas (jauh lebih ringan daripada ratusan elemen HTML
  // saat peta digeser atau di-zoom). Hanya fasilitas terdekat per kategori yang memakai ikon HTML.
  // Penanda dibuat sekali, lalu hanya gaya dan keterlihatannya yang diperbarui.
  const facLayer = L.layerGroup().addTo(map);
  const facCanvas = L.canvas({ padding: 0.5, tolerance: matchMedia('(pointer: coarse)').matches ? 10 : 4 });
  const markers = {};
  function facIcon(f) {
    const c = CAT[f.cat];
    return L.divIcon({
      className: `fac fac--near${state.selected === f.id ? ' is-selected' : ''}`,
      iconSize: [30, 30], iconAnchor: [15, 15],
      html: `<span style="--c:${c.color}">${icon(c.icon, 16)}</span>`,
    });
  }
  function nearestPerCat() {
    const out = {};
    FAC.forEach((f) => { if (!out[f.cat]) out[f.cat] = f; });
    return out;
  }
  const NEAREST = nearestPerCat();
  const nearestIds = new Set(Object.values(NEAREST).map((f) => f.id));

  function gayaTitik(f) {
    const pilih = state.selected === f.id, dalam = f.jarak <= state.ring;
    return {
      radius: pilih ? 9 : 5.5, weight: pilih ? 3 : 1.5, color: pilih ? '#0b1d24' : '#fff',
      fillColor: CAT[f.cat].color, fillOpacity: dalam || pilih ? 1 : 0.4, opacity: dalam || pilih ? 1 : 0.5,
    };
  }
  function buatPenanda(f) {
    const m = nearestIds.has(f.id)
      ? L.marker([f.lat, f.lng], { icon: facIcon(f), title: f.nama, riseOnHover: true, zIndexOffset: 500 })
      : L.circleMarker([f.lat, f.lng], { renderer: facCanvas, ...gayaTitik(f) });
    m.bindTooltip(() => `<b>${esc(f.nama)}</b><br>${esc(CAT[f.cat].label)} · ${fmtDist(f.jarak)}`, { direction: 'top', offset: [0, -8] });
    m.on('click', (e) => { L.DomEvent.stop(e); select(f.id, { fly: false }); });
    m._gaya = '';
    return m;
  }
  function perbaruiPenanda(f) {
    const m = markers[f.id] || (markers[f.id] = buatPenanda(f));
    if (!state.cats.has(f.cat)) { if (facLayer.hasLayer(m)) facLayer.removeLayer(m); return; }
    if (!facLayer.hasLayer(m)) facLayer.addLayer(m);
    const kunci = `${state.selected === f.id ? 1 : 0}${f.jarak <= state.ring ? 1 : 0}`;
    if (m._gaya === kunci) return; // tidak berubah: jangan gambar ulang
    m._gaya = kunci;
    if (m instanceof L.CircleMarker) { m.setStyle(gayaTitik(f)); if (state.selected === f.id) m.bringToFront(); } else { m.setIcon(facIcon(f)); m.setOpacity(f.jarak <= state.ring ? 1 : 0.45); }
  }
  function drawFacilities() { FAC.forEach(perbaruiPenanda); }
  /** Ganti penanda terpilih tanpa menyentuh ratusan penanda lain. */
  function tandaiPilihan(lama, baru) {
    [lama, baru].forEach((id) => { const f = id && FAC.find((x) => x.id === id); if (f) perbaruiPenanda(f); });
  }

  // ---------- garis jarak ke fasilitas terpilih ----------
  /** Ruang peta yang benar-benar terlihat: tidak tertutup baris kategori di atas, tombol radius, dan lembar bawah di HP. */
  function ruangPeta() {
    const mr = map.getContainer().getBoundingClientRect();
    const atas = [$('#chips'), $('#fac-info:not([hidden])')].filter(Boolean).map((el) => el.getBoundingClientRect().bottom - mr.top);
    const bawah = [$('#rings'), innerWidth < 860 ? $('#panel') : null].filter(Boolean).map((el) => mr.bottom - el.getBoundingClientRect().top);
    const t = Math.max(24, ...atas.filter((v) => v > 0 && v < mr.height / 2)) + 16;
    const b = Math.max(24, ...bawah.filter((v) => v > 0 && v < mr.height * 0.75)) + 16;
    return { paddingTopLeft: [24, t], paddingBottomRight: [24, b] };
  }
  const lineLayer = L.layerGroup().addTo(map);
  function select(id, { fly = true } = {}) {
    const lama = state.selected;
    state.selected = id;
    lineLayer.clearLayers();
    const f = FAC.find((x) => x.id === id);
    if (!f) return;
    const c = CAT[f.cat];
    const pts = JALAN && f.simpul !== null ? JALAN.jalur(f.simpul, [f.lat, f.lng]) : [D.CENTER, [f.lat, f.lng]];
    L.polyline(pts, { color: '#0b1d24', weight: 7, opacity: 0.2, interactive: false, lineJoin: 'round' }).addTo(lineLayer);
    const garisRute = L.polyline(pts, { color: c.color, weight: 4, interactive: false, lineJoin: 'round', ...(JALAN ? {} : { dashArray: '8 7' }) }).addTo(lineLayer);
    // label jarak di tengah rute (setengah panjang lintasan)
    let sisa = f.jarak / 2, mid = pts[pts.length >> 1];
    for (let k = 1; k < pts.length; k++) { const d = haversine(pts[k - 1], pts[k]); if (d >= sisa) { const t = d ? sisa / d : 0; mid = [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t]; break; } sisa -= d; }
    L.marker(mid, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'dist-label', iconSize: null, html: `<b>${fmtDist(f.jarak)}</b><span>${VIA}</span>` }) }).addTo(lineLayer);
    tandaiPilihan(lama, id);
    tampilInfo(f);
    const batas = garisRute.getBounds().extend(D.CENTER);
    // klik penanda di peta: peta hanya bergeser bila rutenya tidak terlihat utuh
    if (fly || !terlihatUtuh(batas)) map.flyToBounds(batas.pad(0.15), { duration: reduceMotion ? 0 : 0.6, maxZoom: 16, ...ruangPeta() });
    $$('[data-fac]').forEach((el) => el.classList.toggle('is-selected', el.dataset.fac === id));
    const row = $(`#nearest [data-fac="${id}"]`) || $(`#all-list [data-fac="${id}"]`);
    if (row && !fly) row.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
  }
  const SUMBER_L = { osm: 'OpenStreetMap', survei: 'survei lapangan', brosur: 'brosur JRP' };
  const facInfo = $('#fac-info');
  function tampilInfo(f) {
    const c = CAT[f.cat];
    facInfo.style.setProperty('--c', c.color);
    facInfo.style.setProperty('--facinfo-top', `${Math.max(56, $('#chips').getBoundingClientRect().bottom - map.getContainer().getBoundingClientRect().top + 8)}px`);
    facInfo.innerHTML = `<small>${esc(c.label)}${f.type && f.type !== c.label ? ` · ${esc(f.type)}` : ''}</small><b>${esc(f.nama)}</b>
      <p class="facinfo__jarak"><strong>${fmtDist(f.jarak)}</strong> ${VIA} dari Vazza Living</p>
      <p>${f.jarak <= state.ring ? 'Di dalam' : 'Di luar'} radius ${fmtDist(state.ring)}${SUMBER_L[f.sumber] ? ` · data ${SUMBER_L[f.sumber]}` : ''}</p>
      <button type="button" class="facinfo__x" aria-label="Tutup keterangan">×</button>`;
    facInfo.hidden = false;
    facInfo.querySelector('.facinfo__x').addEventListener('click', (e) => { e.stopPropagation(); clearSelection(); });
  }
  function terlihatUtuh(b) {
    const p = ruangPeta(), sz = map.getSize();
    const nw = map.latLngToContainerPoint(b.getNorthWest()), se = map.latLngToContainerPoint(b.getSouthEast());
    return nw.x >= p.paddingTopLeft[0] && nw.y >= p.paddingTopLeft[1] && se.x <= sz.x - p.paddingBottomRight[0] && se.y <= sz.y - p.paddingBottomRight[1];
  }
  function clearSelection() {
    if (!state.selected && facInfo.hidden) return; // klik peta biasa: tidak ada yang perlu dibersihkan
    const lama = state.selected;
    state.selected = null; lineLayer.clearLayers(); facInfo.hidden = true;
    $$('[data-fac].is-selected').forEach((el) => el.classList.remove('is-selected'));
    tandaiPilihan(lama, null);
  }
  map.on('click', clearSelection);

  // ---------- bahaya bencana inaRISK BNPB (cuplikan grid 100 m, satu lapisan per jenis bahaya) ----------
  const TIDAK_DIPAKAI = ['banjir_bandang', 'tanah_longsor']; // di luar cakupan kawasan
  const normal = (d) => {
    if (!d || !d.grid) return null;
    if (!d.grid.lapisan) {
      const { kelas, ...g } = d.grid;
      d = { ...d, grid: { ...g, lapisan: typeof kelas === 'string' ? { banjir: kelas } : {} } };
    }
    return { ...d, titik: (d.titik || []).filter((t) => !TIDAK_DIPAKAI.includes(t.id)) };
  };
  const IR = normal(D.INARISK);
  const RISK_C = { 0: '#cbd5e1', 1: '#38a169', 2: '#f2b632', 3: '#d64545' };
  const RISK_L = ['Tidak terpetakan', 'Rendah', 'Sedang', 'Tinggi'];
  const JENIS = IR ? (IR.titik || []).map((t) => ({ id: t.id, label: t.label })).filter((j) => typeof IR.grid.lapisan[j.id] === 'string') : [];
  const terpetakan = (id) => /[123]/.test(IR.grid.lapisan[id] || '');
  state.bahaya = (JENIS.find((j) => j.id === 'banjir') || JENIS[0] || {}).id || null;
  const hazardLayer = L.layerGroup();
  const overlayCache = {};
  function overlay(id) {
    if (overlayCache[id]) return overlayCache[id];
    const { sisi, dlat, dlng } = IR.grid, kelas = IR.grid.lapisan[id];
    const [la, lo] = IR.pusat, n = (sisi - 1) / 2;
    const cv = document.createElement('canvas'); cv.width = cv.height = sisi;
    const cx = cv.getContext('2d'), im = cx.createImageData(sisi, sisi);
    const rgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
    for (let i = 0; i < kelas.length; i++) {
      const k = kelas[i]; if (k < '1' || k > '3') continue;
      const [r, g, b] = rgb(RISK_C[k]); im.data.set([r, g, b, 255], i * 4);
    }
    cx.putImageData(im, 0, 0);
    overlayCache[id] = L.imageOverlay(cv.toDataURL(), [[la - (n + 0.5) * dlat, lo - (n + 0.5) * dlng], [la + (n + 0.5) * dlat, lo + (n + 0.5) * dlng]],
      { opacity: 0.55, className: 'pixelated', interactive: false, alt: `Indeks bahaya ${labelBahaya(id)} inaRISK` });
    return overlayCache[id];
  }
  const labelBahaya = (id) => (JENIS.find((j) => j.id === id) || { label: '' }).label.toLowerCase();
  /** Pilih jenis bahaya: dipakai lapisan peta, diagram sebaran, dan legenda sekaligus. */
  function pilihBahaya(id) {
    state.bahaya = id;
    hazardLayer.clearLayers();
    if (id) hazardLayer.addLayer(overlay(id));
    renderBahayaOpsi(); renderRisk(); renderLegend();
  }
  function renderBahayaOpsi() {
    const on = map.hasLayer(hazardLayer);
    $('#bahaya-opsi').innerHTML = !JENIS.length ? '<p class="muted small">Data inaRISK belum tersedia.</p>'
      : [{ id: '', label: 'Tidak ditampilkan' }, ...JENIS].map((j) => {
        const cek = j.id ? on && state.bahaya === j.id : !on;
        const kosong = j.id && !terpetakan(j.id);
        return `<label class="hz${cek ? ' is-on' : ''}"><input type="radio" name="bahaya" value="${j.id}"${cek ? ' checked' : ''} /><span>${esc(j.label)}${kosong ? ' <em>(tidak terpetakan di sini)</em>' : ''}</span></label>`;
      }).join('');
    $('#risk-jenis').innerHTML = JENIS.map((j) => `<button type="button" role="radio" class="rj" data-bahaya="${j.id}" aria-checked="${state.bahaya === j.id}">${esc(j.label)}</button>`).join('');
  }
  $('#bahaya-opsi').addEventListener('change', (e) => {
    const id = e.target.value;
    if (id) { pilihBahaya(id); setLayer('bahaya', true); } else setLayer('bahaya', false);
  });
  $('#risk-jenis').addEventListener('click', (e) => { const b = e.target.closest('[data-bahaya]'); if (b) pilihBahaya(b.dataset.bahaya); });
  renderBahayaOpsi();
  /** Persentase luas tiap kelas di dalam lingkaran radius r (meter). */
  function riskStats(r) {
    const out = [0, 0, 0, 0];
    if (!IR || !state.bahaya) return out;
    const { sisi } = IR.grid, kelas = IR.grid.lapisan[state.bahaya], n = (sisi - 1) / 2, s = IR.step_m;
    for (let i = 0; i < kelas.length; i++) {
      const k = kelas[i]; if (k === ' ') continue;
      const dx = ((i % sisi) - n) * s, dy = (n - Math.floor(i / sisi)) * s;
      if (dx * dx + dy * dy <= r * r) out[+k]++;
    }
    return out;
  }
  const badge = (k) => (k === null || k === undefined ? '<b class="muted">gagal diambil</b>' : `<b class="lvl lvl--r${k}">${RISK_L[k]}</b>`);
  function renderRisk() {
    if (!IR || !JENIS.length) {
      $('#risk-titik').innerHTML = '<li><span>Data inaRISK belum tersedia</span></li>';
      ['#risk-bar', '#risk-legend', '.risk-sub', '#risk-jenis', '[data-toggle-layer="bahaya"]'].forEach((s) => { $(s).hidden = true; });
      $('#risk-tag').textContent = 'belum ada data';
      return;
    }
    $('#risk-titik').innerHTML = (IR.titik || []).map((t) => `<li class="${t.id === state.bahaya ? 'is-on' : ''}"><span>${esc(t.label)}${t.nilai !== null && t.nilai !== undefined ? ` <small class="muted">indeks ${t.nilai.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</small>` : ''}</span>${badge(t.kelas)}</li>`).join('');
    const r = Math.min(state.ring, IR.radius_m);
    $('#risk-r').textContent = fmtDist(r) + (state.ring > IR.radius_m ? ' (batas data)' : '');
    const c = riskStats(r), tot = c.reduce((a, b) => a + b, 0) || 1;
    const pct = (v) => Math.round((v / tot) * 1000) / 10;
    const urut = [3, 2, 1, 0];
    $('#risk-bar').innerHTML = urut.map((k) => (c[k] ? `<span style="width:${(c[k] / tot) * 100}%;background:${RISK_C[k]}"></span>` : '')).join('');
    $('#risk-bar').setAttribute('aria-label', urut.map((k) => `${RISK_L[k]} ${nf.format(pct(c[k]))}%`).join(', '));
    $('#risk-legend').innerHTML = urut.map((k) => `<li><i style="background:${RISK_C[k]}"></i>${RISK_L[k]}<b>${nf.format(pct(c[k]))}%</b></li>`).join('');
    const tgl = new Date(`${IR.diambil}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    $('#risk-tag').textContent = `inaRISK, ${tgl}`;
    $('#risk-note').textContent = `Sumber: indeks bahaya inaRISK BNPB, sel ${IR.step_m} m, diambil ${tgl}${IR.cadangan ? ' (data bawaan)' : ''}. Kelas mengikuti Kajian Risiko Bencana BNPB: rendah 0 sampai 0,333, sedang 0,334 sampai 0,666, tinggi 0,667 sampai 1. Persentase dihitung dari jumlah sel di dalam radius. Indeks menggambarkan potensi bahaya di tingkat kawasan.`;
  }
  const LAYERS = { fasilitas: facLayer, cincin: ringLayer, bahaya: hazardLayer };
  function setLayer(id, on) {
    const lyr = LAYERS[id];
    if (on) lyr.addTo(map); else map.removeLayer(lyr);
    const cb = $(`[data-layer="${id}"]`); if (cb) cb.checked = on;
    $$(`[data-toggle-layer="${id}"]`).forEach((b) => { b.textContent = b.textContent.replace(/^(Tampilkan|Sembunyikan)/, on ? 'Sembunyikan' : 'Tampilkan'); b.setAttribute('aria-pressed', String(on)); });
    if (id === 'bahaya') { if (on && state.bahaya && !hazardLayer.getLayers().length) hazardLayer.addLayer(overlay(state.bahaya)); renderBahayaOpsi(); }
    renderLegend();
  }
  $$('[data-layer]').forEach((cb) => cb.addEventListener('change', () => setLayer(cb.dataset.layer, cb.checked)));
  $$('[data-toggle-layer]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.toggleLayer; const on = !map.hasLayer(LAYERS[id]);
    setLayer(id, on);
    if (on && innerWidth < 860) setSheet('peek');
    if (on) map.flyTo(D.CENTER, 13, { duration: reduceMotion ? 0 : 0.6 });
  }));
  function renderLegend() {
    const parts = [];
    if (map.hasLayer(hazardLayer) && state.bahaya) parts.push(`<h4>Bahaya ${esc(labelBahaya(state.bahaya))} <em>inaRISK BNPB</em></h4><div class="lg-row">${[1, 2, 3].map((k) => `<span><i style="background:${RISK_C[k]}"></i>${RISK_L[k]}</span>`).join('')}</div>`);
    const dem = RAS.dem;
    if (dem && map.hasLayer(dem.layer) && dem.meta.legenda) {
      const lg = dem.meta.legenda;
      parts.push(`<h4>Elevasi (${esc(lg.satuan || 'm')})${dem.lokal ? ' <em>pratinjau</em>' : ''}</h4><div class="ramp" style="background:linear-gradient(90deg,${lg.warna.join(',')})"></div><div class="ramp-labels"><span>${nf.format(lg.min)}</span><span>${nf.format(lg.max)}</span></div>`);
    }
    $('#legend').innerHTML = parts.join('');
    $('#legend').hidden = !parts.length;
  }

  // ======================================================
  // FOTO UDARA (GeoTIFF diolah di admin): lapisan dari server
  // ======================================================
  map.createPane('rasterPane').style.zIndex = 350; // di atas peta dasar, di bawah poligon dan penanda
  const RAS = { ortho: null, dem: null };        // { layer, meta, lokal, url }
  let rasOpacity = 1;
  const absUrl = (u) => (/^(https?:|blob:|data:|\/)/.test(u) ? u : `/${u}`);
  function makeRasterLayer(r, url) {
    const opt = { pane: 'rasterPane', opacity: rasOpacity, attribution: 'Foto udara: drone, diolah Agisoft Metashape' };
    return r.format === 'tiles'
      ? L.tileLayer(url, { ...opt, tms: !!r.tms, maxZoom: 22, maxNativeZoom: r.max_zoom || 21, bounds: r.bounds })
      : L.imageOverlay(url, r.bounds, opt);
  }
  function setRaster(jenis, entry) {
    const old = RAS[jenis];
    if (old) { map.removeLayer(old.layer); if (old.lokal) URL.revokeObjectURL(old.url); }
    RAS[jenis] = entry;
    syncRasterUI();
  }
  function showRaster(jenis, on) {
    const r = RAS[jenis]; if (!r) return;
    if (on) r.layer.addTo(map); else map.removeLayer(r.layer);
    $(`[data-raster="${jenis}"]`).checked = on;
    // ortomosaik dan DEM saling menutupi, jadi tampilkan salah satu saja
    if (on) { const other = jenis === 'ortho' ? 'dem' : 'ortho'; if (RAS[other] && map.hasLayer(RAS[other].layer)) showRaster(other, false); }
    syncRasterUI(); renderLegend();
  }
  function syncRasterUI() {
    ['ortho', 'dem'].forEach((j) => {
      const r = RAS[j], cb = $(`[data-raster="${j}"]`);
      cb.disabled = !r;
      cb.closest('.switch').classList.toggle('is-off', !r);
      $(`[data-raster-note="${j}"]`).textContent = r ? (r.lokal ? '(pratinjau lokal)' : '') : '(belum ada data)';
    });
    $('#sw-dem').hidden = !RAS.dem;
    const any = RAS.ortho || RAS.dem;
    $('#raster-opacity').hidden = !any;
    $('#btn-drone-show').hidden = !any;
    $('#drone-tag').textContent = !any ? 'belum ada data' : [RAS.ortho, RAS.dem].some((r) => r && r.lokal) ? 'pratinjau lokal' : 'tersedia';
    $('#drone-tag').classList.toggle('tag--ok', !!any);
    $('#drone-status').innerHTML = ['ortho', 'dem'].filter((j) => RAS[j]).map((j) => {
      const r = RAS[j], m = r.meta, i = m.info;
      const detail = i ? ` · ${esc(i.crs)} · ${i.asli[0].toLocaleString('id-ID')} x ${i.asli[1].toLocaleString('id-ID')} px${i.resolusi_m ? ` · ${nf.format(i.resolusi_m)} m/px` : ''}` : (m.tanggal ? ` · diambil ${esc(m.tanggal)}` : '');
      return `<p class="drone-row"><b>${j === 'ortho' ? 'Ortomosaik' : 'DEM'}</b> ${esc(m.nama || '')}${detail}${r.jauh ? `<br><span class="warn">Berjarak ${fmtDist(r.jauh)} dari titik Vazza Living. Periksa sistem koordinat saat ekspor.</span>` : ''}</p>`;
    }).join('');
  }
  $$('[data-raster]').forEach((cb) => cb.addEventListener('change', () => showRaster(cb.dataset.raster, cb.checked)));
  $('#raster-opacity input').addEventListener('input', (e) => {
    rasOpacity = Number(e.target.value) / 100;
    $('#raster-opacity-val').textContent = `${e.target.value}%`;
    Object.values(RAS).forEach((r) => r && r.layer.setOpacity(rasOpacity));
  });
  function flyToRaster(jenis) {
    const r = RAS[jenis] || RAS.ortho || RAS.dem; if (!r) return;
    showRaster(r.meta.jenis, true);
    if (innerWidth < 860) setSheet('peek');
    map.flyToBounds(r.meta.bounds, { duration: reduceMotion ? 0 : 0.8, padding: [30, 30] });
  }
  $('#btn-drone-show').addEventListener('click', () => flyToRaster(RAS.ortho ? 'ortho' : 'dem'));

  // lapisan tersimpan di server (diunggah lewat admin). Di server statis tanpa API cukup dilewati.
  fetch('/api/rasters').then((r) => (r.ok ? r.json() : null)).then((j) => {
    // pilih satu per jenis: yang cakupannya meliputi Vazza Living atau berjarak paling jauh 3 km dari tepinya
    // (lapisan lain di server, misalnya contoh kawasan Bintaro, diabaikan). Jarak diukur ke tepi cakupan,
    // bukan ke titik tengahnya, karena DEM seperti DEMNAS jauh lebih luas dari foto drone.
    const near = (r) => {
      const [[s, w], [n, e]] = r.bounds, [la, lo] = D.CENTER;
      return haversine(D.CENTER, [Math.min(n, Math.max(s, la)), Math.min(e, Math.max(w, lo))]);
    };
    const luas = (r) => Math.abs((r.bounds[1][0] - r.bounds[0][0]) * (r.bounds[1][1] - r.bounds[0][1]));
    ['ortho', 'dem'].forEach((jenis) => {
      const r = (j?.data || []).filter((x) => x.jenis === jenis && Array.isArray(x.bounds) && near(x) <= 3000)
        .sort((x, y) => near(x) - near(y) || luas(x) - luas(y))[0]; // sama-sama meliputi: pilih yang paling rinci
      if (!r) return;
      const url = absUrl(r.url);
      setRaster(jenis, { layer: makeRasterLayer(r, url), meta: r, lokal: false, url });
    });
  }).catch(() => {});

  // ---------- panel lapisan ----------
  const btnLayers = $('#btn-layers');
  btnLayers.addEventListener('click', () => {
    const open = $('#layers').hidden;
    $('#layers').hidden = !open; btnLayers.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', (e) => {
    if (!$('#layers').hidden && !e.target.closest('#layers, #btn-layers')) { $('#layers').hidden = true; btnLayers.setAttribute('aria-expanded', 'false'); }
    if (!$('#ringcfg').hidden && !e.composedPath().some((el) => el.id === 'ringcfg' || el.id === 'btn-ringcfg')) closeRingCfg();
  });
  $('#btn-recenter').addEventListener('click', () => fitRing());

  // ======================================================
  // KONTROL: cincin & kategori
  // ======================================================
  function buildRingButtons() {
    $('#rings').innerHTML = state.rings.map((m) => `<button type="button" role="radio" data-m="${m}">${fmtDist(m)}</button>`).join('');
  }
  $('#rings').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setRing(Number(b.dataset.m)); });
  $('#rings').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const i = state.rings.indexOf(state.ring) + (e.key === 'ArrowRight' ? 1 : -1);
    if (state.rings[i]) { setRing(state.rings[i]); $(`#rings [data-m="${state.rings[i]}"]`).focus(); }
  });
  function fitRing() {
    const b = L.latLng(D.CENTER).toBounds(state.ring * 2.15);
    map.flyToBounds(b, { duration: reduceMotion ? 0 : 0.6, ...ruangPeta() });
  }
  function setRing(m) {
    state.ring = m;
    $$('#rings button').forEach((b) => { const on = Number(b.dataset.m) === m; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    drawRings(); drawFacilities(); renderPanel(); renderRisk(); fitRing();
  }

  const chips = $('#chips');
  chips.innerHTML = `<button type="button" class="chip" data-cat="all" aria-pressed="true">Semua</button>` +
    D.CATEGORIES.map((c) => `<button type="button" class="chip" data-cat="${c.id}" aria-pressed="true" style="--c:${c.color}"><span class="chip__dot">${icon(c.icon, 12)}</span>${esc(c.label)}</button>`).join('');
  chips.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]'); if (!b) return;
    const id = b.dataset.cat;
    const all = state.cats.size === D.CATEGORIES.length;
    if (id === 'all') state.cats = new Set(D.CATEGORIES.map((c) => c.id));
    else if (all) state.cats = new Set([id]); // klik pertama: fokus ke satu kategori
    else if (state.cats.has(id)) { state.cats.delete(id); if (!state.cats.size) state.cats = new Set(D.CATEGORIES.map((c) => c.id)); } else state.cats.add(id);
    const nowAll = state.cats.size === D.CATEGORIES.length;
    $$('[data-cat]', chips).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.cat === 'all' ? nowAll : (!nowAll && state.cats.has(x.dataset.cat)) || nowAll)));
    $$('[data-cat]', chips).forEach((x) => x.classList.toggle('is-dim', !nowAll && x.dataset.cat !== 'all' && !state.cats.has(x.dataset.cat)));
    state.shown = 12;
    drawFacilities(); renderPanel();
  });

  // ======================================================
  // PANEL FASILITAS
  // ======================================================
  const ringLabel = () => fmtDist(state.ring);
  function summarySentence() {
    const inR = FAC.filter((f) => f.jarak <= state.ring);
    const n = (cat) => inR.filter((f) => f.cat === cat).length;
    const bits = [];
    if (n('pendidikan')) bits.push(`${n('pendidikan')} fasilitas pendidikan`);
    if (n('kesehatan')) bits.push(`${n('kesehatan')} fasilitas kesehatan`);
    if (n('ibadah')) bits.push(`${n('ibadah')} tempat ibadah`);
    if (n('belanja')) bits.push(`${n('belanja')} tempat belanja`);
    if (n('layanan')) bits.push(`${n('layanan')} kantor layanan publik`);
    const list = bits.length > 1 ? `${bits.slice(0, -1).join(', ')}, dan ${bits.at(-1)}` : bits[0] || 'belum ada fasilitas yang tercatat';
    const tr = NEAREST.transportasi, ks = NEAREST.kesehatan;
    const near = [tr && `${tr.type.toLowerCase()} terdekat sekitar ${fmtDist(tr.jarak)}`, ks && `${ks.type.toLowerCase()} terdekat sekitar ${fmtDist(ks.jarak)}`].filter(Boolean);
    return `Dalam radius ${ringLabel()} dari Vazza Living terdapat ${inR.length} fasilitas publik, di antaranya ${list}.${near.length ? ` Diukur ${VIA}, ${near.join(' dan ')}.` : ''}`;
  }

  function renderPanel() {
    $('#sum-r').textContent = ringLabel();
    $('#bars-r').textContent = ringLabel();
    $('#sum-text').textContent = summarySentence();

    // terdekat per kategori
    $('#nearest').innerHTML = D.CATEGORIES.filter((c) => state.cats.has(c.id)).map((c) => {
      const f = NEAREST[c.id];
      if (!f) return '';
      return `<li><button type="button" class="near" data-fac="${f.id}" style="--c:${c.color}">
        <span class="near__icon">${icon(c.icon, 18)}</span>
        <span class="near__txt"><small>${esc(c.label)}</small><b>${esc(f.nama)}</b></span>
        <span class="near__num"><b>${fmtDist(f.jarak)}</b><small>${f.jarak <= state.ring ? 'di dalam radius' : 'di luar radius'}</small></span>
      </button></li>`;
    }).join('');

    // jumlah per kategori dalam radius
    const counts = D.CATEGORIES.map((c) => ({ c, n: FAC.filter((f) => f.cat === c.id && f.jarak <= state.ring).length }));
    const max = Math.max(1, ...counts.map((x) => x.n));
    $('#bars').innerHTML = counts.sort((a, b) => b.n - a.n).map(({ c, n }) => `<li class="${state.cats.has(c.id) ? '' : 'is-dim'}">
      <span class="bars__label">${esc(c.label)}</span>
      <span class="bars__track"><i style="width:${(n / max) * 100}%;background:${c.color}"></i></span>
      <b>${n}</b></li>`).join('');

    // daftar lengkap
    let list = FAC.filter((f) => state.cats.has(f.cat) && f.jarak <= state.ring);
    if (state.sort === 'name') list = [...list].sort((a, b) => a.nama.localeCompare(b.nama, 'id', { numeric: true }));
    $('#all-count').textContent = `(${list.length})`;
    $('#all-list').innerHTML = list.slice(0, state.shown).map((f) => `<li><button type="button" data-fac="${f.id}" class="${state.selected === f.id ? 'is-selected' : ''}">
      <i style="background:${CAT[f.cat].color}"></i><span>${esc(f.nama)}</span><b>${fmtDist(f.jarak)}</b></button></li>`).join('') ||
      '<li class="empty">Belum ada fasilitas pada kategori ini di radius terpilih. Coba radius yang lebih besar.</li>';
    $('#btn-more').hidden = list.length <= state.shown;
    $$('#nearest [data-fac]').forEach((el) => el.classList.toggle('is-selected', el.dataset.fac === state.selected));
  }
  $('#panel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-fac]');
    if (!b) return;
    // di HP lembar bawah diturunkan dulu, baru peta diarahkan ke rute supaya rute tidak tertutup lembar
    if (innerWidth < 860 && sheet !== 'peek') { setSheet('peek'); setTimeout(() => select(b.dataset.fac), 320); } else select(b.dataset.fac);
  });
  $('#all-sort').addEventListener('change', (e) => { state.sort = e.target.value; renderPanel(); });
  $('#btn-more').addEventListener('click', () => { state.shown += 12; renderPanel(); });
  $('#btn-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(summarySentence()); toast('Kalimat ringkasan disalin.'); } catch { toast('Tidak bisa menyalin otomatis. Blok teksnya lalu salin manual.'); }
  });

  // ======================================================
  // PENCARIAN
  // ======================================================
  const q = $('#q'), qList = $('#q-list');
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  q.addEventListener('input', () => {
    const t = norm(q.value.trim());
    if (!t) { qList.hidden = true; return; }
    const hits = FAC.filter((f) => norm(`${f.nama} ${f.type} ${CAT[f.cat].label}`).includes(t)).slice(0, 7);
    qList.innerHTML = hits.map((f) => `<li role="option"><button type="button" data-q="${f.id}"><i style="background:${CAT[f.cat].color}"></i>${esc(f.nama)}<small>${fmtDist(f.jarak)}</small></button></li>`).join('') || '<li class="empty">Tidak ditemukan</li>';
    qList.hidden = false;
  });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const first = $('[data-q]', qList); if (first) first.click(); }
    if (e.key === 'Escape') { qList.hidden = true; }
    if (e.key === 'ArrowDown') { const first = $('[data-q]', qList); if (first) { e.preventDefault(); first.focus(); } }
  });
  qList.addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]'); if (!b) return;
    const f = FAC.find((x) => x.id === b.dataset.q);
    if (!state.cats.has(f.cat)) { state.cats = new Set(D.CATEGORIES.map((c) => c.id)); $$('[data-cat]', chips).forEach((x) => { x.setAttribute('aria-pressed', 'true'); x.classList.remove('is-dim'); }); }
    if (f.jarak > state.ring) setRing(state.rings.find((m) => m >= f.jarak) || state.rings.at(-1));
    qList.hidden = true; q.value = f.nama;
    openTab('fasilitas'); renderPanel(); select(f.id);
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.search')) qList.hidden = true; });

  // ======================================================
  // TAB
  // ======================================================
  const tabs = $$('[role="tab"]');
  function openTab(id) {
    tabs.forEach((t) => { const on = t.id === `tab-${id}`; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
    $$('[role="tabpanel"]').forEach((p) => { p.hidden = p.id !== `p-${id}`; });
    $('.panel__body').scrollTop = 0;
    if (innerWidth < 860 && sheet === 'peek') setSheet('half');
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => openTab(t.id.replace('tab-', '')));
    t.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      n.focus(); n.click();
    });
  });
  $$('[data-goto-tab]').forEach((b) => b.addEventListener('click', () => openTab(b.dataset.gotoTab)));

  // ======================================================
  // KONTEN HALAMAN (diatur di admin, menu Konten WebGIS)
  // ======================================================
  const K = D.KONTEN || {};
  const setText = (sel, txt) => { const el = $(sel); if (!el) return; el.textContent = txt || ''; el.hidden = !txt; };
  setText('#brand-title', K.judul || 'WebGIS Vazza Living');
  setText('#brand-sub', K.subjudul);
  if (K.logo) $('#brand-logo').src = K.logo; else $('#brand-logo')?.remove();
  document.title = [K.judul, K.subjudul].filter(Boolean).join(' · ');
  setText('#about-tujuan', K.tentang?.tujuan);
  setText('#about-batas', K.tentang?.batasan);

  // ---------- fasilitas menurut brosur ----------
  const catOf = (id) => D.CATEGORIES.find((c) => c.id === id) || D.CATEGORIES[0];
  const B = K.brosur || {};
  const tempat = B.tempat || [];
  const bergambar = tempat.filter((t) => t.foto), lainnya = tempat.filter((t) => !t.foto);
  $('#spots').innerHTML = bergambar.map((b) => { const c = catOf(b.kategori); return `<figure class="spot">
    <img src="${esc(b.foto)}" alt="${esc(b.nama)}" loading="lazy" />
    <figcaption><span class="spot__cat" style="--c:${c.color}">${esc(c.label)}</span>${esc(b.nama)}</figcaption>
  </figure>`; }).join('');
  $('#spots').hidden = !bergambar.length;
  $('#spots-more').innerHTML = lainnya.map((b) => `<li><span class="dot" style="background:${catOf(b.kategori).color}"></span>${esc(b.nama)}</li>`).join('');
  $('#spots-more').hidden = !lainnya.length;
  setText('#spots-note', B.catatan);
  $('#btn-brosur').hidden = !B.gambar;
  if (B.gambar) $('#brosur-img').src = B.gambar;
  $('#card-brosur').hidden = !tempat.length && !B.gambar;
  $('#btn-brosur').addEventListener('click', () => $('#dlg-brosur').showModal());

  // ======================================================
  // PROYEK: foto, deskripsi, tipe unit
  // ======================================================
  const Pj = K.proyek || {};
  setText('#hero-title', Pj.judul);
  setText('#hero-desc', Pj.deskripsi);
  setText('#hero-caption', Pj.keterangan_foto);
  if (Pj.foto) { $('#hero-photo').src = Pj.foto; $('#hero-photo').alt = Pj.keterangan_foto || `Foto ${Pj.judul || 'proyek'}`; } else $('#hero-photo')?.remove();

  const I_BED = 'M3 12V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a2 2 0 0 1 1 1.7V20h-2v-2H4v2H2v-6.3A2 2 0 0 1 3 12Zm2 0h6V9H5v3Zm8 0h6V9h-6v3Z';
  const I_BATH = 'M7 4a3 3 0 0 1 3 3H8a1 1 0 1 0-2 0v5h16v2a6 6 0 0 1-3 5.2V21h-2v-1H7v1H5v-1.8A6 6 0 0 1 2 14v-2h2V7a3 3 0 0 1 3-3Z';
  const I_CAR = 'M5 11 6.5 6.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11a2 2 0 0 1 2 2v5h-2v2h-2v-2H7v2H5v-2H3v-5a2 2 0 0 1 2-2Zm2.1 0h9.8l-1.2-4H8.3l-1.2 4ZM6.5 13a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm11 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z';
  const ada = (v) => v !== null && v !== undefined && v !== '';
  const fmtN = (v) => Number(v).toLocaleString('id-ID');
  const facts = (u) => [ada(u.kt) && `<li>${icon(I_BED, 14)} ${fmtN(u.kt)} kamar tidur</li>`, ada(u.km) && `<li>${icon(I_BATH, 14)} ${fmtN(u.km)} kamar mandi</li>`, ada(u.carport) && +u.carport > 0 && `<li>${icon(I_CAR, 14)} ${fmtN(u.carport)} carport</li>`].filter(Boolean).join('');
  const img = (src, alt, cls) => `<img class="${cls}" src="${esc(src)}" alt="${esc(alt)}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'${cls} img-missing',textContent:'Gambar belum bisa dimuat'}))" />`;
  const UNIT = (K.unit || []).map((u, i) => ({ ...u, i }));
  const units = [...UNIT].sort((a, b) => (b.denah ? 1 : 0) - (a.denah ? 1 : 0));
  $('#units').innerHTML = units.map((u) => `<article class="unit${u.denah ? ' unit--feat' : ''}">
    ${u.denah ? `<span class="unit__badge">Denah tersedia</span>${img(u.denah, `Denah ${u.nama}`, 'unit__thumb')}` : ''}
    <h3>${esc(u.nama)}${u.dimensi ? ` <small>${esc(u.dimensi)}</small>` : ''}</h3>
    ${ada(u.lt) || ada(u.lb) ? `<p class="unit__size"><b>${ada(u.lt) ? fmtN(u.lt) : '-'}</b>/<b>${ada(u.lb) ? fmtN(u.lb) : '-'}</b> m²<small>tanah / bangunan${ada(u.lantai) ? ` · ${fmtN(u.lantai)} lantai` : ''}</small></p>` : ''}
    <ul>${facts(u)}</ul>
    ${u.denah ? `<button class="btn btn--primary btn--sm" type="button" data-unit="${u.i}">Lihat denah</button>` : '<span class="unit__price">Denah menyusul</span>'}
  </article>`).join('');
  $('#card-units').hidden = !units.length;
  setText('#units-tag', K.unit_label);
  setText('#units-note', K.unit_catatan);
  $('#units').addEventListener('click', (e) => {
    const b = e.target.closest('[data-unit]'); if (!b) return;
    const u = UNIT[Number(b.dataset.unit)];
    $('#unit-title').innerHTML = `Tipe ${esc(u.nama)} <small>${esc(u.dimensi || '')}</small>`;
    $('#unit-body').innerHTML = `<div class="unit-detail">
      ${img(u.denah, `Denah ${u.nama}`, 'unit-detail__plan')}
      <div>
        <div class="unit-detail__stats"><div><b>${ada(u.lt) ? fmtN(u.lt) : '-'}</b><small>m² tanah</small></div><div><b>${ada(u.lb) ? fmtN(u.lb) : '-'}</b><small>m² bangunan</small></div><div><b>${ada(u.lantai) ? fmtN(u.lantai) : '-'}</b><small>lantai</small></div></div>
        <ul class="unit-detail__facts">${facts(u)}</ul>
        ${u.ruang && u.ruang.length ? `<ul class="unit-detail__rooms">${u.ruang.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
        <p class="note">Sumber: brosur resmi Vazza Living, PT Jaya Real Property.</p>
      </div></div>`;
    $('#dlg-unit').showModal();
  });


  // ======================================================
  // MODE PRESENTASI, TENTANG, TOAST
  // ======================================================
  $('#btn-present').addEventListener('click', (e) => {
    const on = document.body.classList.toggle('is-present');
    e.currentTarget.setAttribute('aria-pressed', String(on));
    if (on) document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setTimeout(() => map.invalidateSize(), 250);
  });
  $('#about-ncat').textContent = D.CATEGORIES.length;
  const P = D.PEMBUAT || {};
  const baris = (arr) => arr.filter(Boolean).map(esc).join(' · ');
  $('#maker').innerHTML = `<p class="maker__name">${esc(P.nama || 'Mahasiswa magang')}</p>
    <p class="maker__meta">${baris(['Mahasiswa magang', P.prodi, P.kampus])}${P.nim ? ` · NIM ${esc(P.nim)}` : ''}</p>
    <p class="maker__meta">Output kegiatan magang di ${esc(P.tempat || 'PT Jaya Real Property')}${P.divisi ? `, ${esc(P.divisi)}` : ''}${P.periode ? ` (${esc(P.periode)})` : ''}${P.pembimbing ? `<br>Pembimbing: ${esc(P.pembimbing)}` : ''}</p>`;
  $('#credit-line').innerHTML = D.kredit(P);
  $$('[data-open-about]').forEach((a) => a.addEventListener('click', () => $('#dlg-about').showModal()));

  // ======================================================
  // PENGATURAN CINCIN RADIUS
  // ======================================================
  const rcForm = $('#ringcfg'), rcList = $('#ringcfg-list'), rcErr = $('#ringcfg-err'), btnRc = $('#btn-ringcfg');
  $('#rc-min').textContent = fmtDist(LIM.min); $('#rc-max').textContent = fmtDist(LIM.max); $('#rc-count').textContent = LIM.count;
  const rcRow = (m) => `<li><label><span class="sr">Cincin</span><input type="number" inputmode="numeric" min="${LIM.min}" max="${LIM.max}" step="50" value="${m}" required /><span class="unit-m">m</span></label>
    <button class="iconbtn iconbtn--sm" type="button" data-rc-del aria-label="Hapus cincin ${fmtDist(m)}"><svg viewBox="0 0 24 24"><path d="M5 11h14v2H5z"/></svg></button></li>`;
  function fillRingCfg(arr) {
    rcList.innerHTML = arr.map(rcRow).join('');
    rcErr.textContent = '';
    $('#ringcfg-add').disabled = arr.length >= LIM.count;
    $$('[data-rc-del]', rcList).forEach((b) => { b.disabled = arr.length <= 1; });
  }
  const readRingCfg = () => $$('input', rcList).map((i) => i.value);
  function openRingCfg() {
    fillRingCfg(state.rings); rcForm.hidden = false; btnRc.setAttribute('aria-expanded', 'true');
    $('#layers').hidden = true; btnLayers.setAttribute('aria-expanded', 'false');
    $('input', rcList)?.focus();
  }
  function closeRingCfg() { rcForm.hidden = true; btnRc.setAttribute('aria-expanded', 'false'); }
  btnRc.addEventListener('click', () => (rcForm.hidden ? openRingCfg() : closeRingCfg()));
  $('#ringcfg-close').addEventListener('click', () => { closeRingCfg(); btnRc.focus(); });
  rcForm.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeRingCfg(); btnRc.focus(); } });
  rcList.addEventListener('click', (e) => {
    if (!e.target.closest('[data-rc-del]')) return;
    e.target.closest('li').remove();
    fillRingCfg(readRingCfg());
  });
  $('#ringcfg-add').addEventListener('click', () => {
    const cur = cleanRings(readRingCfg());
    const next = Math.min(LIM.max, (cur.at(-1) || 500) + 500);
    fillRingCfg([...readRingCfg(), cur.includes(next) ? '' : next]);
    $$('input', rcList).at(-1).focus();
  });
  $('#ringcfg-reset').addEventListener('click', () => fillRingCfg(D.RINGS));
  rcForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = readRingCfg();
    const bad = raw.find((v) => v === '' || !(Number(v) >= LIM.min && Number(v) <= LIM.max));
    if (bad !== undefined) { rcErr.textContent = `Setiap cincin harus diisi angka ${LIM.min} sampai ${LIM.max} meter.`; return; }
    const rings = cleanRings(raw);
    applyRings(rings);
    closeRingCfg(); btnRc.focus();
    toast(`Cincin radius diperbarui: ${rings.map(fmtDist).join(', ')}`);
  });
  function applyRings(rings) {
    state.rings = rings;
    try { localStorage.setItem(RING_KEY, JSON.stringify(rings)); } catch { /* mode privat */ }
    buildRingButtons();
    setRing(rings.includes(state.ring) ? state.ring : closest(rings, state.ring));
  }

  let tt;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('is-on');
    clearTimeout(tt); tt = setTimeout(() => t.classList.remove('is-on'), 2600);
  }

  // ======================================================
  // LEMBAR BAWAH (HP)
  // ======================================================
  let sheet = 'half';
  function setSheet(s) {
    sheet = s; document.body.dataset.sheet = s;
    setTimeout(() => map.invalidateSize(), 260);
  }
  const handle = $('#sheet-handle');
  let dragged = false;
  handle.addEventListener('click', () => { if (dragged) { dragged = false; return; } setSheet(sheet === 'peek' ? 'half' : sheet === 'half' ? 'full' : 'peek'); });
  let startY = null, startSheet;
  handle.addEventListener('pointerdown', (e) => { startY = e.clientY; startSheet = sheet; handle.setPointerCapture(e.pointerId); });
  handle.addEventListener('pointerup', (e) => {
    if (startY == null) return;
    const dy = e.clientY - startY; startY = null;
    if (Math.abs(dy) < 25) return; // dianggap klik
    dragged = true;
    const order = ['peek', 'half', 'full'];
    const i = order.indexOf(startSheet) + (dy < 0 ? 1 : -1);
    setSheet(order[Math.max(0, Math.min(2, i))]);
    e.preventDefault();
  });
  setSheet('half');

  // ---------- mulai ----------
  buildRingButtons();
  setRing(state.ring);
  map.whenReady(() => setTimeout(() => map.invalidateSize(), 50));
  addEventListener('resize', () => map.invalidateSize());
})();
