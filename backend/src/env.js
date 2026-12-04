/**
 * Muat backend/.env sederhana (tanpa dependensi). Variabel yang sudah ada di
 * environment (misalnya dari Vercel) tidak ditimpa.
 */
const fs = require('node:fs');
const path = require('node:path');

const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/i);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const env = process.env;
module.exports = {
  ON_VERCEL: !!env.VERCEL,
  SUPABASE_URL: (env.SUPABASE_URL || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '').replace(/\/+$/, ''),
  // kunci rahasia server: "service_role" (format lama) atau "secret key" sb_secret_... (format baru)
  SUPABASE_KEY: (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || '').trim(),
  SUPABASE_BUCKET: env.SUPABASE_BUCKET || 'geoproperti',
};
