/**
 * Server GeoProperti
 *   /            -> front end (folder ../frontend)
 *   /admin/      -> halaman admin untuk mengganti data
 *   /api/...     -> API publik
 *   /api/admin/  -> API admin (wajib login)
 *   /uploads/... -> file yang diunggah lewat admin
 */
const fs = require('node:fs');
const path = require('node:path');

// Muat .env sederhana kalau ada (tanpa dependensi tambahan)
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/i);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const express = require('express');
const multer = require('multer');
const { FRONTEND_DIR, UPLOAD_DIR } = require('./src/paths');
const auth = require('./src/auth');

auth.initAdmin();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');

// Header keamanan dasar
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
app.use('/api/admin', require('./src/routes/admin'));
app.use('/api', require('./src/routes/public'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
app.use('/uploads', express.static(UPLOAD_DIR, {
  maxAge: '7d',
  setHeaders: (res, p) => { if (p.endsWith('.svg')) res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'"); },
}));
app.use(express.static(FRONTEND_DIR, { extensions: ['html'] }));

// Penanganan error terpusat: pesan rapi dalam bahasa Indonesia
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Ukuran file terlalu besar.' : `Gagal unggah: ${err.message}`;
    return res.status(400).json({ error: msg });
  }
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Data terlalu besar.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Format JSON tidak valid.' });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Terjadi kesalahan di server.' : err.message });
});

const PORT = Number(process.env.PORT) || 3000;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`GeoProperti jalan di http://localhost:${PORT}`);
    console.log(`Halaman admin:       http://localhost:${PORT}/admin/`);
  });
}

module.exports = app;
