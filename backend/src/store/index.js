/**
 * Memilih mode penyimpanan:
 *   - SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY ada  -> Supabase (online, Vercel)
 *   - tidak ada dan bukan di Vercel                  -> SQLite + disk (lokal)
 *   - di Vercel tanpa konfigurasi Supabase           -> error yang jelas (disk Vercel tidak permanen)
 */
const env = require('../env');
const { ConfigError } = require('./supabase');

let store;
function getStore() {
  if (store) return store;
  if (env.SUPABASE_URL && env.SUPABASE_KEY) {
    store = require('./supabase').createSupabaseStore({ url: env.SUPABASE_URL, key: env.SUPABASE_KEY, bucket: env.SUPABASE_BUCKET });
  } else if (env.ON_VERCEL) {
    throw new ConfigError('Supabase belum dikonfigurasi. Isi SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di Environment Variables Vercel.');
  } else {
    store = require('./sqlite').createSqliteStore();
  }
  return store;
}

/** Hanya untuk pengujian: pasang store buatan sendiri. */
function setStore(s) { store = s; }

module.exports = { getStore, setStore, ConfigError };
