/**
 * Data bahaya bencana inaRISK BNPB.
 * Pengambilan dari server BNPB ada di frontend/js/inarisk-ambil.js (dipakai browser admin dan skrip).
 * Server BNPB sering lambat (error 522), jadi pengambilan dilakukan browser admin yang bisa menunggu lama,
 * lalu hasilnya dikirim ke sini, dicek bentuknya, dan disimpan sebagai cuplikan (setting "vazza_inarisk").
 * Halaman publik tidak pernah memanggil BNPB secara langsung.
 */
'use strict';
const path = require('node:path');
const { FRONTEND_DIR } = require('./paths');

const ir = require(path.join(FRONTEND_DIR, 'js', 'inarisk-ambil.js'));

class ValidationError extends Error {
  constructor(msg) { super(msg); this.status = 400; }
}
const angka = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

/** Periksa cuplikan kiriman admin. Tanggal, sumber, dan alamat layanan diisi server. */
function cleanSnapshot(b, pusatSekarang) {
  if (!b || typeof b !== 'object') throw new ValidationError('Data inaRISK kosong.');
  const { pusat, radius_m: radius, step_m: step, grid, titik } = b;
  if (!Array.isArray(pusat) || !angka(pusat[0], -90, 90) || !angka(pusat[1], -180, 180)) throw new ValidationError('Titik pusat data inaRISK tidak valid.');
  if (pusatSekarang && (Math.abs(pusat[0] - pusatSekarang[0]) > 1e-4 || Math.abs(pusat[1] - pusatSekarang[1]) > 1e-4)) {
    throw new ValidationError('Data inaRISK diambil untuk titik pusat lain. Muat ulang halaman admin lalu coba lagi.');
  }
  if (!angka(radius, 500, 5000) || !angka(step, 50, 500)) throw new ValidationError('Radius atau ukuran sel tidak valid.');
  const sisi = 2 * Math.floor(radius / step) + 1;
  const lapisanMasuk = grid && (grid.lapisan || (typeof grid.kelas === 'string' ? { banjir: grid.kelas } : null));
  if (!grid || grid.sisi !== sisi || !lapisanMasuk || typeof lapisanMasuk !== 'object') throw new ValidationError('Grid inaRISK tidak lengkap atau rusak.');
  const lapisan = {};
  for (const jenis of ir.BAHAYA) {
    const k = lapisanMasuk[jenis.id];
    if (k === undefined || k === null) continue;
    if (typeof k !== 'string' || k.length !== sisi * sisi || !/^[ 0-3]*$/.test(k)) throw new ValidationError(`Grid ${jenis.label} tidak lengkap atau rusak.`);
    lapisan[jenis.id] = k;
  }
  if (!Object.keys(lapisan).length) throw new ValidationError('Tidak ada grid bahaya yang terkirim.');
  const acuan = ir.buatGrid(pusat, radius, step);
  if (!Array.isArray(titik) || titik.length !== ir.BAHAYA.length) throw new ValidationError('Daftar jenis bahaya tidak lengkap.');
  return {
    sumber: 'inaRISK BNPB, indeks bahaya (ArcGIS ImageServer)',
    layanan: ir.BASE,
    portal: ir.PORTAL,
    diambil: new Date().toISOString().slice(0, 10),
    pusat: [pusat[0], pusat[1]], radius_m: radius, step_m: step,
    ambang: 'rendah 0 sampai 0,333; sedang 0,334 sampai 0,666; tinggi 0,667 sampai 1',
    grid: { sisi, dlat: acuan.dlat, dlng: acuan.dlng, lapisan },
    titik: ir.BAHAYA.map((jenis, i) => {
      const t = titik[i] || {};
      const nilai = t.nilai === null || t.nilai === undefined ? null : Number(t.nilai);
      if (nilai !== null && !angka(nilai, 0, 1)) throw new ValidationError(`Nilai indeks ${jenis.label} harus 0 sampai 1.`);
      const gagal = t.kelas === null;
      return { id: jenis.id, label: jenis.label, layanan: jenis.layanan, nilai: gagal ? null : nilai, kelas: gagal ? null : ir.kelasDari(nilai) };
    }),
  };
}

module.exports = { ...ir, ValidationError, cleanSnapshot };
