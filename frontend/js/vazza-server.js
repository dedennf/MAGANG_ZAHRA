/**
 * Ambil data Vazza dari server (/api/vazza): titik pusat, wilayah, demografi, konten halaman,
 * identitas pembuat, dan fasilitas yang dikelola lewat admin. Bila server tidak ada atau gagal (misalnya dibuka sebagai file statis),
 * halaman tetap memakai data bawaan dari vazza-data.js dan fasilitas-osm.js.
 * Halaman menunggu window.VAZZA_READY sebelum menggambar peta.
 */
(function () {
  'use strict';
  const D = window.VAZZA;
  D.DATA_SERVER = false;
  window.VAZZA_READY = (async () => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000); // jangan biarkan peta menunggu terlalu lama
    try {
      const res = await fetch('/api/vazza', { cache: 'no-store', signal: ctl.signal });
      if (!res.ok) return;
      const j = await res.json();
      const p = j.pengaturan || {};
      if (p.pusat && Number.isFinite(p.pusat.lat) && Number.isFinite(p.pusat.lng)) D.CENTER = [p.pusat.lat, p.pusat.lng];
      D.WILAYAH = p.wilayah || null;
      D.DEMOGRAFI = p.demografi || null;
      if (j.konten) D.KONTEN = j.konten;
      if (j.pembuat) D.PEMBUAT = j.pembuat;
      if (j.inarisk && j.inarisk.grid) D.INARISK = j.inarisk;
      if (Array.isArray(j.fasilitas) && j.fasilitas.length) {
        D.FACILITIES = j.fasilitas;
        const osm = j.meta && j.meta.osm;
        D.SUMBER_FASILITAS = osm ? { ...osm, jumlah: j.fasilitas.length } : D.SUMBER_FASILITAS;
        D.JUMLAH_SURVEI = j.fasilitas.filter((f) => f.sumber === 'survei').length;
        if (osm && osm.radius_m) D.RING_LIMIT.max = Math.min(5000, osm.radius_m);
        D.DATA_SERVER = true;
      }
    } catch (e) { /* tetap memakai data bawaan */ } finally { clearTimeout(timer); }
  })();
})();
