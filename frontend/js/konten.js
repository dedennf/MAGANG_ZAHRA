/**
 * Mengisi teks artikel dari DataAPI.getKonten() (backend, atau data/konten.json bila statis).
 *   [data-k="a.b"]        -> satu teks
 *   [data-k-paras="a.b"]  -> daftar paragraf
 *   [data-k-list="a.b"]   -> daftar dengan tampilan khusus (lihat LIST)
 * Format sederhana yang didukung di teks: **tebal** dan *miring*.
 */
(async function () {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<i>$1</i>');
  const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);

  const ICONS = [
    'M3 21V9l9-6 9 6v12h-6v-7H9v7H3Z',
    'M12 2 2 7v2h20V7L12 2ZM4 11v7h3v-7H4Zm6.5 0v7h3v-7h-3ZM17 11v7h3v-7h-3ZM2 20v2h20v-2H2Z',
    'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-4.4 0-8 2.2-8 5v1h16v-1c0-2.8-3.6-5-8-5Z',
  ];
  const LIST = {
    'latar.data_properti': (d) => `<li><span>${md(d.label)}</span>${md(d.isi)}</li>`,
    'latar.manfaat': (d, i) => `<article class="use"><span class="use__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="${ICONS[i % ICONS.length]}"/></svg></span><h4>${md(d.judul)}</h4><p>${md(d.isi)}</p></article>`,
    'analisis.akses.baris': (d) => `<li><span class="compare__label">${md(d.label)}</span><span class="compare__bar"><i style="width:${Math.max(0, Math.min(100, Number(d.persen) || 0))}%"></i></span><b>${md(d.nilai)}</b></li>`,
    'analisis.lahan.ringkasan': (d) => `<div><dt>${md(d.label)}</dt><dd>${md(d.nilai)}</dd></div>`,
    'penutup.referensi': (d) => `<li>${md(d)}</li>`,
  };

  let k;
  try { k = await window.DataAPI.getKonten(); } catch (e) { console.warn('Konten gagal dimuat', e); return; }
  if (!k) return;

  document.querySelectorAll('[data-k]').forEach((el) => {
    const v = get(k, el.dataset.k);
    el.innerHTML = md(v);
    el.hidden = !v;
  });
  document.querySelectorAll('[data-k-paras]').forEach((el) => {
    el.innerHTML = (get(k, el.dataset.kParas) || []).map((p) => `<p>${md(p)}</p>`).join('');
  });
  document.querySelectorAll('[data-k-list]').forEach((el) => {
    const fn = LIST[el.dataset.kList];
    const items = get(k, el.dataset.kList) || [];
    el.innerHTML = fn ? items.map(fn).join('') : '';
    const box = el.closest('.card, .uses');
    if (box && box.matches('.card')) box.hidden = items.length === 0;
  });
  // label "teks contoh" hanya tampil selama konten belum difinalisasi
  document.querySelectorAll('.draft-note, .tag-contoh').forEach((el) => { el.hidden = !k.draft; });
})();
