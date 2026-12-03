/**
 * Mengisi identitas pembuat dan logo kampus.
 * Sumber data: backend (/api/identity) bila ada, kalau tidak dari APP_CONFIG.IDENTITAS.
 * Elemen yang diisi: [data-id="..."], [data-logo-kampus], [data-foto], [data-avatar].
 *
 * Isian yang masih kosong:
 *  - di localhost ditandai "[belum diisi]" supaya mudah dicek saat menyiapkan,
 *  - di web publik (mis. Vercel) disembunyikan, jadi tidak ada teks "belum diisi" yang terlihat.
 */
(async function () {
  'use strict';
  let id;
  try { id = await window.DataAPI.getIdentity(); } catch (e) { id = window.APP_CONFIG.IDENTITAS || {}; }
  id = id || {};

  const LOKAL = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/.test(location.hostname);
  const KOSONG = LOKAL ? '<span class="todo">[belum diisi]</span>' : '';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ada = (k) => !(id[k] === null || id[k] === undefined || String(id[k]).trim() === '');
  const val = (k) => (ada(k) ? esc(id[k]) : KOSONG);

  const turunan = {
    nama: () => (ada('nama') ? esc(id.nama) : ada('panggilan') ? `${esc(id.panggilan)} ${KOSONG}`.trim() : KOSONG),
    nim_prodi: () => {
      const bagian = [];
      if (ada('nim') || LOKAL) bagian.push(`NIM ${val('nim')}`);
      if (ada('prodi') || LOKAL) bagian.push(val('prodi'));
      return bagian.join(' &middot; ');
    },
    email_link: () => (ada('email') ? `<a href="mailto:${esc(id.email)}">${esc(id.email)}</a>` : ''),
  };

  document.querySelectorAll('[data-id]').forEach((el) => {
    const k = el.dataset.id;
    const html = turunan[k] ? turunan[k]() : val(k);
    el.innerHTML = html;
    // sembunyikan elemen (dan baris daftarnya) bila tidak ada isinya
    const kosong = html.trim() === '';
    el.toggleAttribute('data-empty', kosong);
    const baris = el.closest('.about__list > div');
    if (baris) baris.toggleAttribute('data-empty', kosong);
  });

  // pemisah "·" hanya di antara prodi dan fakultas yang benar-benar terisi
  document.querySelectorAll('.about__sub').forEach((p) => {
    const isi = [...p.querySelectorAll('[data-id]')].filter((s) => !s.hasAttribute('data-empty')).map((s) => s.innerHTML);
    p.innerHTML = isi.join(' &middot; ');
    p.toggleAttribute('data-empty', isi.length === 0);
  });

  // Logo kampus: kalau file belum ada, tampilkan lingkaran pengganti di sebelahnya
  document.querySelectorAll('img[data-logo-kampus]').forEach((img) => {
    img.addEventListener('load', () => img.classList.add('is-loaded'));
    img.addEventListener('error', () => img.classList.add('is-missing'));
    if (id.logo_kampus) img.src = id.logo_kampus; else img.classList.add('is-missing');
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

  // Tautan "Admin" di footer hanya muncul kalau backend aktif (di Vercel statis tidak ada backend)
  const linkAdmin = document.getElementById('footer-admin');
  if (linkAdmin && window.DataAPI.mode && (await window.DataAPI.mode()) === 'api') linkAdmin.hidden = false;
})();

/* Animasi masuk halus saat bagian halaman muncul di layar */
(function () {
  'use strict';
  // penanda web publik: data yang belum diisi tidak ditampilkan
  if (!/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/.test(location.hostname)) document.documentElement.classList.add('is-public');
  const items = document.querySelectorAll('.reveal');
  const diam = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (diam || !('IntersectionObserver' in window)) { items.forEach((el) => el.classList.add('is-in')); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
  items.forEach((el) => io.observe(el));
})();
