/* Halaman rumah contoh 3D: penampil model + daftar bagian rumah. */
(async function () {
  'use strict';
  await window.VAZZA_READY; // data dari server bila ada (vazza-server.js)
  const D = window.VAZZA;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mv = $('#mv');
  const START = { orbit: mv.getAttribute('camera-orbit'), target: 'auto auto auto', fov: 'auto' };

  const CONTOH = { nama: 'Rumah contoh bentuk sederhana', file: 'models/rumah-contoh.glb', hotspots: D.HOTSPOTS, contoh: true };
  let HS = [];

  // ---------- titik label di model dan daftar bagian rumah ----------
  function renderHotspots(list) {
    HS = list;
    mv.querySelectorAll('.hotspot').forEach((x) => x.remove());
    mv.insertAdjacentHTML('beforeend', HS.map((h, i) => `<button class="hotspot" slot="hotspot-${i}" data-i="${i}" data-position="${esc(h.posisi)}" data-normal="${esc(h.normal || '0m 1m 0m')}" aria-label="${esc(h.label)}">${i + 1}<span class="hotspot__label">${esc(h.label)}</span></button>`).join(''));
    $('#parts').innerHTML = HS.map((h, i) => `<li><button type="button" data-i="${i}"><span class="parts__n">${i + 1}</span>${esc(h.label)}</button></li>`).join('');
    $('#card-parts').hidden = !HS.length;
    $('#mv-labels').hidden = !HS.length;
  }
  function focusPart(i) {
    const h = HS[i];
    mv.autoRotate = false; $('#mv-rotate').setAttribute('aria-pressed', 'false');
    // posisi label ada di koordinat model: ikut diputar bila model diberi rotasi di admin
    mv.cameraTarget = window.KameraModel ? window.KameraModel.labelKeTarget(h.posisi, START.orientasi) : h.posisi;
    mv.fieldOfView = '22deg';
    document.querySelectorAll('#parts button').forEach((b) => b.setAttribute('aria-current', String(Number(b.dataset.i) === i)));
    if (innerWidth < 860) $('.v3__stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- pilih model: hasil unggahan admin terdekat dari Vazza, atau model contoh ----------
  const absUrl = (u) => (/^(https?:|blob:|data:|\/)/.test(u) ? u : `/${u}`);
  const jarak = ([la1, lo1], [la2, lo2]) => {
    const r = Math.PI / 180, x = Math.sin(((la2 - la1) * r) / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(((lo2 - lo1) * r) / 2) ** 2;
    return 2 * 6371008.8 * Math.asin(Math.sqrt(x));
  };
  const fmtTgl = (t) => { const d = new Date(`${t}T00:00:00`); return Number.isNaN(+d) ? t : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }); };
  function showModel(m) {
    // titik putar dan sudut awal dari admin: kamera mengorbit objek utama, bukan tengah seluruh model
    const k = m.kamera || {};
    START.target = k.target || 'auto auto auto';
    if (k.orbit) START.orbit = k.orbit;
    START.fov = k.fov || 'auto';
    START.orientasi = k.orientasi || '0deg 0deg 0deg';
    mv.orientation = START.orientasi; // rotasi model dari admin
    mv.cameraTarget = START.target; mv.cameraOrbit = START.orbit; mv.fieldOfView = START.fov;
    // kecepatan dan arah putar otomatis dari admin (0 = model diam)
    const putar = parseFloat(k.putar ?? '14');
    mv.rotationPerSecond = `${Number.isFinite(putar) ? putar : 14}deg`;
    if (putar === 0) { mv.autoRotate = false; $('#mv-rotate').setAttribute('aria-pressed', 'false'); }
    mv.src = absUrl(m.file);
    if (m.poster) mv.poster = absUrl(m.poster);
    mv.alt = `Model 3D ${m.nama}`;
    renderHotspots(m.hotspots || []);
    renderAcuan(m.tipe);
    if (!m.contoh) {
      const ak = m.akuisisi || {};
      const nf = (v) => Number(v).toLocaleString('id-ID');
      const rows = [
        ['Objek', m.nama],
        ['Format', 'glTF biner (.glb)'],
        ['Ukuran berkas', '<span id="mv-size">-</span>'],
        ak.tanggal && ['Tanggal pemotretan', esc(fmtTgl(ak.tanggal))],
        ak.wahana && ['Wahana', esc(ak.wahana)],
        ak.jumlah_foto && ['Jumlah foto', nf(ak.jumlah_foto)],
        ak.gsd_cm && ['Resolusi (GSD)', `${nf(ak.gsd_cm)} cm/piksel`],
        ak.jumlah_face && ['Jumlah face', nf(ak.jumlah_face)],
        ['Pengolahan', esc(ak.software || 'Agisoft Metashape')],
      ].filter(Boolean);
      $('#model-info').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${k === 'Objek' ? esc(v) : v}</dd></div>`).join('');
      $('#model-tag').textContent = 'fotogrametri';
      $('#model-tag').classList.add('tag--ok');
      $('#model-note').textContent = m.deskripsi || 'Model hasil pemotretan drone di lokasi, diolah dengan fotogrametri.';
    }
    fetch(mv.src, { method: 'HEAD' }).then((r) => {
      const n = Number(r.headers.get('content-length'));
      if (n && $('#mv-size')) $('#mv-size').textContent = n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1).replace('.', ',')} MB`;
    }).catch(() => {});
  }
  fetch('/api/models').then((r) => (r.ok ? r.json() : null)).then((j) => {
    const dekat = (j?.data || [])
      .filter((m) => m.file && Number.isFinite(m.lat) && Number.isFinite(m.lng))
      .map((m) => ({ m, d: jarak(D.CENTER, [m.lat, m.lng]) }))
      .filter((x) => x.d <= 3000)
      .sort((x, y) => x.d - y.d)[0];
    showModel(dekat ? dekat.m : CONTOH);
  }).catch(() => showModel(CONTOH));

  $('#parts').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) focusPart(Number(b.dataset.i)); });
  mv.addEventListener('click', (e) => { const b = e.target.closest('.hotspot'); if (b) focusPart(Number(b.dataset.i)); });

  // ---------- tombol kontrol ----------
  const toggle = (id, fn) => $(id).addEventListener('click', (e) => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(on)); fn(on); });
  toggle('#mv-labels', (on) => mv.classList.toggle('hide-hotspots', !on));
  toggle('#mv-rotate', (on) => { mv.autoRotate = on; });
  // fit: pusatkan dan muatkan seluruh model di layar, sudut pandang saat ini dipertahankan
  $('#mv-fit').addEventListener('click', async () => {
    const o = mv.getCameraOrbit();
    mv.cameraTarget = 'auto auto auto'; mv.fieldOfView = 'auto';
    mv.cameraOrbit = `${o.theta}rad ${o.phi}rad auto`;
    await mv.updateFraming?.();
    document.querySelectorAll('#parts button').forEach((b) => b.removeAttribute('aria-current'));
  });
  $('#mv-reset').addEventListener('click', () => {
    mv.cameraOrbit = START.orbit; mv.cameraTarget = START.target; mv.fieldOfView = START.fov;
    document.querySelectorAll('#parts button').forEach((b) => b.removeAttribute('aria-current'));
  });
  $('#mv-full').addEventListener('click', () => {
    const w = $('.v3__stage');
    (document.fullscreenElement ? document.exitFullscreen() : w.requestFullscreen?.())?.catch?.(() => {});
  });

  // ---------- progres muat & ukuran berkas ----------
  mv.addEventListener('progress', (e) => {
    const p = e.detail.totalProgress;
    $('#mv-progress i').style.width = `${p * 100}%`;
    $('#mv-progress').classList.toggle('is-done', p >= 1);
  });
  mv.addEventListener('error', () => { $('#mv-hint').textContent = 'Model 3D gagal dimuat. Coba muat ulang halaman.'; });

  // ---------- tipe unit acuan (sesuai tipe model bila ada) & kredit ----------
  function renderAcuan(tipe) {
    const U = K.unit || [];
    const u = U.find((x) => tipe && x.nama.toLowerCase() === String(tipe).toLowerCase()) || U.find((x) => x.denah) || U[0];
    $('#card-acuan').hidden = !u;
    if (!u) return;
    const ada = (v) => v !== null && v !== undefined && v !== '';
    $('#acuan-title').textContent = `Tipe ${u.nama} sebagai acuan`;
    $('#pearl').innerHTML = [
      ['Luas tanah / bangunan', `${ada(u.lt) ? u.lt : '-'} / ${ada(u.lb) ? u.lb : '-'} m²`],
      ['Dimensi kavling', u.dimensi ? `${u.dimensi} m` : '-'],
      ['Lantai', ada(u.lantai) ? u.lantai : '-'],
      ['Kamar tidur / mandi', `${ada(u.kt) ? u.kt : '-'} / ${ada(u.km) ? u.km : '-'}`],
      ['Carport', ada(u.carport) ? u.carport : '-'],
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
  }
  const K = D.KONTEN || {};
  const fasad = K.proyek?.foto;
  if (fasad) { $('#acuan-img').src = fasad; $('#acuan-img').alt = K.proyek.keterangan_foto || 'Foto proyek'; } else $('#acuan-img').remove();
  if (K.logo) $('#brand-logo').src = K.logo; else $('#brand-logo').remove();
  if (K.judul) $('#brand-sub').textContent = K.judul;
  renderAcuan(null);
  $('#credit-line').innerHTML = D.kredit(D.PEMBUAT || {});
})();
