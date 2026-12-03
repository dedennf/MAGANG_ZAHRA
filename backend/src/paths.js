const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const STORAGE_DIR = process.env.STORAGE_DIR ? path.resolve(process.env.STORAGE_DIR) : path.join(ROOT, 'storage');
const UPLOAD_DIR = path.join(STORAGE_DIR, 'uploads');
const FRONTEND_DIR = path.resolve(ROOT, '..', 'frontend');

module.exports = { ROOT, STORAGE_DIR, UPLOAD_DIR, FRONTEND_DIR };
