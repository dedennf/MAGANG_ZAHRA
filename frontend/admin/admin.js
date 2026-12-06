/* =========================================================
   GeoProperti – panel admin
   ========================================================= */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TIPE = { rumah: 'Rumah', ruko: 'Ruko', kavling: 'Kavling' };
  const CENTER = [-6.274, 106.72];
  /** URL data disimpan relatif ke akar web, halaman admin ada di /admin/ */
  const abs = (u) => (!u ? '' : /^(https?:)?\/\//.test(u) || u.startsWith('/') ? u : '/' + u);
  const fmtRp = (v) => v == null ? '-' : 'Rp ' + Math.round(v).toLocaleString('id-ID');
  const fmtJt = (v) => v == null ? '-' : 'Rp ' + (v / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';

  // ---------------- API ----------------
  async function api(method, url, body) {
    const res = await fetch('/api/admin' + url, {
      method,
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'fetch', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : null;
    if (res.status === 401 && url !== '/login' && url !== '/me') { showLogin(); throw new Error('Sesi berakhir, silakan login lagi.'); }
    if (!res.ok) throw new Error(data?.error || `Gagal (${res.status})`);
    return data;
  }
  /**
   * Unggah file dua langkah: minta izin ke server (dapat URL tujuan), lalu kirim file
   * langsung ke penyimpanan (Supabase Storage saat online, API lokal saat di laptop).
   * Hasil: { path, url } untuk dikirim saat menyimpan data.
   */
  async function uploadFile(file, kind, onProgress) {
    const t = await api('POST', '/uploads', { kind, name: file.name, size: file.size, type: file.type });
    await new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open(t.upload.method || 'PUT', t.upload.url);
      x.withCredentials = !!t.upload.sameOrigin;
      Object.entries(t.upload.headers || {}).forEach(([k, v]) => x.setRequestHeader(k, v));
      if (onProgress) x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      x.onload = () => {
        if (x.status >= 200 && x.status < 300) return resolve();
        let d = null; try { d = JSON.parse(x.responseText); } catch { /* kosong */ }
        if (x.status === 401) showLogin();
        const why = d?.error || d?.message || `status ${x.status}`;
        reject(new Error(/exceeded|too large|maximum allowed size/i.test(why) ? 'File terlalu besar untuk penyimpanan online (batas paket gratis Supabase 50 MB per file).' : `Gagal mengunggah: ${why}`));
      };
      x.onerror = () => reject(new Error('Koneksi terputus saat mengunggah.'));
      x.send(file);
    });
    return t;
  }

  function toast(msg, type = 'ok') {
    const t = document.createElement('div');
    t.className = `toast toast--${type}`; t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), type === 'err' ? 7000 : 3500);
  }
  const fail = (el) => (e) => { if (el) el.textContent = e.message; toast(e.message, 'err'); };
  const num = (v) => { const s = String(v ?? '').trim(); return s === '' ? null : s; };

  // ---------------- peta pemilih lokasi ----------------
  function baseTiles(map) {
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO', subdomains: 'abcd', maxZoom: 20,
    }).addTo(map);
  }
  function makePicker(el, onPick) {
    const map = L.map(el, { scrollWheelZoom: true }).setView(CENTER, 14);
    baseTiles(map);
    const marker = L.marker(CENTER, { draggable: true });
    const set = (lat, lng, pan = true) => {
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) { map.removeLayer(marker); return; }
      marker.setLatLng([lat, lng]).addTo(map);
      if (pan) map.setView([lat, lng], Math.max(map.getZoom(), 16));
    };
    map.on('click', (e) => { set(e.latlng.lat, e.latlng.lng, false); onPick(e.latlng.lat, e.latlng.lng); });
    marker.on('dragend', () => { const p = marker.getLatLng(); onPick(p.lat, p.lng); });
    return { map, set, refresh: () => setTimeout(() => map.invalidateSize(), 60) };
  }
  function bindLatLng(form, picker) {
    const upd = () => picker.set(parseFloat(form.lat.value), parseFloat(form.lng.value));
    form.lat.addEventListener('change', upd); form.lng.addEventListener('change', upd);
    return upd;
  }
  const r6 = (v) => Math.round(v * 1e6) / 1e6;

  // =======================================================
  // LOGIN
  // =======================================================
  function showLogin() {
    $('#view-app').hidden = true; $('#view-nobackend').hidden = true; $('#view-login').hidden = false;
    $('#form-login').username.focus();
  }
  async function showApp(user) {
    $('#view-login').hidden = true; $('#view-app').hidden = false;
    $('#akun-user').textContent = user;
    await loadIdentity();
    openTab(location.hash.slice(1) || 'identitas');
  }

  $('#form-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    $('#login-error').textContent = '';
    try {
      const r = await api('POST', '/login', { username: f.username.value.trim(), password: f.password.value });
      f.password.value = '';
      showApp(r.user);
    } catch (err) { $('#login-error').textContent = err.message; }
  });
  $('#btn-logout').addEventListener('click', async () => {
    await api('POST', '/logout').catch(() => {});
    showLogin();
  });

  // =======================================================
  // TAB
  // =======================================================
  const loaders = {};
  function openTab(name) {
    if (!$(`[data-panel="${name}"]`)) name = 'identitas';
    $$('.side__nav button').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === name));
    $$('.tab').forEach((t) => { t.hidden = t.dataset.panel !== name; });
    history.replaceState(null, '', '#' + name);
    loaders[name]?.();
  }
  $$('.side__nav button').forEach((b) => b.addEventListener('click', () => openTab(b.dataset.tab)));

  // =======================================================
  // IDENTITAS
  // =======================================================
  async function loadIdentity() {
    const id = await api('GET', '/identity');
    const f = $('#form-identitas');
    Object.entries(id).forEach(([k, v]) => { if (f[k]) f[k].value = v ?? ''; });
    setPreview('logo_kampus', id.logo_kampus);
    setPreview('foto', id.foto);
    $('#side-logo').src = abs(id.logo_kampus) || '../assets/logo/logo-upi.png';
  }
  function setPreview(field, url) {
    const img = $(`#prev-${field}`);
    if (url) img.src = abs(url) + (url.startsWith('uploads/') ? '' : `?t=${Date.now()}`);
    else img.removeAttribute('src');
  }
  loaders.identitas = () => loadIdentity().catch(fail());

  $('#form-identitas').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    try { await api('PUT', '/identity', body); toast('Identitas disimpan.'); } catch (err) { fail()(err); }
  });
  $$('[data-upload]').forEach((inp) => inp.addEventListener('change', async () => {
    const file = inp.files[0]; if (!file) return;
    try {
      const t = await uploadFile(file, 'logo');
      const id = await api('POST', `/identity/${inp.dataset.upload}`, { url: t.url });
      setPreview(inp.dataset.upload, id[inp.dataset.upload]);
      if (inp.dataset.upload === 'logo_kampus') $('#side-logo').src = abs(id.logo_kampus);
      toast('Gambar diperbarui.');
    } catch (err) { fail()(err); }
    inp.value = '';
  }));
  $$('[data-reset]').forEach((b) => b.addEventListener('click', async () => {
    const field = b.dataset.reset;
    if (!confirm(field === 'foto' ? 'Hapus foto pembuat?' : 'Kembalikan ke logo bawaan?')) return;
    try {
      const id = await api('DELETE', `/identity/${field}`);
      setPreview(field, id[field]);
      if (field === 'logo_kampus') $('#side-logo').src = abs(id.logo_kampus);
      toast('Berhasil.');
    } catch (err) { fail()(err); }
  }));

  // =======================================================
  // LISTING
  // =======================================================
  const ls = { all: [], q: '', tipe: '', page: 0, size: 15, editing: null };

  async function loadListings() {
    ls.all = (await api('GET', '/listings')).data;
    $('#zona-list').innerHTML = [...new Set(ls.all.map((d) => d.zona).filter(Boolean))].sort().map((z) => `<option value="${esc(z)}">`).join('');
    renderListings();
  }
  loaders.listing = () => loadListings().catch(fail());

  function renderListings() {
    const q = ls.q.toLowerCase();
    const rows = ls.all.filter((d) => (!ls.tipe || d.tipe === ls.tipe) && (!q || `${d.id} ${d.nama} ${d.zona}`.toLowerCase().includes(q)));
    const pages = Math.max(1, Math.ceil(rows.length / ls.size));
    ls.page = Math.min(ls.page, pages - 1);
    const slice = rows.slice(ls.page * ls.size, (ls.page + 1) * ls.size);
    $('#ls-body').innerHTML = slice.map((d) => `
      <tr>
        <td>${esc(d.id)}</td><td>${esc(d.nama)}</td>
        <td><span class="badge badge--${esc(d.tipe)}">${TIPE[d.tipe] || esc(d.tipe)}</span></td>
        <td>${esc(d.zona || '-')}</td><td class="num">${d.tahun}</td>
        <td class="num">${Number(d.luas_tanah).toLocaleString('id-ID')}</td>
        <td class="num">${fmtJt(d.harga_m2)}</td><td class="num">${fmtRp(d.harga_total)}</td>
        <td><button class="icon-btn" data-edit="${esc(d.id)}">Ubah</button> <button class="icon-btn icon-btn--danger" data-del="${esc(d.id)}">Hapus</button></td>
      </tr>`).join('') || '<tr><td colspan="9" class="muted">Belum ada data.</td></tr>';
    $('#listing-count').textContent = `${ls.all.length} listing tersimpan`;
    $('#ls-info').textContent = `${rows.length ? ls.page * ls.size + 1 : 0}–${ls.page * ls.size + slice.length} dari ${rows.length}`;
    $('#ls-prev').disabled = ls.page === 0; $('#ls-next').disabled = ls.page >= pages - 1;
  }
  let deb;
  $('#ls-search').addEventListener('input', (e) => { clearTimeout(deb); deb = setTimeout(() => { ls.q = e.target.value; ls.page = 0; renderListings(); }, 150); });
  $('#ls-tipe').addEventListener('change', (e) => { ls.tipe = e.target.value; ls.page = 0; renderListings(); });
  $('#ls-prev').addEventListener('click', () => { ls.page--; renderListings(); });
  $('#ls-next').addEventListener('click', () => { ls.page++; renderListings(); });

  // dialog tambah/ubah
  const dlgL = $('#dlg-listing'), formL = $('#form-listing');
  let pickerL;
  function openListing(d) {
    ls.editing = d ? d.id : null;
    formL.reset();
    $('#listing-error').textContent = '';
    $('#listing-form-title').textContent = d ? `Ubah ${d.id}` : 'Tambah listing';
    formL.id.disabled = !!d;
    if (d) Object.entries(d).forEach(([k, v]) => { if (formL[k]) formL[k].value = v ?? ''; });
    else formL.tahun.value = new Date().getFullYear();
    dlgL.showModal();
    if (!pickerL) {
      pickerL = makePicker($('#listing-picker'), (lat, lng) => { formL.lat.value = r6(lat); formL.lng.value = r6(lng); });
      bindLatLng(formL, pickerL);
    }
    pickerL.refresh();
    setTimeout(() => pickerL.set(parseFloat(formL.lat.value), parseFloat(formL.lng.value)), 80);
  }
  $('#btn-add-listing').addEventListener('click', () => openListing(null));
  $('#ls-body').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (ed) openListing(ls.all.find((d) => d.id === ed.dataset.edit));
    if (del && confirm(`Hapus listing ${del.dataset.del}?`)) {
      try { await api('DELETE', `/listings/${encodeURIComponent(del.dataset.del)}`); toast('Listing dihapus.'); loadListings(); } catch (err) { fail()(err); }
    }
  });
  formL.addEventListener('submit', async (e) => {
    if (e.submitter?.value !== 'save') return;
    e.preventDefault();
    const body = Object.fromEntries(new FormData(formL));
    try {
      if (ls.editing) await api('PUT', `/listings/${encodeURIComponent(ls.editing)}`, body);
      else await api('POST', '/listings', body);
      dlgL.close(); toast('Listing disimpan.'); loadListings();
    } catch (err) { $('#listing-error').textContent = err.message; }
  });

  // import CSV
  const dlgI = $('#dlg-import'), formI = $('#form-import');
  $('#btn-import').addEventListener('click', () => { formI.reset(); $('#import-error').textContent = ''; dlgI.showModal(); });
  $('#dl-template').addEventListener('click', (e) => {
    e.preventDefault();
    const csv = 'id,nama,tipe,tahun,zona,lat,lng,luas_tanah,luas_bangunan,harga_m2,harga_total\nLS-001,Contoh rumah,rumah,2025,Pusat,-6.2725,106.7215,120,150,,2400000000\n';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = 'template-listing.csv'; a.click();
  });
  formI.addEventListener('submit', async (e) => {
    if (e.submitter?.value !== 'go') return;
    e.preventDefault();
    const mode = formI.mode.value;
    const file = formI.file.files[0];
    if (!file) { $('#import-error').textContent = 'Pilih file CSV dulu.'; return; }
    if (mode === 'replace' && !confirm('Semua listing lama akan dihapus dan diganti isi file ini. Lanjutkan?')) return;
    try {
      const t = await uploadFile(file, 'csv');
      const r = await api('POST', '/listings/import', { path: t.path, mode });
      dlgI.close(); toast(`${r.jumlah} baris berhasil diimport.`); loadListings();
    } catch (err) { $('#import-error').textContent = err.message; }
  });

  // =======================================================
  // GRID
  // =======================================================
  let gridUrl;
  async function loadGrid() {
    const g = await fetch('/api/grid', { cache: 'no-store' }).then((r) => r.json());
    const th = g.meta?.tahun || [];
    $('#grid-stats').innerHTML = `
      <dt>Jumlah sel</dt><dd>${g.features.length}</dd>
      <dt>Tahun</dt><dd>${th.length ? `${th[0]}–${th.at(-1)} (${th.length} tahun)` : '-'}</dd>
      <dt>Jenis</dt><dd>${(g.meta?.tipe || []).map((t) => TIPE[t] || t).join(', ')}</dd>
      <dt>Diperbarui</dt><dd>${esc(g.meta?.diperbarui || g.meta?.dibuat || '-')}</dd>
      <dt>Sumber</dt><dd>${esc(g.meta?.sumber || '-')}</dd>`;
    if (gridUrl) URL.revokeObjectURL(gridUrl);
    gridUrl = URL.createObjectURL(new Blob([JSON.stringify(g)], { type: 'application/geo+json' }));
    $('#grid-download').href = gridUrl;
  }
  loaders.grid = () => loadGrid().catch(fail());
  $('#form-grid').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!confirm('Grid lama akan diganti seluruhnya. Lanjutkan?')) return;
    try {
      const file = e.target.file.files[0];
      if (!file) throw new Error('Pilih file GeoJSON dulu.');
      const t = await uploadFile(file, 'geojson');
      const r = await api('PUT', '/grid', { path: t.path });
      toast(`Grid diganti: ${r.jumlah} sel, tahun ${r.tahun.join(', ')}.`); e.target.reset(); loadGrid();
    } catch (err) { fail()(err); }
  });
  // seret-lepas file ke kotak unggah
  $$('.drop').forEach((d) => {
    d.addEventListener('dragover', (e) => { e.preventDefault(); d.classList.add('is-over'); });
    d.addEventListener('dragleave', () => d.classList.remove('is-over'));
    d.addEventListener('drop', (e) => { e.preventDefault(); d.classList.remove('is-over'); $('input', d).files = e.dataTransfer.files; });
  });

  // =======================================================
  // MODEL 3D
  // =======================================================
  const mdl = { all: [], editing: null, hotspots: [], picking: false, localUrl: null };
  const formM = $('#form-model'), mv = $('#mv-admin');
  let pickerM;

  async function loadModels() {
    mdl.all = (await fetch('/api/models', { cache: 'no-store' }).then((r) => r.json())).data;
    $('#model-list').innerHTML = mdl.all.map((m) => `
      <article class="item">
        <div class="item__thumb">${m.poster ? `<img src="${esc(abs(m.poster))}" alt="">` : `<model-viewer src="${esc(abs(m.file))}" camera-orbit="35deg 70deg auto" interaction-prompt="none" disable-zoom disable-pan environment-image="neutral"></model-viewer>`}</div>
        <div class="item__body"><h3>${esc(m.nama)}</h3><p>${esc(m.id)} &middot; ${TIPE[m.tipe] || '-'} &middot; ${(m.hotspots || []).length} label</p></div>
        <div class="item__actions"><button class="icon-btn" data-edit-model="${esc(m.id)}">Ubah</button></div>
      </article>`).join('') || '<div class="empty">Belum ada model 3D. Klik "+ Tambah model".</div>';
  }
  loaders.model = () => loadModels().catch(fail());

  function openModel(m) {
    mdl.editing = m ? m.id : null;
    mdl.hotspots = m ? structuredClone(m.hotspots || []) : [];
    setPicking(false);
    formM.reset();
    $('#model-error').textContent = '';
    $('#model-form-title').textContent = m ? `Ubah ${m.nama}` : 'Tambah model';
    $('#btn-del-model').hidden = !m;
    formM.id.disabled = !!m;
    $('#model-file-note').textContent = m ? '(kosongkan bila tidak diganti)' : '(wajib)';
    if (m) {
      ['id', 'nama', 'tipe', 'deskripsi', 'lat', 'lng'].forEach((k) => { formM[k].value = m[k] ?? ''; });
      const ak = m.akuisisi || {};
      ['tanggal', 'wahana', 'jumlah_foto', 'gsd_cm', 'jumlah_face', 'software'].forEach((k) => { formM['ak_' + k].value = ak[k] ?? ''; });
    } else {
      formM.lat.value = CENTER[0]; formM.lng.value = CENTER[1]; formM.ak_software.value = 'Agisoft Metashape';
    }
    setModelSrc(m ? abs(m.file) : '');
    renderHotspots();
    formM.hidden = false;
    if (!pickerM) {
      pickerM = makePicker($('#model-picker'), (lat, lng) => { formM.lat.value = r6(lat); formM.lng.value = r6(lng); });
      bindLatLng(formM, pickerM);
    }
    pickerM.refresh();
    setTimeout(() => pickerM.set(parseFloat(formM.lat.value), parseFloat(formM.lng.value)), 80);
    formM.scrollIntoView({ behavior: 'smooth' });
  }
  function setModelSrc(src) {
    if (mdl.localUrl && src !== mdl.localUrl) { URL.revokeObjectURL(mdl.localUrl); mdl.localUrl = null; }
    if (src) mv.src = src; else mv.removeAttribute('src');
    $('#mv-hint').textContent = src ? '' : 'Pilih file .glb untuk melihat pratinjau.';
  }
  formM.file.addEventListener('change', () => {
    const f = formM.file.files[0]; if (!f) return;
    const u = URL.createObjectURL(f); setModelSrc(u); mdl.localUrl = u;
  });

  // ---- label (hotspot) ----
  function renderHotspots() {
    $$('.hotspot', mv).forEach((h) => h.remove());
    mdl.hotspots.forEach((h, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'hotspot'; b.slot = `hotspot-${i}`;
      b.dataset.position = h.posisi; b.dataset.normal = h.normal || '0m 1m 0m';
      b.textContent = i + 1; b.title = h.label;
      mv.appendChild(b);
    });
    $('#hs-list').innerHTML = mdl.hotspots.map((h, i) => `
      <li><div class="hs-row">
        <input value="${esc(h.label)}" data-hs-label="${i}" placeholder="Nama label" maxlength="80" aria-label="Nama label ${i + 1}" />
        <button type="button" class="icon-btn icon-btn--danger" data-hs-del="${i}">Hapus</button>
        <small>posisi ${esc(h.posisi)}</small>
      </div></li>`).join('') || '<li class="muted" style="list-style:none;margin-left:-1.4rem">Belum ada label.</li>';
  }
  function setPicking(on) {
    mdl.picking = on;
    $('#btn-add-hotspot').setAttribute('aria-pressed', String(on));
    $('#btn-add-hotspot').textContent = on ? 'Klik bagian model... (batal)' : '+ Tambah label dengan klik model';
    $('.mv-box').classList.toggle('is-picking', on);
  }
  $('#btn-add-hotspot').addEventListener('click', () => {
    if (!mv.src) return toast('Pilih file model dulu.', 'err');
    setPicking(!mdl.picking);
  });
  mv.addEventListener('click', (e) => {
    if (!mdl.picking) return;
    // model-viewer 4.x menerima koordinat layar (clientX/clientY)
    const hit = mv.positionAndNormalFromPoint(e.clientX, e.clientY);
    if (!hit) return toast('Klik tepat di permukaan model.', 'err');
    const v = (p) => `${p.x.toFixed(3)}m ${p.y.toFixed(3)}m ${p.z.toFixed(3)}m`;
    mdl.hotspots.push({ label: `Label ${mdl.hotspots.length + 1}`, posisi: v(hit.position), normal: v(hit.normal) });
    setPicking(false);
    renderHotspots();
    $(`[data-hs-label="${mdl.hotspots.length - 1}"]`).select();
  });
  $('#hs-list').addEventListener('input', (e) => {
    const i = e.target.dataset.hsLabel;
    if (i != null) { mdl.hotspots[i].label = e.target.value; const b = $(`[slot="hotspot-${i}"]`, mv); if (b) b.title = e.target.value; }
  });
  $('#hs-list').addEventListener('click', (e) => {
    const i = e.target.dataset.hsDel;
    if (i != null) { mdl.hotspots.splice(Number(i), 1); renderHotspots(); }
  });

  $('#btn-add-model').addEventListener('click', () => openModel(null));
  $('#model-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-model]');
    if (b) openModel(mdl.all.find((m) => m.id === b.dataset.editModel));
  });
  formM.addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#model-error').textContent = '';
    const f = formM;
    if (!mdl.editing && !f.file.files[0]) { $('#model-error').textContent = 'File model (.glb) wajib diunggah.'; return; }
    const data = {
      id: f.id.value.trim() || undefined, nama: f.nama.value, tipe: f.tipe.value, deskripsi: f.deskripsi.value,
      lat: num(f.lat.value), lng: num(f.lng.value),
      akuisisi: Object.fromEntries(['tanggal', 'wahana', 'jumlah_foto', 'gsd_cm', 'jumlah_face', 'software'].map((k) => [k, num(f['ak_' + k].value)])),
      hotspots: mdl.hotspots,
    };
    const bar = $('#model-progress'); bar.hidden = false;
    const prog = (p) => { $('span', bar).style.width = p * 100 + '%'; };
    try {
      const cur = mdl.all.find((m) => m.id === mdl.editing);
      data.file = f.file.files[0] ? (await uploadFile(f.file.files[0], 'model', prog)).url : cur?.file;
      data.poster = f.poster.files[0] ? (await uploadFile(f.poster.files[0], 'poster')).url : (cur?.poster || null);
      const url = mdl.editing ? `/models/${encodeURIComponent(mdl.editing)}` : '/models';
      const saved = await api(mdl.editing ? 'PUT' : 'POST', url, data);
      toast('Model disimpan.');
      await loadModels();
      openModel(saved);
    } catch (err) { $('#model-error').textContent = err.message; toast(err.message, 'err'); }
    finally { bar.hidden = true; $('span', bar).style.width = 0; }
  });
  $('#btn-del-model').addEventListener('click', async () => {
    if (!confirm('Hapus model ini beserta filenya?')) return;
    try { await api('DELETE', `/models/${encodeURIComponent(mdl.editing)}`); formM.hidden = true; toast('Model dihapus.'); loadModels(); } catch (err) { fail()(err); }
  });

  // =======================================================
  // FOTO UDARA (raster)
  // =======================================================
  const rs = { all: [], editing: null, drawing: false, firstCorner: null, converted: null, converting: null, previewUrl: null };
  const formR = $('#form-raster');
  let mapR, rectR, overlayR;

  async function loadRasters() {
    rs.all = (await fetch('/api/rasters', { cache: 'no-store' }).then((r) => r.json())).data;
    $('#raster-list').innerHTML = rs.all.map((r) => `
      <article class="item">
        <div class="item__thumb">${r.format === 'image' ? `<img src="${esc(abs(r.url))}" alt="">` : '<span>Tile {z}/{x}/{y}</span>'}</div>
        <div class="item__body"><h3>${esc(r.nama)}</h3><p>${r.jenis === 'ortho' ? 'Ortomosaik' : 'DEM'} &middot; ${r.format === 'image' ? 'gambar' : 'tile'}${r.tanggal ? ' &middot; ' + esc(r.tanggal) : ''}</p></div>
        <div class="item__actions"><button class="icon-btn" data-edit-raster="${esc(r.id)}">Ubah</button></div>
      </article>`).join('') || '<div class="empty">Belum ada lapisan foto udara.</div>';
  }
  loaders.raster = () => loadRasters().catch(fail());

  function boundsFromForm() {
    const v = ['s', 'w', 'n', 'e'].map((k) => parseFloat(formR[k].value));
    return v.every(Number.isFinite) && v[0] < v[2] && v[1] < v[3] ? [[v[0], v[1]], [v[2], v[3]]] : null;
  }
  function drawBounds() {
    const b = boundsFromForm();
    if (rectR) { mapR.removeLayer(rectR); rectR = null; }
    if (overlayR) { mapR.removeLayer(overlayR); overlayR = null; }
    if (!b) return;
    const raw = formR.file.files[0];
    const local = rs.previewUrl || (raw && !window.FotoUdara?.isTiff(raw) ? URL.createObjectURL(raw) : null);
    const cur = rs.all.find((r) => r.id === rs.editing);
    const imgUrl = local || (cur?.format === 'image' && formR.format.value === 'image' ? abs(cur.url) : null);
    if (imgUrl) overlayR = L.imageOverlay(imgUrl, b, { opacity: 0.85 }).addTo(mapR);
    rectR = L.rectangle(b, { color: '#0f6b5c', weight: 2, fill: false, dashArray: '6 4' }).addTo(mapR);
  }
  function syncVisibility() {
    const fmt = formR.format.value, jenis = formR.jenis.value;
    $$('[data-show]', formR).forEach((el) => { el.hidden = el.dataset.show !== fmt; });
    $$('[data-show-jenis]', formR).forEach((el) => { el.hidden = el.dataset.showJenis !== jenis; });
  }
  function setDrawing(on) {
    rs.drawing = on; rs.firstCorner = null;
    $('#btn-draw-bounds').setAttribute('aria-pressed', String(on));
    $('#btn-draw-bounds').textContent = on ? 'Klik pojok pertama...' : 'Gambar batas di peta';
    $('#raster-picker').classList.toggle('is-drawing', on);
  }

  function openRaster(r) {
    rs.editing = r ? r.id : null;
    formR.reset(); setDrawing(false); resetTiff();
    $('#raster-error').textContent = '';
    $('#raster-form-title').textContent = r ? `Ubah ${r.nama}` : 'Tambah lapisan';
    $('#btn-del-raster').hidden = !r;
    $('#raster-file-note').textContent = r?.format === 'image' ? '(kosongkan bila tidak diganti)' : '';
    if (r) {
      ['jenis', 'nama', 'tanggal', 'format', 'max_zoom'].forEach((k) => { formR[k].value = r[k] ?? ''; });
      if (r.format === 'tiles') formR.url.value = r.url;
      formR.tms.checked = !!r.tms;
      [[formR.s, r.bounds[0][0]], [formR.w, r.bounds[0][1]], [formR.n, r.bounds[1][0]], [formR.e, r.bounds[1][1]]].forEach(([el, v]) => { el.value = v; });
      if (r.legenda) { formR.lg_min.value = r.legenda.min; formR.lg_max.value = r.legenda.max; formR.lg_satuan.value = r.legenda.satuan; }
    }
    syncVisibility();
    formR.hidden = false;
    if (!mapR) {
      mapR = L.map('raster-picker').setView(CENTER, 15);
      baseTiles(mapR);
      mapR.on('click', (e) => {
        if (!rs.drawing) return;
        if (!rs.firstCorner) { rs.firstCorner = e.latlng; $('#btn-draw-bounds').textContent = 'Klik pojok seberangnya...'; return; }
        const a = rs.firstCorner, b = e.latlng;
        formR.s.value = r6(Math.min(a.lat, b.lat)); formR.n.value = r6(Math.max(a.lat, b.lat));
        formR.w.value = r6(Math.min(a.lng, b.lng)); formR.e.value = r6(Math.max(a.lng, b.lng));
        setDrawing(false); drawBounds();
      });
    }
    setTimeout(() => {
      mapR.invalidateSize(); drawBounds();
      const b = boundsFromForm(); if (b) mapR.fitBounds(b, { padding: [20, 20] });
    }, 80);
    formR.scrollIntoView({ behavior: 'smooth' });
  }
  ['s', 'w', 'n', 'e'].forEach((k) => formR[k].addEventListener('change', drawBounds));
  // ---------- GeoTIFF: baca di browser, isi batas otomatis, ubah jadi WebP ----------
  function resetTiff() {
    if (rs.previewUrl) URL.revokeObjectURL(rs.previewUrl);
    rs.converted = null; rs.converting = null; rs.previewUrl = null;
    const box = $('#raster-tiff'); box.hidden = true; box.className = 'f f--wide tiff-status'; box.textContent = '';
  }
  function tiffStatus(html, kind = '') {
    const box = $('#raster-tiff'); box.hidden = false;
    box.className = `f f--wide tiff-status${kind ? ` tiff-status--${kind}` : ''}`; box.innerHTML = html;
  }
  async function convertTiff(file) {
    const FU = window.FotoUdara;
    tiffStatus('Membaca GeoTIFF...', 'busy');
    const res = await FU.read(file, { onStatus: (t) => tiffStatus(esc(t), 'busy') });
    const blob = await FU.toBlob(res);
    const ext = blob.type === 'image/webp' ? 'webp' : 'png';
    rs.converted = new File([blob], file.name.replace(/\.tiff?$/i, '') + '.' + ext, { type: blob.type });
    rs.previewUrl = URL.createObjectURL(blob);
    const [[s, w], [n, e]] = res.bounds;
    formR.s.value = s; formR.w.value = w; formR.n.value = n; formR.e.value = e;
    formR.jenis.value = res.jenis;
    if (!formR.nama.value) formR.nama.value = file.name.replace(/\.tiff?$/i, '').replace(/[_-]+/g, ' ');
    if (res.legenda) { formR.lg_min.value = res.legenda.min; formR.lg_max.value = res.legenda.max; formR.lg_satuan.value = res.legenda.satuan; }
    syncVisibility();
    const i = res.info, mb = (x) => (x / 1048576).toLocaleString('id-ID', { maximumFractionDigits: 1 });
    tiffStatus(`<b>GeoTIFF terbaca.</b> ${res.jenis === 'dem' ? 'DEM (elevasi)' : 'Ortomosaik'} · ${esc(i.crs)} · ${i.asli[0].toLocaleString('id-ID')} x ${i.asli[1].toLocaleString('id-ID')} piksel${i.resolusi_m ? ` · resolusi ${String(i.resolusi_m).replace('.', ',')} m/piksel` : ''}.<br>
      Disimpan sebagai ${ext.toUpperCase()} ${res.width.toLocaleString('id-ID')} x ${res.height.toLocaleString('id-ID')} piksel (${mb(blob.size)} MB, dari ${mb(file.size)} MB). Batas koordinat sudah terisi.`, 'ok');
    drawBounds();
    const b = boundsFromForm(); if (b) mapR.fitBounds(b, { padding: [20, 20] });
  }
  formR.file.addEventListener('change', () => {
    resetTiff();
    const file = formR.file.files[0];
    if (file && window.FotoUdara?.isTiff(file)) {
      rs.converting = convertTiff(file).catch((err) => {
        rs.converted = null;
        tiffStatus(`<b>GeoTIFF belum bisa dipakai.</b> ${esc(err.message)}`, 'err');
        throw err;
      });
      rs.converting.catch(() => {});
    }
    drawBounds();
  });
  formR.format.addEventListener('change', () => { syncVisibility(); drawBounds(); });
  formR.jenis.addEventListener('change', syncVisibility);
  $('#btn-draw-bounds').addEventListener('click', () => setDrawing(!rs.drawing));
  $('#btn-add-raster').addEventListener('click', () => openRaster(null));
  $('#raster-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-raster]');
    if (b) openRaster(rs.all.find((r) => r.id === b.dataset.editRaster));
  });
  formR.addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#raster-error').textContent = '';
    const f = formR;
    const cur = rs.all.find((r) => r.id === rs.editing);
    if (rs.converting) {
      try { await rs.converting; } catch { $('#raster-error').textContent = 'File GeoTIFF belum bisa dipakai. Lihat keterangan di bawah kolom file.'; return; }
    }
    if (f.format.value === 'image' && !f.file.files[0] && !(cur && cur.format === 'image')) {
      $('#raster-error').textContent = 'Unggah file gambar dulu.'; return;
    }
    const data = {
      jenis: f.jenis.value, nama: f.nama.value, tanggal: num(f.tanggal.value), format: f.format.value,
      url: f.format.value === 'tiles' ? f.url.value.trim() : undefined,
      tms: f.tms.checked, max_zoom: num(f.max_zoom.value),
      bounds: [[num(f.s.value), num(f.w.value)], [num(f.n.value), num(f.e.value)]],
      legenda: { min: num(f.lg_min.value), max: num(f.lg_max.value), satuan: f.lg_satuan.value },
    };
    const bar = $('#raster-progress'); bar.hidden = false;
    try {
      if (f.format.value === 'image' && f.file.files[0]) {
        data.file_url = (await uploadFile(rs.converted || f.file.files[0], 'raster', (p) => { $('span', bar).style.width = p * 100 + '%'; })).url;
      }
      const url = rs.editing ? `/rasters/${encodeURIComponent(rs.editing)}` : '/rasters';
      const saved = await api(rs.editing ? 'PUT' : 'POST', url, data);
      toast('Lapisan disimpan.');
      await loadRasters();
      openRaster(saved);
    } catch (err) { $('#raster-error').textContent = err.message; toast(err.message, 'err'); }
    finally { bar.hidden = true; $('span', bar).style.width = 0; }
  });
  $('#btn-del-raster').addEventListener('click', async () => {
    if (!confirm('Hapus lapisan ini beserta filenya?')) return;
    try { await api('DELETE', `/rasters/${encodeURIComponent(rs.editing)}`); formR.hidden = true; toast('Lapisan dihapus.'); loadRasters(); } catch (err) { fail()(err); }
  });

  $$('[data-close-editor]').forEach((b) => b.addEventListener('click', () => { b.closest('form').hidden = true; setPicking(false); setDrawing(false); }));

  // =======================================================
  // VAZZA: lokasi, wilayah, dan fasilitas publik
  // =======================================================
  const KAT_LABEL = { transportasi: 'Transportasi', pendidikan: 'Pendidikan', kesehatan: 'Kesehatan', ibadah: 'Ibadah', belanja: 'Belanja', layanan: 'Layanan publik', ruang: 'Ruang terbuka', keuangan: 'Bank & ATM', spbu: 'SPBU' };
  const SUMBER_LABEL = { osm: 'OSM', survei: 'Survei', brosur: 'Brosur' };
  const vz = { set: null, all: [], q: '', kat: '', filter: '', page: 0, size: 20, editing: null, pusat: null };
  const formV = $('#form-vazza');
  let pickerV;
  const jarakM = (a, b) => {
    const r = Math.PI / 180, x = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
    return 2 * 6371008.8 * Math.asin(Math.sqrt(x));
  };
  const fmtM = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} km`);
  const fmtTglId = (t) => { const d = new Date(`${t}T00:00:00`); return Number.isNaN(+d) ? t : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }); };

  function osmStatus(meta) {
    $('#osm-status').innerHTML = meta
      ? `Data OSM terakhir diambil <b>${esc(fmtTglId(meta.diambil))}</b>, ${Number(meta.jumlah).toLocaleString('id-ID')} titik dalam radius ${(meta.radius_m / 1000).toLocaleString('id-ID')} km${meta.server ? ` (${esc(meta.server)})` : ''}.`
      : 'Data OSM belum pernah diambil.';
  }
  async function loadVazza() {
    const d = await api('GET', '/vazza');
    vz.set = d.pengaturan; vz.all = d.fasilitas;
    vz.pusat = [d.pengaturan.pusat.lat, d.pengaturan.pusat.lng];
    const s = d.pengaturan, w = s.wilayah || {}, g = s.demografi || {};
    const val = { nama: s.nama, lat: s.pusat.lat, lng: s.pusat.lng, kota: w.kota, kecamatan: w.kecamatan, kelurahan: w.kelurahan, sumber_wilayah: w.sumber,
      penduduk: g.penduduk != null ? Number(g.penduduk).toLocaleString('id-ID') : '', kepadatan: g.kepadatan != null ? Number(g.kepadatan).toLocaleString('id-ID') : '',
      usia_produktif: g.usia_produktif, tahun: g.tahun, sumber_demografi: g.sumber, radius_osm: s.radius_osm };
    Object.entries(val).forEach(([k, v]) => { formV[k].value = v ?? ''; });
    if (!pickerV) {
      pickerV = makePicker($('#vazza-picker'), (lat, lng) => { formV.lat.value = r6(lat); formV.lng.value = r6(lng); });
      bindLatLng(formV, pickerV);
    }
    pickerV.refresh();
    setTimeout(() => pickerV.set(s.pusat.lat, s.pusat.lng), 80);
    $('#fs-kat').innerHTML = '<option value="">Semua kategori</option>' + d.kategori.map((k) => `<option value="${k}">${KAT_LABEL[k] || k}</option>`).join('');
    $('#fs-kat').value = vz.kat;
    $('#form-fs').kategori.innerHTML = d.kategori.map((k) => `<option value="${k}">${KAT_LABEL[k] || k}</option>`).join('');
    $('#fs-tipe-list').innerHTML = [...new Set(vz.all.map((f) => f.type))].sort().map((t) => `<option value="${esc(t)}">`).join('');
    osmStatus(d.osm);
    renderFs();
  }
  loaders.vazza = () => loadVazza().catch(fail($('#vazza-error')));

  formV.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(formV));
    $('#vazza-error').textContent = '';
    try {
      await api('PUT', '/vazza', {
        nama: f.nama, pusat: { lat: f.lat, lng: f.lng }, radius_osm: f.radius_osm,
        wilayah: { kota: f.kota, kecamatan: f.kecamatan, kelurahan: f.kelurahan, sumber: f.sumber_wilayah },
        demografi: { penduduk: f.penduduk, kepadatan: f.kepadatan, usia_produktif: f.usia_produktif, tahun: f.tahun, sumber: f.sumber_demografi },
      });
      toast('Lokasi dan wilayah disimpan.');
      loadVazza();
    } catch (err) { $('#vazza-error').textContent = err.message; }
  });

  function renderFs() {
    const q = vz.q.toLowerCase();
    const cek = {
      osm: (f) => f.sumber === 'osm', survei: (f) => f.sumber === 'survei', 'tanpa-nama': (f) => /tanpa nama di OSM/.test(f.nama),
      'belum-cek': (f) => !f.terverifikasi, sembunyi: (f) => !f.tampil,
    }[vz.filter] || (() => true);
    const rows = vz.all.filter((f) => (!vz.kat || f.cat === vz.kat) && cek(f) && (!q || `${f.nama} ${f.type}`.toLowerCase().includes(q)));
    const pages = Math.max(1, Math.ceil(rows.length / vz.size));
    vz.page = Math.min(vz.page, pages - 1);
    const slice = rows.slice(vz.page * vz.size, (vz.page + 1) * vz.size);
    $('#fs-body').innerHTML = slice.map((f) => `
      <tr class="${f.tampil ? '' : 'is-muted'}">
        <td>${esc(f.nama)}${f.disunting ? ' <span class="badge">disunting</span>' : ''}</td>
        <td>${esc(KAT_LABEL[f.cat] || f.cat)}<br><span class="muted small">${esc(f.type)}</span></td>
        <td><span class="badge badge--${esc(f.sumber)}">${SUMBER_LABEL[f.sumber] || esc(f.sumber)}</span></td>
        <td class="num">${vz.pusat ? fmtM(jarakM(vz.pusat, [f.lat, f.lng])) : '-'}</td>
        <td>${f.tampil ? '' : '<span class="badge badge--off">disembunyikan</span> '}${f.terverifikasi ? '<span class="badge badge--ok">terverifikasi</span>' : '<span class="muted small">belum dicek</span>'}</td>
        <td><button class="icon-btn" data-edit="${esc(f.id)}">Ubah</button> <button class="icon-btn" data-toggle="${esc(f.id)}">${f.tampil ? 'Sembunyikan' : 'Tampilkan'}</button>${f.sumber === 'osm' ? '' : ` <button class="icon-btn icon-btn--danger" data-del="${esc(f.id)}">Hapus</button>`}</td>
      </tr>`).join('') || '<tr><td colspan="6" class="muted">Tidak ada fasilitas yang cocok.</td></tr>';
    const tampil = vz.all.filter((f) => f.tampil).length, survei = vz.all.filter((f) => f.sumber === 'survei').length;
    $('#fs-count').textContent = `${vz.all.length.toLocaleString('id-ID')} fasilitas, ${tampil.toLocaleString('id-ID')} tampil di peta, ${survei.toLocaleString('id-ID')} hasil survei`;
    $('#fs-info').textContent = `${rows.length ? vz.page * vz.size + 1 : 0}–${vz.page * vz.size + slice.length} dari ${rows.length}`;
    $('#fs-prev').disabled = vz.page === 0; $('#fs-next').disabled = vz.page >= pages - 1;
  }
  let debF;
  $('#fs-search').addEventListener('input', (e) => { clearTimeout(debF); debF = setTimeout(() => { vz.q = e.target.value; vz.page = 0; renderFs(); }, 150); });
  $('#fs-kat').addEventListener('change', (e) => { vz.kat = e.target.value; vz.page = 0; renderFs(); });
  $('#fs-filter').addEventListener('change', (e) => { vz.filter = e.target.value; vz.page = 0; renderFs(); });
  $('#fs-prev').addEventListener('click', () => { vz.page--; renderFs(); });
  $('#fs-next').addEventListener('click', () => { vz.page++; renderFs(); });

  const dlgF = $('#dlg-fs'), formF = $('#form-fs');
  let pickerF;
  const bodyOf = (f, patch = {}) => ({ kategori: f.cat, tipe: f.type, nama: f.nama, lat: f.lat, lng: f.lng, catatan: f.catatan, tampil: f.tampil, terverifikasi: f.terverifikasi, ...patch });
  function openFs(f) {
    vz.editing = f ? f.id : null;
    formF.reset();
    $('#fs-error').textContent = '';
    $('#fs-form-title').textContent = f ? 'Ubah fasilitas' : 'Tambah hasil survei';
    const note = $('#fs-osm-note');
    note.hidden = !(f && f.sumber === 'osm');
    if (f && f.sumber === 'osm') {
      note.innerHTML = `Titik ini dari OpenStreetMap (<a href="https://www.openstreetmap.org/${esc(f.osm)}" target="_blank" rel="noopener">${esc(f.osm)}</a>). Setelah diubah di sini, titik ini tidak lagi ditimpa saat "Perbarui dari OSM".`;
    }
    if (f) {
      Object.entries(bodyOf(f)).forEach(([k, v]) => { if (!formF[k]) return; if (formF[k].type === 'checkbox') formF[k].checked = !!v; else formF[k].value = v ?? ''; });
      if (/tanpa nama di OSM/.test(f.nama)) formF.nama.value = '';
    } else if (vz.pusat) { formF.lat.value = vz.pusat[0]; formF.lng.value = vz.pusat[1]; }
    dlgF.showModal();
    if (!pickerF) {
      pickerF = makePicker($('#fs-picker'), (lat, lng) => { formF.lat.value = r6(lat); formF.lng.value = r6(lng); });
      bindLatLng(formF, pickerF);
    }
    pickerF.refresh();
    setTimeout(() => pickerF.set(parseFloat(formF.lat.value), parseFloat(formF.lng.value)), 80);
  }
  $('#btn-add-fs').addEventListener('click', () => openFs(null));
  $('#fs-body').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-edit]'), tg = e.target.closest('[data-toggle]'), del = e.target.closest('[data-del]');
    const find = (id) => vz.all.find((f) => f.id === id);
    try {
      if (ed) openFs(find(ed.dataset.edit));
      if (tg) {
        const f = find(tg.dataset.toggle);
        await api('PUT', `/vazza/fasilitas/${encodeURIComponent(f.id)}`, bodyOf(f, { tampil: !f.tampil }));
        toast(f.tampil ? `${f.nama} disembunyikan dari peta.` : `${f.nama} tampil lagi di peta.`);
        loadVazza();
      }
      if (del && confirm(`Hapus ${find(del.dataset.del).nama}?`)) {
        await api('DELETE', `/vazza/fasilitas/${encodeURIComponent(del.dataset.del)}`);
        toast('Fasilitas dihapus.'); loadVazza();
      }
    } catch (err) { fail()(err); }
  });
  formF.addEventListener('submit', async (e) => {
    if (e.submitter?.value !== 'save') return;
    e.preventDefault();
    const f = Object.fromEntries(new FormData(formF));
    const body = { ...f, tampil: formF.tampil.checked, terverifikasi: formF.terverifikasi.checked };
    try {
      if (vz.editing) await api('PUT', `/vazza/fasilitas/${encodeURIComponent(vz.editing)}`, body);
      else await api('POST', '/vazza/fasilitas', body);
      dlgF.close(); toast('Fasilitas disimpan.'); loadVazza();
    } catch (err) { $('#fs-error').textContent = err.message; }
  });

  $('#btn-osm').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!confirm('Ambil ulang fasilitas dari OpenStreetMap di sekitar titik pusat? Titik yang sudah kamu ubah dan hasil survei tidak akan ditimpa. Proses ini bisa sampai satu menit.')) return;
    btn.disabled = true;
    $('#osm-status').innerHTML = '<span class="osm-status--busy">Mengambil data dari OpenStreetMap, tunggu sebentar...</span>';
    try {
      const r = await api('POST', '/vazza/osm');
      toast(`OSM: ${r.jumlah} titik, ${r.diperbarui} diperbarui, ${r.dihapus} dihapus, ${r.dipertahankan} suntingan dipertahankan.`);
      await loadVazza();
    } catch (err) {
      $('#osm-status').innerHTML = `<span class="osm-status--err">${esc(err.message)}</span>`;
      toast(err.message, 'err');
    } finally { btn.disabled = false; }
  });

  // =======================================================
  // KONTEN ARTIKEL
  // =======================================================
  /** Bidang yang bisa diedit. type: check | line | text | paras | rows | lines */
  const KF = [
    { sec: 'Status' },
    { k: 'draft', type: 'check', label: 'Tampilkan label "teks contoh, menunggu finalisasi" di web' },
    { sec: '01 Latar belakang' },
    { k: 'latar.lead', type: 'text', label: 'Kalimat pembuka di bawah judul' },
    { k: 'latar.paragraf', type: 'paras', label: 'Paragraf', rows: 12 },
    { k: 'latar.data_properti', type: 'rows', cols: ['label', 'isi'], label: 'Kotak "Isi data per properti"', hint: 'Satu baris satu item. Format: Label | Isi' },
    { k: 'latar.manfaat', type: 'rows', cols: ['judul', 'isi'], label: 'Kartu "Siapa yang terbantu"', hint: 'Format: Judul | Penjelasan' },
    { sec: '02 Cara membaca tiap lapisan peta' },
    { k: 'peta.lapisan.grid.isi', type: 'text', label: 'Grid harga heksagon' },
    { k: 'peta.lapisan.grid.catatan', type: 'text', label: 'Catatan kecil di bawah penjelasan grid' },
    { k: 'peta.lapisan.listing.isi', type: 'text', label: 'Titik listing' },
    { k: 'peta.lapisan.ortho.isi', type: 'text', label: 'Ortomosaik' },
    { k: 'peta.lapisan.dem.isi', type: 'text', label: 'DEM atau elevasi' },
    { sec: '04 Analisis' },
    { k: 'analisis.lead', type: 'text', label: 'Kalimat pembuka di bawah judul' },
    { k: 'analisis.zona.paragraf', type: 'paras', label: 'A. Harga dan zona' },
    { k: 'analisis.akses.paragraf', type: 'paras', label: 'B. Harga dan akses transportasi', rows: 9 },
    { k: 'analisis.akses.grafik_judul', type: 'line', label: 'B. Judul grafik batang' },
    { k: 'analisis.akses.baris', type: 'rows', cols: ['label', 'nilai', 'persen'], label: 'B. Baris grafik', hint: 'Format: Label | Nilai yang ditulis | Panjang batang 0 sampai 100' },
    { k: 'analisis.akses.catatan', type: 'text', label: 'B. Catatan di bawah grafik' },
    { k: 'analisis.lahan.paragraf', type: 'paras', label: 'C. Harga dan kondisi permukaan lahan', rows: 9 },
    { k: 'analisis.lahan.ringkasan_judul', type: 'line', label: 'C. Judul kotak ringkasan' },
    { k: 'analisis.lahan.ringkasan', type: 'rows', cols: ['label', 'nilai'], label: 'C. Isi kotak ringkasan', hint: 'Format: Label | Nilai' },
    { sec: '08 Penutup' },
    { k: 'penutup.paragraf', type: 'paras', label: 'Paragraf penutup', rows: 9 },
    { k: 'penutup.referensi', type: 'lines', label: 'Referensi', rows: 8, hint: 'Satu referensi per baris. Tulis *teks* untuk huruf miring.' },
  ];
  const getP = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const setP = (o, path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= {}), o)[last] = v; };
  const toText = (f, v) => {
    if (f.type === 'paras') return (v || []).join('\n\n');
    if (f.type === 'lines') return (v || []).join('\n');
    if (f.type === 'rows') return (v || []).map((r) => f.cols.map((c) => r[c] ?? '').join(' | ')).join('\n');
    return v ?? '';
  };
  const fromText = (f, t) => {
    if (f.type === 'paras') return t.split(/\n\s*\n/).map((x) => x.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
    if (f.type === 'lines') return t.split('\n').map((x) => x.trim()).filter(Boolean);
    if (f.type === 'rows') {
      return t.split('\n').map((x) => x.trim()).filter(Boolean).map((line) => {
        const parts = line.split('|').map((x) => x.trim());
        return Object.fromEntries(f.cols.map((c, i) => [c, c === 'persen' ? Number(String(parts[i] || '0').replace(',', '.')) || 0 : (parts[i] || '')]));
      });
    }
    return t.trim();
  };

  const formK = $('#form-konten');
  function renderKontenForm(k) {
    $('#konten-fields').innerHTML = KF.map((f, i) => {
      if (f.sec) return `<h2 class="konten__sec">${esc(f.sec)}</h2>`;
      const v = getP(k, f.k);
      if (f.type === 'check') return `<label class="f check"><input type="checkbox" data-kf="${i}" ${v ? 'checked' : ''} /> ${esc(f.label)}</label>`;
      const hint = f.hint ? `<small class="muted">${esc(f.hint)}</small>` : (f.type === 'paras' ? '<small class="muted">Pisahkan paragraf dengan satu baris kosong. **tebal**, *miring*</small>' : '');
      const field = f.type === 'line'
        ? `<input data-kf="${i}" value="${esc(v)}" maxlength="300" />`
        : `<textarea data-kf="${i}" rows="${f.rows || (f.type === 'text' ? 3 : 6)}">${esc(toText(f, v))}</textarea>`;
      return `<label class="f f--wide"><span>${esc(f.label)}</span>${field}${hint}</label>`;
    }).join('');
  }
  async function loadKonten() { renderKontenForm(await api('GET', '/konten')); }
  loaders.konten = () => loadKonten().catch(fail());
  formK.addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = {};
    $$('[data-kf]', formK).forEach((el) => {
      const f = KF[el.dataset.kf];
      setP(out, f.k, f.type === 'check' ? el.checked : fromText(f, el.value));
    });
    try { renderKontenForm(await api('PUT', '/konten', out)); toast('Teks artikel disimpan.'); } catch (err) { fail()(err); }
  });
  $('#btn-konten-reset').addEventListener('click', () => { if (confirm('Batalkan perubahan yang belum disimpan?')) loadKonten().catch(fail()); });

  // =======================================================
  // AKUN
  // =======================================================
  $('#form-password').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.baru.value !== f.ulang.value) return toast('Ulangi password baru tidak sama.', 'err');
    try { await api('PUT', '/password', { lama: f.lama.value, baru: f.baru.value }); f.reset(); toast('Password diganti.'); } catch (err) { fail()(err); }
  });

  // =======================================================
  // MULAI
  // =======================================================
  (async function start() {
    const h = await fetch('/api/health', { cache: 'no-store' })
      .then(async (r) => ({ ok: r.ok, data: await r.json().catch(() => null) })).catch(() => ({ ok: false, data: null }));
    if (!h.ok) {
      if (h.data?.error) $('#nobackend-reason').textContent = h.data.error;
      $('#view-nobackend').hidden = false;
      return;
    }
    try { const me = await api('GET', '/me'); showApp(me.user); } catch { showLogin(); }
  })();
})();
