/** API admin: semua perubahan data lewat web. Wajib login. */
const express = require('express');
const auth = require('../auth');
const repo = require('../repo');
const up = require('../uploads');
const { parseCSV, toCSV } = require('../csv');
const { ValidationError } = repo;

const r = express.Router();

// ---------- sesi ----------
r.post('/login', express.json(), auth.login);
r.post('/logout', auth.logout);
r.get('/me', (req, res) => {
  const user = auth.currentUser(req);
  user ? res.json({ user }) : res.status(401).json({ error: 'Belum login.' });
});

// semua route di bawah ini wajib login
r.use(auth.requireAdmin);
r.use(express.json({ limit: '2mb' }));

r.put('/password', auth.changePassword);

/** Untuk form multipart: metadata dikirim sebagai field teks "data" berisi JSON. */
function bodyData(req) {
  if (req.is('multipart/form-data')) {
    try { return JSON.parse(req.body?.data || '{}'); } catch { throw new ValidationError('Data form tidak valid.'); }
  }
  return req.body || {};
}

// ======================= IDENTITAS =======================
r.get('/identity', (req, res) => res.json(repo.getIdentity()));
r.put('/identity', (req, res) => res.json(repo.updateIdentity(req.body || {})));

// unggah logo kampus / foto pembuat
r.post('/identity/:field', up.accept({ file: 'logo' }), (req, res) => {
  const field = req.params.field;
  if (!['logo_kampus', 'foto'].includes(field)) throw new ValidationError('Field tidak dikenal.');
  const f = up.fileOf(req, 'file');
  if (!f) throw new ValidationError('Pilih file gambar dulu.');
  const old = repo.getIdentity()[field];
  const url = up.save(f, 'logo');
  const out = repo.updateIdentity({ [field]: url });
  up.removeIfUploaded(old);
  res.json(out);
});
r.delete('/identity/:field', (req, res) => {
  const field = req.params.field;
  if (!['logo_kampus', 'foto'].includes(field)) throw new ValidationError('Field tidak dikenal.');
  const old = repo.getIdentity()[field];
  const def = field === 'logo_kampus' ? 'assets/logo/logo-upi.png' : null;
  const out = repo.updateIdentity({ [field]: def });
  up.removeIfUploaded(old);
  res.json(out);
});

// ======================= LISTING =======================
r.get('/listings', (req, res) => res.json({ data: repo.listListings() }));
r.post('/listings', (req, res) => res.status(201).json(repo.createListing(req.body || {})));
r.put('/listings/:id', (req, res) => {
  const d = repo.updateListing(req.params.id, req.body || {});
  d ? res.json(d) : res.status(404).json({ error: 'Listing tidak ditemukan.' });
});
r.delete('/listings/:id', (req, res) => {
  repo.deleteListing(req.params.id) ? res.json({ ok: true }) : res.status(404).json({ error: 'Listing tidak ditemukan.' });
});
r.post('/listings/import', up.accept({ file: 'csv' }), (req, res) => {
  const f = up.fileOf(req, 'file');
  if (!f) throw new ValidationError('Pilih file CSV dulu.');
  const rows = parseCSV(f.buffer.toString('utf8'));
  if (!rows.length) throw new ValidationError('CSV kosong atau tidak ada baris data.');
  const mode = req.body?.mode === 'replace' ? 'replace' : 'append';
  const n = repo.importListings(rows, mode);
  res.json({ ok: true, jumlah: n, mode });
});
r.get('/listings/export.csv', (req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="listing.csv"');
  res.send('﻿' + toCSV(repo.listListings(), repo.LISTING_COLS));
});

// ======================= GRID =======================
r.put('/grid', up.accept({ file: 'geojson' }), (req, res) => {
  const f = up.fileOf(req, 'file');
  if (!f) throw new ValidationError('Pilih file GeoJSON dulu.');
  let gj;
  try { gj = JSON.parse(f.buffer.toString('utf8')); } catch { throw new ValidationError('File bukan JSON yang valid.'); }
  res.json(repo.setGrid(gj));
});

// ======================= MODEL 3D =======================
const modelUpload = up.accept({ file: 'model', poster: 'poster' });

r.post('/models', modelUpload, (req, res) => {
  const b = bodyData(req);
  const f = up.fileOf(req, 'file'), p = up.fileOf(req, 'poster');
  if (f) b.file = up.save(f, 'model');
  if (p) b.poster = up.save(p, 'poster');
  const m = repo.cleanModel(b);
  if (repo.getModel(m.id)) throw new ValidationError(`ID ${m.id} sudah dipakai.`);
  res.status(201).json(repo.saveModel(m));
});
r.put('/models/:id', modelUpload, (req, res) => {
  const old = repo.getModel(req.params.id);
  if (!old) return res.status(404).json({ error: 'Model tidak ditemukan.' });
  const b = bodyData(req);
  const f = up.fileOf(req, 'file'), p = up.fileOf(req, 'poster');
  b.file = f ? up.save(f, 'model') : old.file;
  b.poster = p ? up.save(p, 'poster') : (b.hapus_poster ? null : old.poster);
  const saved = repo.saveModel(repo.cleanModel(b, old));
  if (f) up.removeIfUploaded(old.file);
  if (old.poster && old.poster !== saved.poster) up.removeIfUploaded(old.poster);
  res.json(saved);
});
r.delete('/models/:id', (req, res) => {
  const old = repo.getModel(req.params.id);
  if (!old) return res.status(404).json({ error: 'Model tidak ditemukan.' });
  repo.deleteModel(old.id);
  up.removeIfUploaded(old.file);
  up.removeIfUploaded(old.poster);
  res.json({ ok: true });
});

// ======================= RASTER =======================
const rasterUpload = up.accept({ file: 'raster' });

r.post('/rasters', rasterUpload, (req, res) => {
  const b = bodyData(req);
  const f = up.fileOf(req, 'file');
  if (f) { b.url = up.save(f, 'raster'); b.format = 'image'; }
  const x = repo.cleanRaster(b);
  if (repo.getRaster(x.id)) throw new ValidationError(`ID ${x.id} sudah dipakai.`);
  res.status(201).json(repo.saveRaster(x));
});
r.put('/rasters/:id', rasterUpload, (req, res) => {
  const old = repo.getRaster(req.params.id);
  if (!old) return res.status(404).json({ error: 'Lapisan tidak ditemukan.' });
  const b = bodyData(req);
  const f = up.fileOf(req, 'file');
  if (f) { b.url = up.save(f, 'raster'); b.format = 'image'; }
  else if (b.format === old.format && !b.url) b.url = old.url;
  const saved = repo.saveRaster(repo.cleanRaster(b, old));
  if (old.url !== saved.url) up.removeIfUploaded(old.url);
  res.json(saved);
});
r.delete('/rasters/:id', (req, res) => {
  const old = repo.getRaster(req.params.id);
  if (!old) return res.status(404).json({ error: 'Lapisan tidak ditemukan.' });
  repo.deleteRaster(old.id);
  up.removeIfUploaded(old.url);
  res.json({ ok: true });
});

module.exports = r;
