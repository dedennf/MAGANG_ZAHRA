/* =========================================================
   WebGIS Vazza Living: panel admin
   ========================================================= */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CENTER = [-6.257708, 106.684198]; // Vazza Living
  /** URL data disimpan relatif ke akar web, halaman admin ada di /admin/ */
  const abs = (u) => (!u ? '' : /^(https?:)?\/\//.test(u) || u.startsWith('/') ? u : '/' + u);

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
      if (onProgress) x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total, e.loaded, e.total);
      // tanpa batas waktu, unggahan yang macet terlihat seperti tombol yang tidak bereaksi
      x.timeout = Math.max(120000, (file.size / 1048576) * 20000); // minimal 2 menit, 20 detik per MB
      x.ontimeout = () => reject(new Error(`Unggahan terlalu lama dan dihentikan (${(file.size / 1048576).toFixed(1)} MB). Periksa koneksi internet, atau perkecil file model lalu coba lagi.`));
      x.onload = () => {
        if (x.status >= 200 && x.status < 300) return resolve();
        let d = null; try { d = JSON.parse(x.responseText); } catch { /* kosong */ }
        if (x.status === 401) showLogin();
        const why = d?.error || d?.message || `status ${x.status}`;
        reject(new Error(/exceeded|too large|maximum allowed size/i.test(why) ? 'File terlalu besar untuk penyimpanan online (batas paket gratis Supabase 50 MB per file).' : `Gagal mengunggah: ${why}`));
      };
      x.onerror = () => reject(new Error(file.size > 50 * 1048576
        ? `Unggahan ditolak penyimpanan online. File ${(file.size / 1048576).toFixed(1)} MB melebihi batas paket gratis Supabase 50 MB per file.`
        : 'Koneksi terputus saat mengunggah. Periksa internet lalu coba lagi.'));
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
  // Error tak terduga jangan sampai diam-diam: tampilkan sebagai pesan merah supaya tombol tidak terasa mati.
  window.addEventListener('error', (e) => { if (e.message) toast(`Terjadi kesalahan di halaman: ${e.message}`, 'err'); });
  window.addEventListener('unhandledrejection', (e) => { const m = e.reason?.message || String(e.reason || ''); if (m) toast(`Terjadi kesalahan: ${m}`, 'err'); });
  const fail = (el) => (e) => { if (el) el.textContent = e.message; toast(e.message, 'err'); };
  const num = (v) => { const s = String(v ?? '').trim(); return s === '' ? null : s; };

  // ---------------- peta pemilih lokasi ----------------
  function baseTiles(map) {
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors', maxNativeZoom: 19, maxZoom: 20,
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
    openTab(location.hash.slice(1) || 'vazza');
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
    if (!$(`[data-panel="${name}"]`)) name = 'vazza';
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
  // MODEL 3D
  // =======================================================
  const mdl = { all: [], editing: null, hotspots: [], picking: false, localUrl: null, kamera: null, cam: null, pilihPusat: false };
  const formM = $('#form-model'), mv = $('#mv-admin');
  let pickerM;

  async function loadModels() {
    mdl.all = (await fetch(`/api/models?segar=${Date.now()}`, { cache: 'no-store' }).then((r) => r.json())).data;
    $('#model-list').innerHTML = mdl.all.map((m) => `
      <article class="item">
        <div class="item__thumb">${m.poster ? `<img src="${esc(abs(m.poster))}" alt="">` : `<model-viewer src="${esc(abs(m.file))}" camera-orbit="35deg 70deg auto" interaction-prompt="none" disable-zoom disable-pan environment-image="neutral"></model-viewer>`}</div>
        <div class="item__body"><h3>${esc(m.nama)}</h3><p>${esc(m.id)} &middot; ${esc(m.tipe || '-')} &middot; ${(m.hotspots || []).length} label</p></div>
        <div class="item__actions"><button class="icon-btn" data-edit-model="${esc(m.id)}">Ubah</button></div>
      </article>`).join('') || '<div class="empty">Belum ada model 3D. Klik "+ Tambah model".</div>';
  }
  loaders.model = () => {
    loadModels().catch(fail());
    // saran isian "Tipe unit" dari daftar tipe di Konten WebGIS
    api('GET', '/vazza/konten').then((d) => { $('#unit-list').innerHTML = (d.konten.unit || []).map((u) => `<option value="${esc(u.nama)}">`).join(''); }).catch(() => {});
  };

  function openModel(m) {
    mdl.editing = m ? m.id : null;
    mdl.hotspots = m ? structuredClone(m.hotspots || []) : [];
    setPicking(false); setPilihPusat(false);
    formM.reset();
    mdl.siap = null; mdl.mengubah = false; mdl.giliran = (mdl.giliran || 0) + 1; if (mdl.worker) { mdl.worker.terminate(); mdl.worker = null; }
    konvStatus(''); $('#model-atas-f').hidden = true;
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
    renderHotspots(); aturCamDari(m && m.kamera ? m.kamera : null);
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
  // ---- file model: .glb langsung, atau .obj + .mtl + tekstur diubah dulu menjadi .glb ----
  const konvStatus = (html, err) => { const el = $('#model-konversi'); el.hidden = !html; el.innerHTML = html || ''; el.className = `f--wide small${err ? ' form-error' : ''}`; };
  /**
   * Ubah OBJ di Web Worker agar halaman tidak membeku (model Metashape bisa jutaan segitiga).
   * Kalau browser tidak mendukung worker, kembali diubah di halaman ini.
   */
  function konversiObj(fs, atasZ) {
    if (typeof Worker === 'undefined') {
      return (async () => {
        const gambar = {};
        for (const g of fs.gambar) gambar[g.name] = new Uint8Array(await g.arrayBuffer());
        const [obj, mtl] = await Promise.all([fs.obj[0].arrayBuffer(), fs.mtl[0] ? fs.mtl[0].text() : null]);
        return window.ObjKeGlb.konversi({ obj, mtl, gambar, atasZ });
      })();
    }
    return new Promise((resolve, reject) => {
      const w = new Worker('../js/obj-ke-glb-worker.js');
      mdl.worker = w;
      const selesai = () => { w.terminate(); if (mdl.worker === w) mdl.worker = null; };
      w.onmessage = (e) => { selesai(); e.data.ok ? resolve({ glb: e.data.glb, info: e.data.info }) : reject(new Error(e.data.message)); };
      w.onerror = (e) => { e.preventDefault(); selesai(); reject(new Error(e.message || 'Pengubah OBJ berhenti. Kemungkinan memori browser tidak cukup untuk model sebesar ini.')); };
      w.postMessage({ obj: fs.obj[0], mtl: fs.mtl[0] || null, gambar: fs.gambar, atasZ });
    });
  }
  async function siapkanModel() {
    mdl.siap = null;
    mdl.mengubah = false;
    if (mdl.worker) { mdl.worker.terminate(); mdl.worker = null; } // file diganti: hentikan konversi lama
    const giliran = (mdl.giliran = (mdl.giliran || 0) + 1);
    konvStatus('');
    const fs = window.ObjKeGlb.pilahFile(formM.file.files);
    $('#model-atas-f').hidden = !fs.obj.length;
    if (!formM.file.files.length) return;
    if (mdl.cam?.pusat) { mdl.cam.pusat = null; camBerubah(); } // file baru: titik pusat lama tidak berlaku, rotasi dan sudut tetap
    if (fs.glb) {
      mdl.siap = fs.glb;
      const u = URL.createObjectURL(fs.glb); setModelSrc(u); mdl.localUrl = u;
      const mbG = fs.glb.size / 1048576;
      konvStatus(`Siap diunggah: ${esc(fs.glb.name)}, file ${mbG >= 1 ? `${mbG.toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(fs.glb.size / 1024))} KB`}.`
        + (mbG > 50 ? '<br><b class="form-error">Ukuran lebih dari 50 MB, akan ditolak penyimpanan online (paket gratis Supabase). Kurangi jumlah segitiga di Metashape (Tools > Mesh > Decimate Mesh) atau perkecil tekstur, lalu ekspor ulang.</b>' : ''));
      return;
    }
    if (fs.obj.length !== 1) { konvStatus(fs.obj.length ? 'Pilih satu file .obj saja.' : 'Belum ada file .glb atau .obj di antara file yang dipilih.', true); return; }
    const mbObj = fs.obj[0].size / 1048576;
    konvStatus(`Mengubah OBJ (${mbObj.toLocaleString('id-ID', { maximumFractionDigits: 0 })} MB) menjadi GLB... Model besar bisa butuh hingga satu menit. Halaman tetap bisa dipakai, tunggu sampai muncul "Siap diunggah".`);
    mdl.mengubah = true;
    try {
      const { glb, info } = await konversiObj(fs, formM.atas.value === 'z');
      if (giliran !== mdl.giliran) return; // pengguna sudah memilih file lain
      mdl.mengubah = false;
      const nama = fs.obj[0].name.replace(/\.obj$/i, '') + '.glb';
      mdl.siap = new File([glb], nama, { type: 'model/gltf-binary' });
      const u = URL.createObjectURL(mdl.siap); setModelSrc(u); mdl.localUrl = u;
      const mb = glb.byteLength / 1048576;
      if (!formM.ak_jumlah_face.value) formM.ak_jumlah_face.value = info.segitiga;
      // koordinat UTM 48S (model bergeoreferensi): isi lokasi model otomatis
      let lokasi = '';
      const [px, py] = info.pusat;
      if (px > 100000 && px < 900000 && py > 8.9e6 && py < 1e7 && window.FotoUdara) {
        const [lat, lng] = window.FotoUdara.utmInverse(px, py, 48, true);
        if (Math.abs(lat - CENTER[0]) < 1 && Math.abs(lng - CENTER[1]) < 1) {
          formM.lat.value = r6(lat); formM.lng.value = r6(lng); pickerM && pickerM.set(lat, lng);
          lokasi = ' Lokasi diisi otomatis dari koordinat UTM 48S model.';
        }
      }
      const peringatan = [];
      if (!fs.mtl.length) peringatan.push('File .mtl tidak ikut dipilih, jadi tekstur tidak dipasang.');
      if (info.hilang.length) peringatan.push(`Tekstur belum ikut dipilih: ${info.hilang.map(esc).join(', ')}.`);
      if (mb > 50) peringatan.push('Ukuran lebih dari 50 MB, bisa ditolak penyimpanan online (paket gratis Supabase). Kurangi jumlah segitiga di Metashape (Tools > Mesh > Decimate Mesh) atau perkecil ukuran tekstur saat Build Texture, lalu ekspor ulang.');
      konvStatus(`Siap diunggah: ${esc(nama)}, ${info.segitiga.toLocaleString('id-ID')} segitiga, ${info.tekstur} tekstur, ukuran model ${info.ukuran.map((v) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })).join(' x ')} m, file ${mb >= 1 ? `${mb.toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(glb.byteLength / 1024))} KB`}.${lokasi}`
        + (peringatan.length ? `<br><b class="form-error">${peringatan.join(' ')}</b>` : ''));
    } catch (err) {
      if (giliran !== mdl.giliran) return;
      mdl.siap = null; mdl.mengubah = false;
      konvStatus(`OBJ belum bisa diubah: ${esc(err.message)}`, true);
    }
  }
  formM.file.addEventListener('change', siapkanModel);
  formM.atas.addEventListener('change', siapkanModel);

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
    if (on && mdl.pilihPusat) setPilihPusat(false);
    $('.mv-box').classList.toggle('is-picking', on || mdl.pilihPusat);
  }
  $('#btn-add-hotspot').addEventListener('click', () => {
    if (!mv.src) return toast('Pilih file model dulu.', 'err');
    setPicking(!mdl.picking);
  });
  // ---- kamera dan rotasi model: pusat sumbu, sudut awal, rotasi, putar otomatis ----
  // mdl.cam berisi angka (lihat js/kamera-model.js). mdl.kamera = null artinya semua otomatis.
  const KM = window.KameraModel;
  const camBawaan = () => KM.dariData(null);
  const camKontrol = (k) => $$(`[data-cam="${k}"], [data-cam-num="${k}"]`, formM);
  const nilaiCam = (k) => (k === 'rx' ? mdl.cam.rot[0] : k === 'ry' ? mdl.cam.rot[1] : k === 'rz' ? mdl.cam.rot[2] : mdl.cam[k]);
  /** Tulis angka mdl.cam ke slider dan kotak angka. Jarak/lensa otomatis memakai nilai pratinjau saat ini. */
  function tulisKontrol() {
    const o = mv.loaded ? mv.getCameraOrbit() : null;
    ['theta', 'phi', 'radius', 'fov', 'rx', 'ry', 'rz', 'putar'].forEach((k) => {
      let v = nilaiCam(k);
      if (v == null && o) v = k === 'radius' ? o.radius : mv.getFieldOfView();
      camKontrol(k).forEach((el) => { el.value = v == null ? '' : Number(v.toFixed(k === 'radius' ? 2 : 1)); });
    });
    $$('[data-cam-pusat]', formM).forEach((el, i) => { el.value = mdl.cam.pusat ? Number(mdl.cam.pusat[i].toFixed(3)) : ''; });
    const pz = mdl.cam.pusat;
    $('#cam-status').textContent = !mdl.kamera ? 'Otomatis: kamera berputar di tengah seluruh model, model tidak diputar.'
      : `Pusat sumbu ${pz ? pz.map((v) => v.toFixed(2)).join(', ') + ' m' : 'otomatis (tengah model)'}, rotasi model ${mdl.cam.rot.map((v) => `${Math.round(v)}°`).join(' / ')}, putar otomatis ${mdl.cam.putar}°/detik.`;
  }
  /** Terapkan mdl.cam ke pratinjau. */
  function terapkanKamera() {
    const v = KM.keViewer(mdl.cam);
    mv.orientation = v.orientasi;
    mv.cameraTarget = v.target;
    mv.cameraOrbit = v.orbit;
    mv.fieldOfView = v.fov;
    if (mv.loaded && (v.target.startsWith('auto') || mdl.cam.radius == null)) mv.updateFraming?.();
    mv.jumpCameraToGoal?.();
    tulisKontrol();
  }
  function aturCamDari(k) { mdl.cam = KM.dariData(k); mdl.kamera = k ? KM.keData(mdl.cam) : null; terapkanKamera(); }
  function camBerubah() { mdl.kamera = KM.keData(mdl.cam); terapkanKamera(); }
  // slider dan kotak angka saling mengikuti
  ['theta', 'phi', 'radius', 'fov', 'rx', 'ry', 'rz', 'putar'].forEach((k) => camKontrol(k).forEach((el) => el.addEventListener('input', () => {
    const v = parseFloat(el.value);
    if (!Number.isFinite(v)) return;
    if (k[0] === 'r' && k.length === 2) mdl.cam.rot[{ rx: 0, ry: 1, rz: 2 }[k]] = v; else mdl.cam[k] = v;
    // sudut kamera hanya tersimpan bersama jaraknya: ambil jarak pratinjau saat ini bila masih otomatis
    if ((k === 'theta' || k === 'phi') && mdl.cam.radius == null && mv.loaded) mdl.cam.radius = Number(mv.getCameraOrbit().radius.toFixed(2));
    camBerubah();
  })));
  $$('[data-cam-pusat]', formM).forEach((el) => el.addEventListener('input', () => {
    const p = $$('[data-cam-pusat]', formM).map((x) => parseFloat(x.value));
    if (p.every(Number.isFinite)) mdl.cam.pusat = p;
    else if ($$('[data-cam-pusat]', formM).every((x) => x.value === '')) mdl.cam.pusat = null;
    else return; // tunggu ketiga angka terisi
    camBerubah();
  }));
  // memutar atau memperbesar pratinjau dengan mouse/jari ikut mengubah angka sudut kamera
  mv.addEventListener('camera-change', (e) => {
    if (e.detail?.source !== 'user-interaction') return;
    const o = mv.getCameraOrbit();
    mdl.cam.theta = KM.normal180(o.theta * 180 / Math.PI);
    mdl.cam.phi = Number((o.phi * 180 / Math.PI).toFixed(1));
    mdl.cam.radius = Number(o.radius.toFixed(2));
    mdl.cam.fov = Number(mv.getFieldOfView().toFixed(1));
    mdl.kamera = KM.keData(mdl.cam);
    tulisKontrol();
  });
  mv.addEventListener('load', () => setTimeout(tulisKontrol, 60)); // isi jarak/lensa otomatis dari pratinjau
  function setPilihPusat(on) {
    mdl.pilihPusat = on;
    if (on) setPicking(false);
    $('#btn-cam-target').setAttribute('aria-pressed', String(on));
    $('#btn-cam-target').textContent = on ? 'Klik objek utama... (batal)' : 'Pilih pusat sumbu dengan klik model';
    $('.mv-box').classList.toggle('is-picking', on || mdl.picking);
  }
  $('#btn-cam-target').addEventListener('click', () => {
    if (!mv.src) return toast('Pilih file model dulu.', 'err');
    setPilihPusat(!mdl.pilihPusat);
  });
  $('#btn-cam-reset').addEventListener('click', () => { setPilihPusat(false); aturCamDari(null); });
  // fit: seluruh model terlihat pas di layar. Sudut putar dan rotasi model tetap, pusat sumbu kembali ke tengah model.
  $('#btn-cam-fit').addEventListener('click', async () => {
    if (!mv.src) return toast('Pilih file model dulu.', 'err');
    setPilihPusat(false);
    mdl.cam.pusat = null; mdl.cam.radius = null; mdl.cam.fov = null;
    camBerubah();
    await mv.updateFraming?.();
    mv.jumpCameraToGoal?.();
    setTimeout(tulisKontrol, 60);
  });
  mv.addEventListener('click', (e) => {
    if (!mdl.pilihPusat) return;
    const hit = mv.positionAndNormalFromPoint(e.clientX, e.clientY); // koordinat model
    if (!hit) return toast('Klik tepat di permukaan model.', 'err');
    const p = hit.position;
    mdl.cam.pusat = [p.x, p.y, p.z];
    setPilihPusat(false);
    camBerubah();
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
    if (mdl.mengubah) { $('#model-error').textContent = 'File OBJ masih diubah menjadi GLB. Tunggu sampai keterangan di bawah pilihan file menulis "Siap diunggah", lalu klik Simpan lagi.'; return; }
    if (f.file.files.length && !mdl.siap) { $('#model-error').textContent = 'File model belum siap. Periksa keterangan di bawah pilihan file.'; return; }
    if (!mdl.editing && !mdl.siap) { $('#model-error').textContent = 'File model (.glb atau .obj + .mtl + tekstur) wajib dipilih.'; return; }
    const data = {
      id: f.id.value.trim() || undefined, nama: f.nama.value, tipe: f.tipe.value, deskripsi: f.deskripsi.value,
      lat: num(f.lat.value), lng: num(f.lng.value),
      akuisisi: Object.fromEntries(['tanggal', 'wahana', 'jumlah_foto', 'gsd_cm', 'jumlah_face', 'software'].map((k) => [k, num(f['ak_' + k].value)])),
      hotspots: mdl.hotspots,
      kamera: mdl.kamera,
    };
    const bar = $('#model-progress'), info = $('#model-status'), tombol = $('button[type=submit]', formM);
    const fmtMB = (b) => (b / 1048576).toLocaleString('id-ID', { maximumFractionDigits: 1 });
    const prog = (p, sudah, total) => {
      $('span', bar).style.width = p * 100 + '%';
      info.textContent = `Mengunggah file model ${fmtMB(sudah)} dari ${fmtMB(total)} MB (${Math.round(p * 100)}%)... jangan tutup halaman ini.`;
    };
    if (mdl.siap && mdl.siap.size > 50 * 1048576 && !confirm(`File model ${fmtMB(mdl.siap.size)} MB, melebihi batas 50 MB penyimpanan online gratis Supabase sehingga kemungkinan besar ditolak. Tetap coba unggah?`)) {
      $('#model-error').textContent = `File model ${fmtMB(mdl.siap.size)} MB terlalu besar. Kecilkan dulu di Metashape (Decimate Mesh, tekstur 4096) lalu ekspor ulang.`;
      return;
    }
    bar.hidden = false; tombol.disabled = true; info.hidden = false; info.textContent = 'Menyiapkan unggahan...';
    try {
      const cur = mdl.all.find((m) => m.id === mdl.editing);
      data.file = mdl.siap ? (await uploadFile(mdl.siap, 'model', prog)).url : cur?.file;
      if (f.poster.files[0]) info.textContent = 'Mengunggah gambar poster...';
      data.poster = f.poster.files[0] ? (await uploadFile(f.poster.files[0], 'poster')).url : (cur?.poster || null);
      info.textContent = 'Memeriksa file dan menyimpan data model...';
      const url = mdl.editing ? `/models/${encodeURIComponent(mdl.editing)}` : '/models';
      const saved = await api(mdl.editing ? 'PUT' : 'POST', url, data);
      toast('Model disimpan.');
      await loadModels();
      openModel(saved);
    } catch (err) { $('#model-error').textContent = err.message; toast(err.message, 'err'); }
    finally { bar.hidden = true; $('span', bar).style.width = 0; tombol.disabled = false; info.hidden = true; }
  });
  // Isian yang ditolak browser (wajib kosong, format ID salah) biasanya hanya muncul sebagai gelembung kecil
  // yang mudah terlewat. Tulis juga sebagai teks merah di dekat tombol simpan.
  formM.addEventListener('invalid', (e) => {
    const el = e.target, nama = el.closest('label')?.querySelector('span')?.textContent.replace('*', '').trim() || el.name;
    $('#model-error').textContent = `Isian "${nama}" belum benar: ${el.validationMessage}`;
  }, true);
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
    rs.all = (await fetch(`/api/rasters?segar=${Date.now()}`, { cache: 'no-store' }).then((r) => r.json())).data;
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
    tiffStatus(`<b>GeoTIFF terbaca.</b> ${res.jenis === 'dem' ? 'DEM (elevasi)' : 'Ortomosaik'} · ${esc(i.crs)} · ${i.asli[0].toLocaleString('id-ID')} x ${i.asli[1].toLocaleString('id-ID')} piksel${i.resolusi_m ? ` · resolusi ${String(i.resolusi_m).replace('.', ',')} m/piksel` : ''}${i.warna ? ` · warna ${esc(i.warna)}` : ''}.<br>${i.warna === 'abu-abu (1 band)' ? '<b class="form-error">File ini hanya berisi satu band, jadi memang tampil abu-abu. Ekspor ulang ortomosaik dari Metashape dengan band RGB.</b><br>' : ''}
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
    renderInarisk(d.inarisk);
    const s = d.pengaturan, w = s.wilayah || {};
    const val = { nama: s.nama, lat: s.pusat.lat, lng: s.pusat.lng, kota: w.kota, kecamatan: w.kecamatan, kelurahan: w.kelurahan, sumber_wilayah: w.sumber,
      radius_osm: s.radius_osm };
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

  // ---------- inaRISK ----------
  const IR_KELAS = ['Tidak terpetakan', 'Rendah', 'Sedang', 'Tinggi'];
  function renderInarisk(ir) {
    if (!ir) { $('#ir-status').textContent = 'Belum ada data. Tekan "Perbarui dari inaRISK".'; $('#ir-list').innerHTML = ''; return; }
    const tgl = new Date(`${ir.diambil}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    const geser = vz.pusat && ir.pusat && (Math.abs(ir.pusat[0] - vz.pusat[0]) > 1e-5 || Math.abs(ir.pusat[1] - vz.pusat[1]) > 1e-5);
    $('#ir-status').innerHTML = `Diambil ${esc(tgl)}${ir.cadangan ? ' (data bawaan, belum pernah diperbarui dari admin)' : ''}, grid ${ir.step_m} m dalam radius ${ir.radius_m / 1000} km, ${(ir.lapisan || []).length} lapisan peta (${(ir.titik || []).filter((t) => (ir.lapisan || []).includes(t.id)).map((t) => esc(t.label.toLowerCase())).join(', ')}).`
      + (geser ? ' <span class="osm-status--err">Titik pusat sudah berubah, perbarui data ini.</span>' : '');
    $('#ir-list').innerHTML = (ir.titik || []).map((t) => `<li><span>${esc(t.label)}</span><span class="badge ${t.kelas === null ? 'badge--off' : `badge--ir${t.kelas}`}">${t.kelas === null ? 'gagal diambil' : IR_KELAS[t.kelas]}${t.nilai !== null && t.nilai !== undefined ? ` (${String(t.nilai).replace('.', ',')})` : ''}</span></li>`).join('');
  }
  $('#btn-inarisk').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const status = (t) => { $('#ir-status').innerHTML = `<span class="osm-status--busy">${t}</span>`; };
    status('Menghubungi server inaRISK BNPB. Server ini kadang lambat, jadi tunggu sampai selesai dan jangan tutup halaman...');
    try {
      const radius = Math.min(Number(vz.set?.radius_osm) || 5000, 5000);
      const data = await window.InaRISK.ambil({
        center: vz.pusat, radius, step: 100, tries: 6, timeoutMs: 30000, paralel: 3,
        onProgress: (a, b) => status(`Mengambil data dari server inaRISK BNPB... ${Math.round((a / b) * 100)}%`),
      });
      status('Menyimpan...');
      renderInarisk(await api('PUT', '/vazza/inarisk', data));
      toast('Data bahaya inaRISK diperbarui.');
    } catch (err) {
      $('#ir-status').innerHTML = `<span class="osm-status--err">${esc(err.message)}</span> Data lama tetap dipakai.`;
      toast(err.message, 'err');
    } finally { btn.disabled = false; }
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
  // KONTEN WEBGIS
  // =======================================================
  const kw = { data: null, kategori: [] };
  const formKw = $('#form-kw');
  const getP = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const setP = (o, path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= {}), o)[last] = v; };
  const IMG_OK = ['image/png', 'image/jpeg', 'image/webp'];
  /** Gambar yang belum diunggah disimpan sebagai { file, preview } sampai tombol simpan ditekan. */
  const imgSrc = (v) => (v && typeof v === 'object' ? v.preview : abs(v));
  const imgField = (path, label, small) => {
    const v = getP(kw.data, path);
    return `<div class="imgf${small ? ' imgf--sm' : ''}" data-imgf="${esc(path)}">
      <div class="imgf__prev">${v ? `<img src="${esc(imgSrc(v))}" alt="" />` : '<span>Belum ada gambar</span>'}</div>
      <div class="imgf__ctl">${label ? `<span class="imgf__label">${esc(label)}</span>` : ''}
        ${v && typeof v === 'object' ? '<em class="muted small">belum diunggah, tersimpan saat menekan Simpan konten</em>' : ''}
        <div class="imgf__btns"><label class="btn btn--ghost btn--sm">${v ? 'Ganti' : 'Pilih gambar'}<input type="file" accept=".png,.jpg,.jpeg,.webp" hidden data-img-file="${esc(path)}" /></label>
        ${v ? `<button class="btn btn--ghost btn--sm" type="button" data-img-del="${esc(path)}">Hapus</button>` : ''}</div>
      </div></div>`;
  };
  const refreshImg = (path) => {
    const slot = $(`[data-img-slot="${CSS.escape(path)}"]`);
    if (slot) { slot.innerHTML = imgField(path, slot.dataset.label); return; }
    const box = $(`[data-imgf="${CSS.escape(path)}"]`);
    if (box) box.outerHTML = imgField(path, box.querySelector('.imgf__label')?.textContent, box.classList.contains('imgf--sm'));
  };
  const val = (v) => esc(v ?? '');

  function renderUnits() {
    const units = kw.data.unit || [];
    $('#kw-units').innerHTML = units.map((u, i) => `<fieldset class="kw-unit">
      <legend>Tipe ${i + 1}${u.nama ? `: ${esc(u.nama)}` : ''}</legend>
      <div class="kw-unit__grid">
        <div class="form-grid form-grid--4">
          <label class="f"><span>Nama tipe *</span><input data-k="unit.${i}.nama" value="${val(u.nama)}" maxlength="60" required /></label>
          <label class="f"><span>Ukuran kavling</span><input data-k="unit.${i}.dimensi" value="${val(u.dimensi)}" maxlength="30" placeholder="5 x 12" /></label>
          <label class="f"><span>Luas tanah (m²)</span><input data-k="unit.${i}.lt" value="${val(u.lt)}" inputmode="decimal" /></label>
          <label class="f"><span>Luas bangunan (m²)</span><input data-k="unit.${i}.lb" value="${val(u.lb)}" inputmode="decimal" /></label>
          <label class="f"><span>Kamar tidur</span><input data-k="unit.${i}.kt" value="${val(u.kt)}" inputmode="numeric" /></label>
          <label class="f"><span>Kamar mandi</span><input data-k="unit.${i}.km" value="${val(u.km)}" inputmode="numeric" /></label>
          <label class="f"><span>Carport</span><input data-k="unit.${i}.carport" value="${val(u.carport)}" inputmode="numeric" /></label>
          <label class="f"><span>Jumlah lantai</span><input data-k="unit.${i}.lantai" value="${val(u.lantai)}" inputmode="numeric" /></label>
          <label class="f f--wide"><span>Pembagian ruang (satu baris per lantai)</span><textarea data-k="unit.${i}.ruang" rows="2">${esc(Array.isArray(u.ruang) ? u.ruang.join('\n') : u.ruang || '')}</textarea></label>
        </div>
        ${imgField(`unit.${i}.denah`, 'Denah')}
      </div>
      <div class="kw-row-actions">
        <button class="btn btn--ghost btn--sm" type="button" data-unit-up="${i}" ${i ? '' : 'disabled'}>Naikkan</button>
        <button class="btn btn--danger btn--sm" type="button" data-unit-del="${i}">Hapus tipe</button>
      </div>
    </fieldset>`).join('') || '<div class="empty">Belum ada tipe unit.</div>';
    $('#unit-list').innerHTML = units.filter((u) => u.nama).map((u) => `<option value="${esc(u.nama)}">`).join('');
  }

  function renderTempat() {
    const list = kw.data.brosur?.tempat || [];
    const opts = (sel) => kw.kategori.map((k) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(KAT_LABEL[k] || k)}</option>`).join('');
    $('#kw-tempat').innerHTML = list.map((t, i) => `<div class="kw-tempat__row">
      ${imgField(`brosur.tempat.${i}.foto`, '', true)}
      <label class="f"><span>Nama tempat *</span><input data-k="brosur.tempat.${i}.nama" value="${val(t.nama)}" maxlength="120" required /></label>
      <label class="f"><span>Kategori</span><select data-k="brosur.tempat.${i}.kategori">${opts(t.kategori)}</select></label>
      <button class="btn btn--danger btn--sm" type="button" data-tempat-del="${i}" aria-label="Hapus ${esc(t.nama || 'tempat')}">Hapus</button>
    </div>`).join('') || '<div class="empty">Belum ada tempat dari brosur.</div>';
  }

  function fillKw() {
    $$('[data-k]', formKw).forEach((el) => { if (!el.closest('#kw-units, #kw-tempat')) el.value = getP(kw.data, el.dataset.k) ?? ''; });
    $$('[data-img-slot]', formKw).forEach((s) => refreshImg(s.dataset.imgSlot));
    renderUnits(); renderTempat();
    $('#kw-error').textContent = '';
  }
  async function loadKw() {
    const d = await api('GET', '/vazza/konten');
    kw.data = d.konten; kw.kategori = d.kategori;
    fillKw();
  }
  loaders.konten = () => loadKw().catch(fail($('#kw-error')));

  formKw.addEventListener('input', (e) => {
    const k = e.target.dataset.k; if (!k) return;
    setP(kw.data, k, e.target.value);
    if (/^unit\.\d+\.nama$/.test(k)) { const lg = e.target.closest('fieldset').querySelector('legend'); lg.textContent = lg.textContent.replace(/(Tipe \d+).*/, `$1${e.target.value ? `: ${e.target.value}` : ''}`); }
  });
  formKw.addEventListener('change', (e) => {
    const path = e.target.dataset.imgFile; if (!path) return;
    const file = e.target.files[0]; if (!file) return;
    if (!IMG_OK.includes(file.type)) return toast('Pilih gambar JPG, PNG, atau WebP.', 'err');
    if (file.size > 10 * 1024 * 1024) return toast('Ukuran gambar maksimal 10 MB. Perkecil dulu, misalnya lewat squoosh.app.', 'err');
    setP(kw.data, path, { file, preview: URL.createObjectURL(file) });
    refreshImg(path);
  });
  formKw.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.imgDel) { setP(kw.data, d.imgDel, null); refreshImg(d.imgDel); return; }
    const units = kw.data.unit ||= [];
    const tempat = (kw.data.brosur ||= {}).tempat ||= [];
    if ('unitAdd' in d) { units.push({ nama: '', ruang: [] }); renderUnits(); $$('#kw-units fieldset').at(-1).querySelector('input').focus(); }
    else if (d.unitDel) { if (confirm(`Hapus tipe ${units[d.unitDel].nama || 'ini'}?`)) { units.splice(+d.unitDel, 1); renderUnits(); } }
    else if (d.unitUp) { const i = +d.unitUp; [units[i - 1], units[i]] = [units[i], units[i - 1]]; renderUnits(); }
    else if ('tempatAdd' in d) { tempat.push({ nama: '', kategori: kw.kategori[0], foto: null }); renderTempat(); $$('#kw-tempat input[data-k]').at(-1).focus(); }
    else if (d.tempatDel) { tempat.splice(+d.tempatDel, 1); renderTempat(); }
  });

  /** Semua path gambar yang ada di konten. */
  const imgPaths = (k) => ['logo', 'proyek.foto', 'brosur.gambar',
    ...(k.unit || []).map((_, i) => `unit.${i}.denah`), ...(k.brosur?.tempat || []).map((_, i) => `brosur.tempat.${i}.foto`)];

  formKw.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#kw-error'); err.textContent = '';
    const bad = $$('[required]', formKw).find((el) => !el.value.trim());
    if (bad) { err.textContent = 'Kolom bertanda * wajib diisi.'; bad.focus(); return; }
    const btn = $('button[type=submit]', formKw), prog = $('#kw-progress');
    btn.disabled = true;
    try {
      const pending = imgPaths(kw.data).filter((p) => { const v = getP(kw.data, p); return v && typeof v === 'object'; });
      for (const [n, p] of pending.entries()) {
        prog.hidden = false;
        const t = await uploadFile(getP(kw.data, p).file, 'gambar', (f) => { prog.firstElementChild.style.width = `${((n + f) / pending.length) * 100}%`; });
        setP(kw.data, p, t.url);
      }
      kw.data = await api('PUT', '/vazza/konten', kw.data);
      fillKw();
      toast('Konten WebGIS disimpan.');
    } catch (ex) { fail(err)(ex); } finally { btn.disabled = false; prog.hidden = true; }
  });
  $('#btn-kw-reset').addEventListener('click', () => { if (confirm('Batalkan perubahan yang belum disimpan?')) loadKw().catch(fail($('#kw-error'))); });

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
