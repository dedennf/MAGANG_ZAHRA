/** API publik (dibaca front end). Bentuk respons = docs/API_CONTRACT.md */
const express = require('express');
const repo = require('../repo');
const { ensureSeeded } = require('../seed');
const vazza = require('../vazza');

const r = express.Router();
const META = { sumber: 'Database GeoProperti' };

// health ikut memeriksa penyimpanan: bila database belum siap, front end otomatis memakai data statis
r.get('/health', async (req, res) => {
  try { await ensureSeeded(); res.json({ ok: true }); } catch (e) {
    if (!e.expose) console.error('[GeoProperti] Penyimpanan belum siap:', e);
    res.status(503).json({ ok: false, error: e.expose ? e.message : `Penyimpanan belum siap: ${e.message}` });
  }
});
r.get('/identity', async (req, res) => res.json(await repo.getIdentity()));
r.get('/konten', async (req, res) => res.json(await repo.getKonten()));
r.get('/grid', async (req, res) => res.json(await repo.getGrid()));
r.get('/listings', async (req, res) => res.json({ meta: META, data: await repo.listListings() }));
r.get('/models', async (req, res) => res.json({ meta: META, data: await repo.listModels() }));
r.get('/rasters', async (req, res) => res.json({ meta: META, data: await repo.listRasters() }));
// WebGIS Vazza: pengaturan lokasi + fasilitas yang ditampilkan. Peta memakai data statis bila ini gagal.
r.get('/vazza', async (req, res) => res.json(await vazza.getPublic()));

module.exports = r;
