/**
 * Server lokal WebGIS Vazza Living (npm start dari akar repo)
 *   /            -> front end (folder ../frontend)
 *   /admin/      -> halaman admin untuk mengganti data
 *   /api/...     -> API publik
 *   /api/admin/  -> API admin (wajib login)
 *   /uploads/... -> file yang diunggah lewat admin (mode lokal)
 *
 * Tanpa konfigurasi Supabase, data disimpan di backend/storage (SQLite + file).
 * Dengan SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di backend/.env, server lokal
 * memakai database dan storage Supabase yang sama dengan versi online.
 */
const { createApp } = require('./src/app');
const { getStore } = require('./src/store');
const { getAccount } = require('./src/auth');

const app = createApp({ serveStatic: true });
const PORT = Number(process.env.PORT) || 3000;

if (require.main === module) {
  app.listen(PORT, async () => {
    console.log(`WebGIS Vazza Living jalan di http://localhost:${PORT}`);
    console.log(`Halaman admin:       http://localhost:${PORT}/admin/`);
    try {
      console.log(`Penyimpanan:         ${getStore().name === 'supabase' ? 'Supabase' : 'lokal (backend/storage)'}`);
      await getAccount(); // buat akun admin sekarang supaya password awal langsung tercetak
    } catch (e) { console.error('Penyimpanan belum siap:', e.message); }
  });
}

module.exports = app;
