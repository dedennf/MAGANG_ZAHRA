/* Halaman rumah contoh 3D: penampil model + daftar bagian rumah. */
(function () {
  'use strict';
  const D = window.VAZZA;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mv = $('#mv');
  const START = { orbit: mv.getAttribute('camera-orbit'), target: 'auto auto auto', fov: 'auto' };

  // ---------- titik label di model ----------
  mv.insertAdjacentHTML('beforeend', D.HOTSPOTS.map((h, i) => `<button class="hotspot" slot="hotspot-${i}" data-i="${i}" data-position="${h.posisi}" data-normal="${h.normal}" aria-label="${esc(h.label)}">${i + 1}<span class="hotspot__label">${esc(h.label)}</span></button>`).join(''));

  // ---------- daftar bagian rumah: klik untuk mengarahkan kamera ----------
  $('#parts').innerHTML = D.HOTSPOTS.map((h, i) => `<li><button type="button" data-i="${i}"><span class="parts__n">${i + 1}</span>${esc(h.label)}</button></li>`).join('');
  function focusPart(i) {
    const h = D.HOTSPOTS[i];
    mv.autoRotate = false; $('#mv-rotate').setAttribute('aria-pressed', 'false');
    mv.cameraTarget = h.posisi;
    mv.fieldOfView = '22deg';
    document.querySelectorAll('#parts button').forEach((b) => b.setAttribute('aria-current', String(Number(b.dataset.i) === i)));
    if (innerWidth < 860) $('.v3__stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('#parts').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) focusPart(Number(b.dataset.i)); });
  mv.addEventListener('click', (e) => { const b = e.target.closest('.hotspot'); if (b) focusPart(Number(b.dataset.i)); });

  // ---------- tombol kontrol ----------
  const toggle = (id, fn) => $(id).addEventListener('click', (e) => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(on)); fn(on); });
  toggle('#mv-labels', (on) => mv.classList.toggle('hide-hotspots', !on));
  toggle('#mv-rotate', (on) => { mv.autoRotate = on; });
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
  fetch(mv.src, { method: 'HEAD' }).then((r) => {
    const n = Number(r.headers.get('content-length'));
    if (n) $('#mv-size').textContent = n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1).replace('.', ',')} MB`;
  }).catch(() => {});

  // ---------- acuan tipe Pearl & kredit ----------
  const u = D.UNITS.find((x) => x.unggulan) || D.UNITS[0];
  $('#pearl').innerHTML = [
    ['Luas tanah / bangunan', `${u.lt} / ${u.lb} m²`],
    ['Dimensi kavling', u.dimensi ? `${u.dimensi} m` : '-'],
    ['Lantai', u.lantai || '-'],
    ['Kamar tidur / mandi', `${u.kt} / ${u.km}`],
    ['Carport', u.carport || '-'],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
  const P = D.PEMBUAT;
  $('#credit-line').innerHTML = `Dibuat oleh <b>${esc(P.nama)}</b> (${esc(P.kampus)}) sebagai output magang di ${esc(P.tempat)}, ${P.tahun}.`;
})();
