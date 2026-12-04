/* =========================================================
   GeoProperti – logika halaman
   ========================================================= */
(function () {
  'use strict';
  const cfg = window.APP_CONFIG;

  // ---------- State ----------
  const state = {
    tipe: 'rumah',
    tahun: 2025,
    grid: null,       // GeoJSON
    listings: [],     // array listing
    years: [],
    breaks: [],
    selectedCell: null,
    models: [],       // model 3D (Metashape)
    rasters: [],      // ortomosaik & DEM (Metashape)
    activeModel: null,
  };

  // ---------- Util format ----------
  const fmtRp = (v) => 'Rp ' + Math.round(v).toLocaleString('id-ID');
  const fmtJt = (v) => v == null || !Number.isFinite(v) ? 'tidak ada data' : 'Rp ' + (v / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';
  const fmtM = (v) => v >= 1e9
    ? 'Rp ' + (v / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' M'
    : fmtJt(v);
  const fmtPct = (v) => (v >= 0 ? '+' : '') + (v * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%';
  const valid = (a) => a.filter((x) => x != null && Number.isFinite(x));
  const mean = (a) => { const v = valid(a); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const median = (a) => {
    const s = valid(a).sort((x, y) => x - y); if (!s.length) return null; const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel) => document.querySelector(sel);

  const priceOf = (f, tipe = state.tipe, tahun = state.tahun) => {
    const v = f.properties.harga_m2?.[tipe]?.[tahun];
    return v == null || v === '' ? null : Number(v);
  };

  // ---------- Klasifikasi kuantil ----------
  function quantileBreaks(values, k) {
    const s = valid(values).sort((a, b) => a - b);
    if (!s.length) return [];
    const br = [];
    for (let i = 1; i < k; i++) br.push(s[Math.floor((i / k) * s.length)]);
    return br; // k-1 batas
  }
  function colorFor(v) {
    if (v == null) return cfg.NODATA_COLOR || '#cfd6dd';
    let i = 0;
    while (i < state.breaks.length && v >= state.breaks[i]) i++;
    return cfg.COLORS[i];
  }

  // ======================================================
  // PETA
  // ======================================================
  const map = L.map('map', { zoomControl: true, scrollWheelZoom: false })
    .setView(cfg.MAP_CENTER, cfg.MAP_ZOOM);
  // Scroll-zoom hanya aktif setelah peta diklik, supaya halaman tidak "terjebak" saat di-scroll
  map.on('click', () => map.scrollWheelZoom.enable());
  map.on('mouseout', () => map.scrollWheelZoom.disable());

  let baseLayer = null;
  function setBasemap(key) {
    if (baseLayer) map.removeLayer(baseLayer);
    const b = cfg.BASEMAPS[key];
    baseLayer = L.tileLayer(b.url, { attribution: b.attribution, maxZoom: 19, subdomains: 'abcd' }).addTo(map);
  }
  setBasemap('light');

  let gridLayer = null;
  let listingLayer = L.layerGroup();
  let gridOpacity = 0.75;

  // Pane khusus foto udara: di atas grid (400), di bawah marker (600)
  map.createPane('rasterPane').style.zIndex = 450;
  const rasterLayers = {};          // { ortho: L.Layer, dem: L.Layer }
  const modelLayer = L.layerGroup().addTo(map);

  function buildRasterLayers() {
    state.rasters.forEach((r) => {
      const opt = { pane: 'rasterPane', opacity: 1, attribution: 'Foto udara: Agisoft Metashape' };
      let layer;
      if (r.format === 'tiles') {
        // Ekspor tile dari Metashape / gdal2tiles: url pola {z}/{x}/{y}.png
        layer = L.tileLayer(r.url, { ...opt, tms: !!r.tms, maxZoom: 22, maxNativeZoom: r.max_zoom || 21, bounds: r.bounds });
      } else {
        layer = L.imageOverlay(r.url, r.bounds, opt);
      }
      layer.meta = r;
      rasterLayers[r.jenis] = layer;
    });
  }

  function rasterBounds() {
    const b = state.rasters.map((r) => r.bounds).filter(Boolean);
    return b.length ? L.latLngBounds(b.flat()) : null;
  }

  const modelIcon = L.divIcon({
    className: 'model-pin', iconSize: [30, 30], iconAnchor: [15, 15],
    html: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 2.3 6.9 3.8L12 12 5.1 8.1 12 4.3Z"/></svg>',
  });

  function buildModelLayer() {
    modelLayer.clearLayers();
    state.models.forEach((m) => {
      L.marker([m.lat, m.lng], { icon: modelIcon, title: m.nama, keyboard: true })
        .bindPopup(`<h4>${esc(m.nama)}</h4><span class="badge">Model 3D</span>
          <p style="margin:.4rem 0">${esc(m.deskripsi || '')}</p>
          <button class="btn btn--sm" data-open-model="${esc(m.id)}">Buka model 3D</button>`, { maxWidth: 260 })
        .addTo(modelLayer);
    });
  }

  function styleCell(f) {
    const sel = state.selectedCell === f.properties.id;
    return {
      fillColor: colorFor(priceOf(f)),
      // Saat zoom dekat (area foto udara), grid dibuat tipis supaya ortomosaik terlihat
      fillOpacity: map.getZoom() >= 17 ? Math.min(gridOpacity, 0.2) : gridOpacity,
      color: sel ? '#14202e' : '#ffffff',
      weight: sel ? 2.5 : 0.8,
    };
  }

  function buildGridLayer() {
    gridLayer = L.geoJSON(state.grid, {
      style: styleCell,
      onEachFeature: (f, layer) => {
        layer.on({
          mouseover: (e) => {
            e.target.setStyle({ weight: 2.5, color: '#14202e' });
            e.target.bringToFront();
            renderInfo(f);
          },
          mouseout: (e) => gridLayer.resetStyle(e.target),
          click: (e) => {
            state.selectedCell = f.properties.id;
            gridLayer.setStyle(styleCell);
            renderInfo(f);
            L.popup({ maxWidth: 260 }).setLatLng(e.latlng).setContent(cellPopup(f)).openOn(map);
          },
        });
      },
    }).addTo(map);
    map.fitBounds(gridLayer.getBounds(), { padding: [10, 10] });
    map.on('zoomend', () => gridLayer.setStyle(styleCell));
  }

  function cellPopup(f) {
    const p = f.properties;
    const prev = state.years.indexOf(state.tahun) > 0 ? priceOf(f, state.tipe, state.tahun - 1) : null;
    const now = priceOf(f);
    return `
      <h4>Sel ${esc(p.id)}</h4>
      <span class="badge badge--${state.tipe}">${cfg.TYPE_LABELS[state.tipe]}</span>
      <table>
        <tr><td>Zona</td><td>${esc(p.zona)}</td></tr>
        <tr><td>Harga / m² (${state.tahun})</td><td>${fmtJt(now)}</td></tr>
        ${prev && now != null ? `<tr><td>Perubahan</td><td>${fmtPct(now / prev - 1)}</td></tr>` : ''}
        <tr><td>Jumlah listing</td><td>${p.jumlah_listing}</td></tr>
      </table>`;
  }

  function buildListingLayer() {
    listingLayer.clearLayers();
    state.listings.forEach((d) => {
      const m = L.circleMarker([d.lat, d.lng], {
        radius: 6, weight: 2, color: '#fff', fillColor: cfg.TYPE_COLORS[d.tipe], fillOpacity: 0.95,
      }).bindPopup(listingPopup(d), { maxWidth: 260 });
      m.listingId = d.id;
      listingLayer.addLayer(m);
    });
  }

  function listingPopup(d) {
    return `
      <h4>${esc(d.nama)}</h4>
      <span class="badge badge--${d.tipe}">${cfg.TYPE_LABELS[d.tipe]}</span>
      <table>
        <tr><td>ID</td><td>${esc(d.id)}</td></tr>
        <tr><td>Zona</td><td>${esc(d.zona)}</td></tr>
        <tr><td>Tahun data</td><td>${d.tahun}</td></tr>
        <tr><td>Luas tanah</td><td>${d.luas_tanah} m²</td></tr>
        ${d.luas_bangunan ? `<tr><td>Luas bangunan</td><td>${d.luas_bangunan} m²</td></tr>` : ''}
        <tr><td>Harga / m²</td><td>${fmtJt(d.harga_m2)}</td></tr>
        <tr><td>Harga total</td><td>${fmtM(d.harga_total)}</td></tr>
      </table>`;
  }

  function focusListing(id) {
    if (!map.hasLayer(listingLayer)) {
      listingLayer.addTo(map);
      $('#ctl-listing').checked = true;
      renderLegend();
    }
    listingLayer.eachLayer((m) => {
      if (m.listingId === id) {
        document.getElementById('peta').scrollIntoView({ behavior: 'smooth' });
        map.setView(m.getLatLng(), 16);
        setTimeout(() => m.openPopup(), 350);
      }
    });
  }

  // ---------- Legenda ----------
  function renderLegend() {
    const c = cfg.COLORS, b = state.breaks;
    const adaKosong = state.grid.features.some((f) => priceOf(f) == null);
    const kosongRow = adaKosong ? `<li><i style="background:${cfg.NODATA_COLOR || '#cfd6dd'}"></i>Tidak ada data</li>` : '';
    if (!b.length) {
      $('#legend').innerHTML = `<h4>Harga / m² &middot; ${cfg.TYPE_LABELS[state.tipe]} ${state.tahun}</h4><ul>${kosongRow}</ul>`;
      return;
    }
    const rows = c.map((col, i) => {
      let label;
      if (i === 0) label = `&lt; ${fmtJt(b[0])}`;
      else if (i === c.length - 1) label = `&ge; ${fmtJt(b[i - 1])}`;
      else label = `${fmtJt(b[i - 1])} &ndash; ${fmtJt(b[i])}`;
      return `<li><i style="background:${col}"></i>${label}</li>`;
    }).join('') + kosongRow;
    let html = `<h4>Harga / m² &middot; ${cfg.TYPE_LABELS[state.tipe]} ${state.tahun}</h4><ul>${rows}</ul>`;
    if (map.hasLayer(listingLayer)) {
      html += `<h4 style="margin-top:.5rem">Titik listing</h4><ul>` +
        Object.entries(cfg.TYPE_LABELS).map(([k, v]) =>
          `<li><i class="dot" style="background:${cfg.TYPE_COLORS[k]}"></i>${v}</li>`).join('') + '</ul>';
    }
    const dem = rasterLayers.dem;
    if (dem && map.hasLayer(dem) && dem.meta.legenda) {
      const lg = dem.meta.legenda;
      html += `<h4 style="margin-top:.5rem">Elevasi (${esc(lg.satuan)})</h4>
        <div class="ramp" style="background:linear-gradient(90deg,${lg.warna.join(',')})"></div>
        <div class="ramp-labels"><span>${lg.min}</span><span>${lg.max}</span></div>`;
    }
    $('#legend').innerHTML = html;
  }

  // ---------- Panel info ----------
  function renderInfo(f) {
    const p = f.properties;
    const vals = state.years.map((y) => priceOf(f, state.tipe, y));
    const max = Math.max(...valid(vals), 1);
    const spark = vals.map((v, i) =>
      `<span class="${state.years[i] === state.tahun ? 'is-on' : ''}" style="height:${v == null ? 2 : (v / max) * 100}%" title="${state.years[i]}: ${fmtJt(v)}"></span>`
    ).join('');
    $('#info').innerHTML = `
      <h4>Sel ${esc(p.id)} &middot; Zona ${esc(p.zona)}</h4>
      <dl>
        <dt>Harga / m²</dt><dd>${fmtJt(priceOf(f))}</dd>
        <dt>Rumah</dt><dd>${fmtJt(priceOf(f, 'rumah'))}</dd>
        <dt>Ruko</dt><dd>${fmtJt(priceOf(f, 'ruko'))}</dd>
        <dt>Kavling</dt><dd>${fmtJt(priceOf(f, 'kavling'))}</dd>
        <dt>Listing</dt><dd>${p.jumlah_listing}</dd>
      </dl>
      <div class="spark" aria-label="Tren ${state.years[0]}–${state.years.at(-1)}">${spark}</div>
      <p class="muted small" style="margin:.25rem 0 0">Tren ${state.years[0]}&ndash;${state.years.at(-1)}</p>`;
  }

  // ======================================================
  // KPI & INSIGHT
  // ======================================================
  function zoneStats(tipe = state.tipe, tahun = state.tahun) {
    const z = {};
    state.grid.features.forEach((f) => {
      (z[f.properties.zona] ||= []).push(priceOf(f, tipe, tahun));
    });
    return Object.entries(z)
      .map(([zona, arr]) => ({ zona, avg: mean(arr), n: valid(arr).length }))
      .filter((z) => z.avg != null)
      .sort((a, b) => b.avg - a.avg);
  }

  function renderKPI() {
    const vals = state.grid.features.map((f) => priceOf(f));
    const avg = mean(vals);
    $('#kpi-avg').textContent = fmtJt(avg);
    $('#kpi-avg-hint').textContent = `${cfg.TYPE_LABELS[state.tipe]}, tahun ${state.tahun}`;
    $('#kpi-median').textContent = fmtJt(median(vals));

    const idx = state.years.indexOf(state.tahun);
    if (idx > 0) {
      const prev = mean(state.grid.features.map((f) => priceOf(f, state.tipe, state.tahun - 1)));
      const g = avg != null && prev ? avg / prev - 1 : null;
      if (g == null) { $('#kpi-yoy').textContent = '–'; $('#kpi-yoy-hint').textContent = 'data tahun lalu tidak lengkap'; }
      else $('#kpi-yoy').innerHTML = `<span class="${g >= 0 ? 'up' : 'down'}">${fmtPct(g)}</span>`;
      if (g != null) $('#kpi-yoy-hint').textContent = `dibanding ${state.tahun - 1}`;
    } else {
      $('#kpi-yoy').textContent = '–';
      $('#kpi-yoy-hint').textContent = 'tahun awal data';
    }
    const zs = zoneStats();
    $('#kpi-top').textContent = zs.length ? zs[0].zona : '–';
    $('#kpi-top-hint').textContent = zs.length ? `rata-rata ${fmtJt(zs[0].avg)} / m²` : 'belum ada data';
  }

  function renderInsights() {
    const zs = zoneStats();
    if (!zs.length) {
      $('#insight-list').innerHTML = `<li><span>Belum ada data harga untuk ${cfg.TYPE_LABELS[state.tipe].toLowerCase()} tahun ${state.tahun}.</span></li>`;
      return;
    }
    const top = zs[0], low = zs.at(-1);
    const first = state.years[0], last = state.years.at(-1);
    const growth = Object.keys(cfg.TYPE_LABELS).map((t) => {
      const a = mean(state.grid.features.map((f) => priceOf(f, t, first)));
      const b = mean(state.grid.features.map((f) => priceOf(f, t, last)));
      return { t, g: a && b != null ? b / a - 1 : null };
    }).filter((x) => x.g != null).sort((a, b) => b.g - a.g);

    const items = [
      `Zona <strong>${top.zona}</strong> menjadi yang termahal untuk ${cfg.TYPE_LABELS[state.tipe].toLowerCase()} pada ${state.tahun}, rata-rata ${fmtJt(top.avg)} per m².`,
      `Selisih zona termahal dan termurah (${low.zona}) mencapai <strong>${(top.avg / low.avg).toLocaleString('id-ID', { maximumFractionDigits: 1 })}x</strong>.`,
      growth.length && first !== last ? `Sepanjang ${first}&ndash;${last}, kenaikan rata-rata tertinggi ada pada <strong>${cfg.TYPE_LABELS[growth[0].t]}</strong> (${fmtPct(growth[0].g)}).` : null,
      `Ada ${state.grid.features.length} sel grid dan ${state.listings.length} titik listing dalam area studi.`,
    ].filter(Boolean);
    $('#insight-list').innerHTML = items.map((t) => `<li><span>${t}</span></li>`).join('');
  }

  // ======================================================
  // GRAFIK
  // ======================================================
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.color = '#4a5868';
  let chartZona, chartTren;

  function renderChartZona() {
    const zs = zoneStats();
    const data = {
      labels: zs.map((z) => z.zona),
      datasets: [{
        label: 'Rata-rata harga / m²',
        data: zs.map((z) => z.avg),
        backgroundColor: zs.map((z) => colorFor(z.avg)),
        borderColor: '#14202e22', borderWidth: 1, borderRadius: 6,
      }],
    };
    if (chartZona) { chartZona.data = data; chartZona.update(); return; }
    chartZona = new Chart($('#chart-zona'), {
      type: 'bar', data,
      options: {
        indexAxis: 'y', maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => fmtJt(c.raw) + ' / m²' } } },
        scales: { x: { ticks: { callback: (v) => (v / 1e6) + ' jt' }, grid: { color: '#eef2f6' } }, y: { grid: { display: false } } },
      },
    });
  }

  function renderChartTren() {
    const datasets = Object.keys(cfg.TYPE_LABELS).map((t) => ({
      label: cfg.TYPE_LABELS[t],
      data: state.years.map((y) => mean(state.grid.features.map((f) => priceOf(f, t, y)))),
      borderColor: cfg.TYPE_COLORS[t], backgroundColor: cfg.TYPE_COLORS[t],
      tension: 0.3, pointRadius: 4, pointHoverRadius: 6, borderWidth: t === state.tipe ? 3.5 : 2,
    }));
    if (chartTren) { chartTren.data.datasets = datasets; chartTren.update(); return; }
    chartTren = new Chart($('#chart-tren'), {
      type: 'line',
      data: { labels: state.years, datasets },
      options: {
        maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtJt(c.raw)}` } }, legend: { position: 'bottom' } },
        scales: { y: { ticks: { callback: (v) => (v / 1e6) + ' jt' }, grid: { color: '#eef2f6' } }, x: { grid: { display: false } } },
      },
    });
  }

  // ======================================================
  // TABEL
  // ======================================================
  const tbl = { q: '', tipe: '', zona: '', sortKey: 'harga_m2', sortDir: -1, page: 0, size: 10, rows: [] };

  function filterRows() {
    const q = tbl.q.toLowerCase();
    tbl.rows = state.listings.filter((d) =>
      (!tbl.tipe || d.tipe === tbl.tipe) &&
      (!tbl.zona || d.zona === tbl.zona) &&
      (!q || `${d.id} ${d.nama} ${d.zona}`.toLowerCase().includes(q))
    ).sort((a, b) => {
      const x = a[tbl.sortKey], y = b[tbl.sortKey];
      return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y))) * tbl.sortDir;
    });
  }

  function renderTable() {
    filterRows();
    const pages = Math.max(1, Math.ceil(tbl.rows.length / tbl.size));
    tbl.page = Math.min(tbl.page, pages - 1);
    const slice = tbl.rows.slice(tbl.page * tbl.size, (tbl.page + 1) * tbl.size);
    $('#tbl tbody').innerHTML = slice.map((d) => `
      <tr data-id="${esc(d.id)}" tabindex="0">
        <td>${esc(d.id)}</td>
        <td>${esc(d.nama)}</td>
        <td><span class="badge badge--${d.tipe}">${cfg.TYPE_LABELS[d.tipe]}</span></td>
        <td>${esc(d.zona)}</td>
        <td class="num">${d.tahun}</td>
        <td class="num">${d.luas_tanah.toLocaleString('id-ID')}</td>
        <td class="num">${fmtJt(d.harga_m2)}</td>
        <td class="num">${fmtM(d.harga_total)}</td>
      </tr>`).join('') || `<tr><td colspan="8" class="muted">Tidak ada data yang cocok.</td></tr>`;
    const from = tbl.rows.length ? tbl.page * tbl.size + 1 : 0;
    $('#tbl-info').textContent = `Menampilkan ${from}–${tbl.page * tbl.size + slice.length} dari ${tbl.rows.length} listing`;
    $('#pg-prev').disabled = tbl.page === 0;
    $('#pg-next').disabled = tbl.page >= pages - 1;
    document.querySelectorAll('#tbl th').forEach((th) => {
      th.setAttribute('aria-sort', th.dataset.key === tbl.sortKey ? (tbl.sortDir > 0 ? 'ascending' : 'descending') : 'none');
    });
  }

  function downloadCSV() {
    filterRows();
    const cols = ['id', 'nama', 'tipe', 'zona', 'tahun', 'lat', 'lng', 'luas_tanah', 'luas_bangunan', 'harga_m2', 'harga_total'];
    const csv = [cols.join(',')].concat(
      tbl.rows.map((r) => cols.map((c) => `"${String(r[c]).replace(/"/g, '""')}"`).join(','))
    ).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'listing-harga-properti.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // ======================================================
  // MODEL 3D (model-viewer)
  // ======================================================
  const mv = $('#mv');

  const NA = '<dd class="na">belum diisi</dd>';
  const dd = (v, suffix = '') => (v === null || v === undefined || v === '') ? NA : `<dd>${esc(v)}${suffix}</dd>`;

  function loadModel(id) {
    const m = state.models.find((x) => x.id === id) || state.models[0];
    if (!m) return;
    state.activeModel = m;
    $('#mv-select').value = m.id;
    $('#mv-title').textContent = m.nama;
    $('#mv-desc').textContent = m.deskripsi || '';

    // hapus hotspot lama, pasang yang baru
    mv.querySelectorAll('.hotspot').forEach((h) => h.remove());
    (m.hotspots || []).forEach((h, i) => {
      const b = document.createElement('button');
      b.className = 'hotspot'; b.slot = `hotspot-${i}`;
      b.dataset.position = h.posisi; b.dataset.normal = h.normal || '0m 1m 0m';
      b.dataset.visibilityAttribute = 'visible';
      b.innerHTML = `${i + 1}<span class="hotspot__label">${esc(h.label)}</span>`;
      b.setAttribute('aria-label', h.label);
      mv.appendChild(b);
    });

    if (m.poster) mv.poster = m.poster; else mv.removeAttribute('poster');
    mv.src = m.file;
    renderSpecs(m, null);
  }

  function renderSpecs(m, dim) {
    const a = m.akuisisi || {};
    $('#mv-specs').innerHTML = `
      <dt>ID</dt><dd>${esc(m.id)}</dd>
      <dt>Jenis</dt><dd>${esc(cfg.TYPE_LABELS[m.tipe] || m.tipe || '-')}</dd>
      <dt>Dimensi model</dt>${dim ? `<dd>${dim.x.toFixed(1)} × ${dim.z.toFixed(1)} × ${dim.y.toFixed(1)} m</dd>` : NA}
      <dt>Software</dt>${dd(a.software)}
      <dt>Tanggal akuisisi</dt>${dd(a.tanggal)}
      <dt>Wahana / drone</dt>${dd(a.wahana)}
      <dt>Jumlah foto</dt>${dd(a.jumlah_foto)}
      <dt>GSD</dt>${dd(a.gsd_cm, ' cm/px')}
      <dt>Jumlah face</dt>${dd(a.jumlah_face != null ? Number(a.jumlah_face).toLocaleString('id-ID') : null)}
      <dt>Koordinat</dt><dd>${m.lat.toFixed(5)}, ${m.lng.toFixed(5)}</dd>`;
  }

  function bindModelViewer() {
    const sel = $('#mv-select');
    sel.innerHTML = state.models.map((m) => `<option value="${esc(m.id)}">${esc(m.nama)}</option>`).join('');
    sel.addEventListener('change', () => loadModel(sel.value));

    mv.addEventListener('progress', (e) => {
      const bar = mv.querySelector('.m3d__progress span');
      bar.style.width = (e.detail.totalProgress * 100) + '%';
      bar.style.opacity = e.detail.totalProgress >= 1 ? 0 : 1;
    });
    mv.addEventListener('load', () => {
      // Dimensi bounding box (meter, bila model Metashape sudah diskalakan dengan GCP/marker)
      try { renderSpecs(state.activeModel, mv.getDimensions()); } catch (_) { /* abaikan */ }
    });
    mv.addEventListener('error', () => {
      $('#mv-desc').textContent = 'Model gagal dimuat. Periksa path file .glb di data/models.json.';
    });

    const rot = $('#mv-rotate');
    rot.addEventListener('click', () => {
      const on = rot.getAttribute('aria-pressed') !== 'true';
      rot.setAttribute('aria-pressed', String(on));
      mv.autoRotate = on;
    });
    const hs = $('#mv-hotspot');
    hs.addEventListener('click', () => {
      const on = hs.getAttribute('aria-pressed') !== 'true';
      hs.setAttribute('aria-pressed', String(on));
      mv.classList.toggle('hide-hotspots', !on);
    });
    $('#mv-reset').addEventListener('click', () => {
      mv.cameraOrbit = '35deg 70deg auto'; mv.cameraTarget = 'auto auto auto'; mv.fieldOfView = 'auto';
      mv.jumpCameraToGoal();
    });
    $('#mv-exposure').addEventListener('input', (e) => { mv.exposure = +e.target.value; });
    $('#mv-full').addEventListener('click', () => {
      const stage = $('.m3d__stage');
      document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen?.();
    });
    $('#mv-locate').addEventListener('click', () => {
      const m = state.activeModel; if (!m) return;
      if (rasterLayers.ortho && !map.hasLayer(rasterLayers.ortho)) { rasterLayers.ortho.addTo(map); $('#ctl-ortho').checked = true; }
      document.getElementById('peta').scrollIntoView({ behavior: 'smooth' });
      map.setView([m.lat, m.lng], 19);
    });

    // tombol "Buka model 3D" di popup peta
    map.on('popupopen', (e) => {
      const btn = e.popup.getElement().querySelector('[data-open-model]');
      if (btn) btn.addEventListener('click', () => {
        loadModel(btn.dataset.openModel);
        document.getElementById('model3d').scrollIntoView({ behavior: 'smooth' });
      });
    });

    loadModel(state.models[0]?.id);
  }

  // ======================================================
  // UPDATE GLOBAL
  // ======================================================
  function refresh() {
    state.breaks = quantileBreaks(state.grid.features.map((f) => priceOf(f)), cfg.COLORS.length);
    gridLayer.setStyle(styleCell);
    renderLegend();
    renderKPI();
    renderInsights();
    renderChartZona();
    renderChartTren();
    $('#out-tahun').textContent = state.tahun;
  }

  // ---------- Event ----------
  function bindEvents() {
    // Navbar mobile
    const toggle = $('.nav__toggle'), menu = $('#nav-menu');
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      menu.classList.toggle('is-open', !open);
    });
    menu.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => {
      toggle.setAttribute('aria-expanded', 'false'); menu.classList.remove('is-open');
    }));

    // Highlight menu sesuai section yang terlihat
    const links = [...menu.querySelectorAll('a')];
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) links.forEach((l) => l.classList.toggle('is-active', l.getAttribute('href') === '#' + e.target.id));
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    ['latar', 'peta', 'model3d', 'insight', 'tren', 'data', 'metodologi', 'penutup', 'tentang'].forEach((id) => { const el = document.getElementById(id); if (el) io.observe(el); });

    // Jenis properti (segmented)
    const segBtns = document.querySelectorAll('#ctl-tipe button');
    segBtns.forEach((b) => b.addEventListener('click', () => {
      segBtns.forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      state.tipe = b.dataset.value;
      refresh();
    }));

    // Tahun
    const yr = $('#ctl-tahun');
    yr.addEventListener('input', () => { state.tahun = +yr.value; refresh(); });

    // Animasi tahun
    let timer = null;
    const playBtn = $('#btn-play');
    playBtn.addEventListener('click', () => {
      if (timer) { stop(); return; }
      playBtn.setAttribute('aria-pressed', 'true');
      playBtn.querySelector('span').textContent = 'Hentikan';
      state.tahun = state.years[0]; yr.value = state.tahun; refresh();
      timer = setInterval(() => {
        const i = state.years.indexOf(state.tahun);
        if (i >= state.years.length - 1) { stop(); return; }
        state.tahun = state.years[i + 1]; yr.value = state.tahun; refresh();
      }, 1100);
    });
    function stop() {
      clearInterval(timer); timer = null;
      playBtn.setAttribute('aria-pressed', 'false');
      playBtn.querySelector('span').textContent = 'Putar animasi';
    }

    // Lapisan
    $('#ctl-grid').addEventListener('change', (e) => {
      e.target.checked ? gridLayer.addTo(map) : map.removeLayer(gridLayer);
    });
    $('#ctl-listing').addEventListener('change', (e) => {
      e.target.checked ? listingLayer.addTo(map) : map.removeLayer(listingLayer);
      renderLegend();
    });
    $('#ctl-model').addEventListener('change', (e) => {
      e.target.checked ? modelLayer.addTo(map) : map.removeLayer(modelLayer);
    });
    ['ortho', 'dem'].forEach((k) => {
      const cb = $(`#ctl-${k}`);
      if (!rasterLayers[k]) { cb.disabled = true; cb.parentElement.title = 'Belum ada data'; return; }
      cb.addEventListener('change', () => {
        if (cb.checked) {
          rasterLayers[k].addTo(map);
          if (!map.getBounds().intersects(rasterLayers[k].getBounds ? rasterLayers[k].getBounds() : rasterBounds())) {
            map.fitBounds(rasterBounds(), { maxZoom: 19 });
          }
        } else map.removeLayer(rasterLayers[k]);
        renderLegend();
      });
    });
    $('#btn-zoom-aoi').addEventListener('click', () => {
      const b = rasterBounds(); if (b) map.fitBounds(b, { maxZoom: 19 });
    });
    // Tombol "Tampilkan di peta" di teks penjelasan: nyalakan lapisan lalu gulir ke peta
    const nyalakan = (id) => {
      const cb = $(`#${id}`);
      if (cb && !cb.disabled && !cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change')); }
    };
    document.querySelectorAll('[data-peta]').forEach((btn) => btn.addEventListener('click', () => {
      const aksi = btn.dataset.peta;
      nyalakan(`ctl-${aksi}`);
      if (aksi === 'ortho' || aksi === 'dem') $('#btn-zoom-aoi').click();
      if (aksi === 'grid' || aksi === 'listing') map.setView(cfg.MAP_CENTER, cfg.MAP_ZOOM);
      document.getElementById('peta').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }));
    $('#ctl-basemap').addEventListener('change', (e) => setBasemap(e.target.value));
    $('#ctl-opacity').addEventListener('input', (e) => {
      gridOpacity = +e.target.value; gridLayer.setStyle(styleCell);
    });

    // Tabel
    let deb;
    $('#tbl-search').addEventListener('input', (e) => {
      clearTimeout(deb);
      deb = setTimeout(() => { tbl.q = e.target.value; tbl.page = 0; renderTable(); }, 150);
    });
    $('#tbl-tipe').addEventListener('change', (e) => { tbl.tipe = e.target.value; tbl.page = 0; renderTable(); });
    $('#tbl-zona').addEventListener('change', (e) => { tbl.zona = e.target.value; tbl.page = 0; renderTable(); });
    document.querySelectorAll('#tbl th').forEach((th) => th.addEventListener('click', () => {
      const k = th.dataset.key;
      tbl.sortDir = tbl.sortKey === k ? -tbl.sortDir : -1;
      tbl.sortKey = k; renderTable();
    }));
    $('#pg-prev').addEventListener('click', () => { tbl.page--; renderTable(); });
    $('#pg-next').addEventListener('click', () => { tbl.page++; renderTable(); });
    const tbody = $('#tbl tbody');
    tbody.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) focusListing(tr.dataset.id); });
    tbody.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { const tr = e.target.closest('tr[data-id]'); if (tr) focusListing(tr.dataset.id); }
    });
    $('#btn-csv').addEventListener('click', downloadCSV);
  }

  // ======================================================
  // INIT
  // ======================================================
  async function init() {
    try {
      const [grid, listings] = await Promise.all([DataAPI.getGrid(), DataAPI.getListings()]);
      // Data Metashape bersifat opsional: kalau gagal dimuat, peta harga tetap jalan
      const [models, rasters] = await Promise.all([
        DataAPI.getModels().catch(() => ({ data: [] })),
        DataAPI.getRasters().catch(() => ({ data: [] })),
      ]);
      state.models = models.data;
      state.rasters = rasters.data;
      state.grid = grid;
      state.listings = listings.data;
      state.years = grid.meta.tahun;
      state.tahun = state.years.at(-1);

      const yr = $('#ctl-tahun');
      yr.min = state.years[0]; yr.max = state.years.at(-1); yr.value = state.tahun;
      $('#ticks-tahun').innerHTML = state.years.map((y) => `<span>${y}</span>`).join('');
      const zonas = [...new Set(state.listings.map((d) => d.zona))].sort();
      $('#tbl-zona').insertAdjacentHTML('beforeend', zonas.map((z) => `<option>${esc(z)}</option>`).join(''));

      buildGridLayer();
      buildListingLayer();
      buildRasterLayers();
      buildModelLayer();
      bindEvents();
      if (state.models.length) bindModelViewer();
      else document.getElementById('model3d').hidden = true;
      refresh();
      renderTable();
    } catch (err) {
      console.error(err);
      $('#map').innerHTML = `<div style="padding:2rem" class="muted">Data gagal dimuat. Jika membuka file langsung (file://), jalankan lewat server lokal, misalnya <code>npx serve frontend</code>.<br><small>${esc(err.message)}</small></div>`;
    }
  }

  init();
})();
