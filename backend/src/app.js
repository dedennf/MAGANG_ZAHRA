/**
 * Aplikasi Express WebGIS Vazza Living (tanpa listen).
 *   - lokal  : backend/server.js memanggil createApp({ serveStatic: true })
 *   - Vercel : api/index.js memakai createApp() sebagai Vercel Function,
 *              file statis disajikan langsung oleh Vercel dari folder frontend
 */
require('./env');
const fs = require('node:fs');
const express = require('express');
const { FRONTEND_DIR, UPLOAD_DIR } = require('./paths');
const env = require('./env');

function createApp({ serveStatic = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.ON_VERCEL ? true : 'loopback');

  // Header keamanan dasar
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use('/api/admin', require('./routes/admin'));
  app.use('/api', require('./routes/public'));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));

  if (serveStatic) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    app.use('/uploads', express.static(UPLOAD_DIR, {
      maxAge: '7d',
      setHeaders: (res, p) => { if (p.endsWith('.svg')) res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'"); },
    }));
    app.use(express.static(FRONTEND_DIR, { extensions: ['html'] }));
  }

  // Penanganan error terpusat: pesan rapi dalam bahasa Indonesia
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Data terlalu besar.' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Format JSON tidak valid.' });
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    const pesan = status < 500 || err.expose ? err.message : 'Terjadi kesalahan di server.';
    res.status(status).json({ error: pesan });
  });

  return app;
}

module.exports = { createApp };
