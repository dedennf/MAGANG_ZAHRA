/** API admin: semua perubahan data lewat web. Wajib login. */
const express = require('express');
const auth = require('../auth');
const repo = require('../repo');
const up = require('../files');
const { getStore } = require('../store');
const { parseCSV, toCSV } = require('../csv');
const { ValidationError } = repo;

const r = express.Router();

// ---------- sesi ----------
r.post('/login', express.json(), auth.login);
r.post('/logout', auth.logout);
r.get('/me', async (req, res) => {
  const user = await auth.currentUser(req);
  user ? res.json({ user }) : res.status(401).json({ error: 'Belum login.' });
});

// semua route di bawah ini wajib login
r.use(auth.requireAdmin);

// ---------- unggah file ----------
// mode lokal: browser mengirim isi file mentah ke sini (mode Supabase langsung ke Storage)
r.put('/uploads/put', express.raw({ type: () => true, limit: '160mb' }), (req, res) => {
  const files = getStore().files;
  if (files.mode !== 'local') return res.status(404).json({ error: 'Tidak tersedia.' });
  const err = files.acceptPut(req.query, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
  if (err) return res.status(400).json({ error: err });
  res.json({ ok: true });
});

r.use(express.json({ limit: '2mb' }));

r.post('/uploads', async (req, res) => res.json(await up.startUpload(req.body || {})));
r.put('/password', auth.changePassword);

// ======================= IDENTITAS =======================
r.get('/identity', async (req, res) => res.json(await repo.getIdentity()));
r.put('/identity', async (req, res) => res.json(await repo.updateIdentity(req.body || {})));

const IMG_FIELDS = { logo_kampus: 'assets/logo/logo-upi.png', foto: null };
// pasang logo kampus / foto pembuat dari file yang sudah diunggah
r.post('/identity/:field', async (req, res) => {
  const field = req.params.field;
  if (!(field in IMG_FIELDS)) throw new ValidationError('Field tidak dikenal.');
  const old = (await repo.getIdentity())[field];
  const url = await up.acceptFile(req.body?.url, 'logo', null);
  if (!url) throw new ValidationError('Pilih file gambar dulu.');
  const out = await repo.updateIdentity({ [field]: url });
  await up.removeIfUploaded(old);
  res.json(out);
});
r.delete('/identity/:field', async (req, res) => {
  const field = req.params.field;
  if (!(field in IMG_FIELDS)) throw new ValidationError('Field tidak dikenal.');
  const old = (await repo.getIdentity())[field];
  const out = await repo.updateIdentity({ [field]: IMG_FIELDS[field] });
  await up.removeIfUploaded(old);
  res.json(out);
});

// ======================= KONTEN ARTIKEL =======================
r.get('/konten', async (req, res) => res.json(await repo.getKonten()));
r.put('/konten', async (req, res) => res.json(await repo.updateKonten(req.body || {})));

// ======================= LISTING =======================
r.get('/listings', async (req, res) => res.json({ data: await repo.listListings() }));
r.post('/listings', async (req, res) => res.status(201).json(await repo.createListing(req.body || {})));
r.put('/listings/:id', async (req, res) => {
  const d = await repo.updateListing(req.params.id, req.body || {});
  d ? res.json(d) : res.status(404).json({ error: 'Listing tidak ditemukan.' });
});
r.delete('/listings/:id', async (req, res) => {
  (await repo.deleteListing(req.params.id)) ? res.json({ ok: true }) : res.status(404).json({ error: 'Listing tidak ditemukan.' });
});
r.post('/listings/import', async (req, res) => {
  const text = await up.takeTempText('csv', req.body?.path);
  const rows = parseCSV(text);
  if (!rows.length) throw new ValidationError('CSV kosong atau tidak ada baris data.');
  const mode = req.body?.mode === 'replace' ? 'replace' : 'append';
  const n = await repo.importListings(rows, mode);
  res.json({ ok: true, jumlah: n, mode });
});
r.get('/listings/export.csv', async (req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="listing.csv"');
  res.send('﻿' + toCSV(await repo.listListings(), repo.LISTING_COLS));
});

// ======================= GRID =======================
r.put('/grid', async (req, res) => {
  const text = await up.takeTempText('geojson', req.body?.path);
  let gj;
  try { gj = JSON.parse(text); } catch { throw new ValidationError('File bukan JSON yang valid.'); }
  res.json(await repo.setGrid(gj));
});

// ======================= MODEL 3D =======================
r.post('/models', async (req, res) => {
  const b = req.body || {};
  if (!b.file) throw new ValidationError('File model (.glb) wajib diunggah.');
  const m = repo.cleanModel({ ...b, file: 'cek', poster: null });
  if (await repo.getModel(m.id)) throw new ValidationError(`ID ${m.id} sudah dipakai.`);
  m.file = await up.acceptFile(b.file, 'model', null);
  m.poster = await up.acceptFile(b.poster, 'poster', null);
  res.status(201).json(await repo.saveModel(m));
});
r.put('/models/:id', async (req, res) => {
  const old = await repo.getModel(req.params.id);
  if (!old) return res.status(404).json({ error: 'Model tidak ditemukan.' });
  const b = req.body || {};
  const m = repo.cleanModel({ ...b, file: old.file, poster: null }, old);
  m.file = await up.acceptFile(b.file, 'model', old.file);
  m.poster = b.hapus_poster ? null : await up.acceptFile(b.poster, 'poster', old.poster || null);
  const saved = await repo.saveModel(m);
  if (old.file !== saved.file) await up.removeIfUploaded(old.file);
  if (old.poster && old.poster !== saved.poster) await up.removeIfUploaded(old.poster);
  res.json(saved);
});
r.delete('/models/:id', async (req, res) => {
  const old = await repo.getModel(req.params.id);
  if (!old) return res.status(404).json({ error: 'Model tidak ditemukan.' });
  await repo.deleteModel(old.id);
  await up.removeIfUploaded(old.file);
  await up.removeIfUploaded(old.poster);
  res.json({ ok: true });
});

// ======================= RASTER =======================
/** Gambar baru dikirim sebagai "file_url" (hasil unggah). Format tile memakai "url" teks biasa. */
async function rasterBody(b, old) {
  if (b.file_url) return { ...b, format: 'image', url: await up.acceptFile(b.file_url, 'raster', null) };
  if (b.format === 'image') return { ...b, url: old?.format === 'image' ? old.url : null };
  return b;
}
r.post('/rasters', async (req, res) => {
  const x = repo.cleanRaster(await rasterBody(req.body || {}, null));
  if (await repo.getRaster(x.id)) throw new ValidationError(`ID ${x.id} sudah dipakai.`);
  res.status(201).json(await repo.saveRaster(x));
});
r.put('/rasters/:id', async (req, res) => {
  const old = await repo.getRaster(req.params.id);
  if (!old) return res.status(404).json({ error: 'Lapisan tidak ditemukan.' });
  const saved = await repo.saveRaster(repo.cleanRaster(await rasterBody(req.body || {}, old), old));
  if (old.url !== saved.url) await up.removeIfUploaded(old.url);
  res.json(saved);
});
r.delete('/rasters/:id', async (req, res) => {
  const old = await repo.getRaster(req.params.id);
  if (!old) return res.status(404).json({ error: 'Lapisan tidak ditemukan.' });
  await repo.deleteRaster(old.id);
  await up.removeIfUploaded(old.url);
  res.json({ ok: true });
});

// ======================= VAZZA =======================
const vazza = require('../vazza');
r.get('/vazza', async (req, res) => res.json({
  pengaturan: await vazza.getSettings(), osm: await vazza.getOsmMeta(), kategori: vazza.KATEGORI,
  fasilitas: await vazza.listFasilitas({ semua: true }),
}));
r.put('/vazza', async (req, res) => res.json(await vazza.updateSettings(req.body || {})));
r.post('/vazza/fasilitas', async (req, res) => res.status(201).json(await vazza.saveFasilitas(req.body || {})));
r.put('/vazza/fasilitas/:id', async (req, res) => res.json(await vazza.saveFasilitas(req.body || {}, req.params.id)));
r.delete('/vazza/fasilitas/:id', async (req, res) => {
  if (!(await vazza.deleteFasilitas(req.params.id))) return res.status(404).json({ error: 'Fasilitas tidak ditemukan.' });
  res.json({ ok: true });
});
// ambil ulang dari OpenStreetMap (bisa sampai ~50 detik)
r.post('/vazza/osm', async (req, res) => res.json(await vazza.refreshFromOsm()));

module.exports = r;
