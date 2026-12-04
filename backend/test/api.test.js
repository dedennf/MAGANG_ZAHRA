/* Uji API end-to-end dengan penyimpanan lokal sementara. Jalankan: npm test */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'geoproperti-'));
process.env.STORAGE_DIR = tmp;
process.env.ADMIN_USER = 'admin';
process.env.ADMIN_PASSWORD = 'rahasia-uji-123';
delete process.env.SUPABASE_URL;

require('./suite')({ cleanup: () => fs.rmSync(tmp, { recursive: true, force: true }) });
