/**
 * Vercel Function: semua permintaan /api/* diarahkan ke sini (lihat vercel.json),
 * lalu ditangani aplikasi Express yang sama dengan server lokal.
 * Data disimpan di Supabase (atur SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di Vercel).
 */
const { createApp } = require('../backend/src/app');

module.exports = createApp();
