/**
 * Langkah build di Vercel. Front end tidak perlu di-compile, jadi skrip ini:
 *   1. memeriksa file wajib dan konfigurasi (peringatan jelas di log build)
 *   2. menyalin folder frontend ke folder output "public" yang disajikan Vercel
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const must = ['frontend/index.html', 'frontend/3d.html', 'frontend/js/fasilitas-osm.js', 'frontend/js/inarisk.js', 'frontend/js/jalan.js', 'api/index.js', 'backend/src/app.js'];
const missing = must.filter((f) => !fs.existsSync(path.join(root, f)));
if (missing.length) {
  console.error('File wajib tidak ditemukan:', missing.join(', '));
  process.exit(1);
}

const env = process.env;
if (!env.SUPABASE_URL || !(env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY)) {
  console.warn('[WebGIS Vazza] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diisi.');
  console.warn('[WebGIS Vazza] WebGIS tetap tampil memakai data bawaan, tetapi halaman admin belum bisa dipakai.');
}
if (!env.ADMIN_PASSWORD) {
  console.warn('[WebGIS Vazza] ADMIN_PASSWORD belum diisi. Isi sebelum login admin pertama kali.');
}
const out = path.join(root, 'public');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'frontend'), out, { recursive: true });
const n = fs.readdirSync(out, { recursive: true }).length;
console.log(`[WebGIS Vazza] Build selesai. ${n} file front end disalin ke folder public.`);
