/**
 * Menjalankan ObjKeGlb.konversi di latar (Web Worker).
 * Model Metashape bisa berisi jutaan segitiga. Kalau diubah di halaman utama, halaman membeku
 * puluhan detik dan tombol apa pun tidak bisa diklik. Di worker, halaman admin tetap responsif.
 *
 * Masuk : { obj: File, mtl: File|null, gambar: File[], atasZ: boolean }
 * Keluar: { ok: true, glb: ArrayBuffer, info } atau { ok: false, message }
 */
/* global ObjKeGlb */
importScripts('obj-ke-glb.js');

self.onmessage = async (e) => {
  try {
    const { obj, mtl, gambar = [], atasZ } = e.data;
    const isiGambar = {};
    for (const g of gambar) isiGambar[g.name] = new Uint8Array(await g.arrayBuffer());
    const hasil = ObjKeGlb.konversi({
      obj: await obj.arrayBuffer(),
      mtl: mtl ? await mtl.text() : null,
      gambar: isiGambar,
      atasZ,
    });
    const buf = hasil.glb.buffer.byteLength === hasil.glb.byteLength
      ? hasil.glb.buffer
      : hasil.glb.slice().buffer;
    self.postMessage({ ok: true, glb: buf, info: hasil.info }, [buf]);
  } catch (err) {
    const pesan = /invalid string length|array buffer allocation|out of memory/i.test(String(err && err.message))
      ? 'File OBJ terlalu besar untuk diubah di browser. Kurangi jumlah segitiga di Metashape (Tools > Mesh > Decimate Mesh), lalu ekspor ulang.'
      : String((err && err.message) || err);
    self.postMessage({ ok: false, message: pesan });
  }
};
