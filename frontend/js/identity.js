/**
 * Mengisi identitas pembuat dan logo kampus dari APP_CONFIG.IDENTITAS.
 * Elemen yang diisi: [data-id="..."], [data-logo-kampus], [data-foto], [data-avatar].
 */
(async function () {
  'use strict';
  let id;
  try { id = await window.DataAPI.getIdentity(); } catch (e) { id = window.APP_CONFIG.IDENTITAS || {}; }
  const KOSONG = '<span class="todo">[belum diisi]</span>';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const val = (k) => (id[k] === null || id[k] === undefined || id[k] === '') ? KOSONG : esc(id[k]);

  const turunan = {
    nama: () => id.nama ? esc(id.nama) : (id.panggilan ? `${esc(id.panggilan)} ${KOSONG}` : KOSONG),
    nim_prodi: () => `NIM ${val('nim')} &middot; ${val('prodi')}`,
    email_link: () => id.email ? `<a href="mailto:${esc(id.email)}">${esc(id.email)}</a>` : '',
  };

  document.querySelectorAll('[data-id]').forEach((el) => {
    const k = el.dataset.id;
    el.innerHTML = turunan[k] ? turunan[k]() : val(k);
  });

  // Logo kampus: kalau file belum ada, tampilkan teks pengganti di sebelahnya
  document.querySelectorAll('img[data-logo-kampus]').forEach((img) => {
    img.addEventListener('load', () => img.classList.add('is-loaded'));
    img.addEventListener('error', () => img.classList.add('is-missing'));
    img.src = id.logo_kampus;
  });

  // Inisial avatar & foto
  const inisial = (id.nama || id.panggilan || '?').trim().charAt(0).toUpperCase();
  document.querySelectorAll('[data-avatar]').forEach((el) => { el.textContent = inisial; });
  document.querySelectorAll('img[data-foto]').forEach((img) => {
    if (!id.foto) { img.classList.add('is-missing'); return; }
    img.addEventListener('load', () => img.classList.add('is-loaded'));
    img.addEventListener('error', () => img.classList.add('is-missing'));
    img.src = id.foto;
  });

  if (id.nama) document.title = document.title.replace('Prototipe Luaran Magang', `${id.nama}, ${id.universitas || ''}`.trim());
})();
