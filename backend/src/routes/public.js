/** API publik (dibaca front end). Bentuk respons = docs/API_CONTRACT.md */
const express = require('express');
const repo = require('../repo');

const r = express.Router();
const META = { sumber: 'Database GeoProperti' };

r.get('/health', (req, res) => res.json({ ok: true }));
r.get('/identity', (req, res) => res.json(repo.getIdentity()));
r.get('/grid', (req, res) => res.json(repo.getGrid()));
r.get('/listings', (req, res) => res.json({ meta: META, data: repo.listListings() }));
r.get('/models', (req, res) => res.json({ meta: META, data: repo.listModels() }));
r.get('/rasters', (req, res) => res.json({ meta: META, data: repo.listRasters() }));

module.exports = r;
