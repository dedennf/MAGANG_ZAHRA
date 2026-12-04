/**
 * Langkah build di Vercel. Front end tidak perlu di-build (file statis di folder frontend),
 * jadi skrip ini hanya memeriksa konfigurasi dan memberi peringatan yang jelas di log build.
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const must = ['frontend/index.html', 'frontend/data/konten.json', 'api/index.js', 'backend/src/app.js'];
const missing = must.filter((f) => !fs.existsSync(path.join(root, f)));
if (missing.length) {
  console.error('File wajib tidak ditemukan:', missing.join(', '));
  process.exit(1);
}

const env = process.env;
if (!env.SUPABASE_URL || !(env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY)) {
  console.warn('[GeoProperti] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diisi.');
  console.warn('[GeoProperti] Web tetap tampil memakai data contoh, tetapi halaman admin belum bisa dipakai.');
}
if (!env.ADMIN_PASSWORD) {
  console.warn('[GeoProperti] ADMIN_PASSWORD belum diisi. Isi sebelum login admin pertama kali.');
}
console.log('[GeoProperti] Build selesai. Front end disajikan dari folder frontend.');
