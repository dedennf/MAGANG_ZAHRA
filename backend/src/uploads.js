/**
 * Penyimpanan file unggahan. Nama file dibuat ulang oleh server (tidak memakai
 * nama asli) supaya aman dari path traversal, dan ekstensi dibatasi per jenis.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const multer = require('multer');
const { UPLOAD_DIR } = require('./paths');
const { ValidationError } = require('./repo');

const KINDS = {
  model:  { dir: 'models',  ext: ['.glb'],                                   maxMB: 150 },
  poster: { dir: 'models',  ext: ['.jpg', '.jpeg', '.png', '.webp'],         maxMB: 5 },
  raster: { dir: 'rasters', ext: ['.png', '.jpg', '.jpeg', '.webp'],         maxMB: 80 },
  logo:   { dir: 'logo',    ext: ['.png', '.jpg', '.jpeg', '.webp', '.svg'], maxMB: 5 },
  csv:    { dir: null,      ext: ['.csv', '.txt'],                           maxMB: 10 },
  geojson:{ dir: null,      ext: ['.geojson', '.json'],                      maxMB: 30 },
};

/** Middleware multer untuk field-field tertentu. kinds: { namaField: 'model' | ... } */
function accept(kinds) {
  const maxMB = Math.max(...Object.values(kinds).map((k) => KINDS[k].maxMB));
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMB * 1024 * 1024, files: Object.keys(kinds).length },
    fileFilter: (req, file, cb) => {
      const kind = kinds[file.fieldname];
      if (!kind) return cb(new ValidationError(`Field file "${file.fieldname}" tidak dikenal.`));
      const ext = path.extname(file.originalname).toLowerCase();
      if (!KINDS[kind].ext.includes(ext)) {
        return cb(new ValidationError(`Format ${ext || '(tanpa ekstensi)'} tidak didukung. Gunakan: ${KINDS[kind].ext.join(', ')}`));
      }
      cb(null, true);
    },
  }).fields(Object.keys(kinds).map((name) => ({ name, maxCount: 1 })));
}

function fileOf(req, field) {
  return req.files?.[field]?.[0] || null;
}

/** Simpan file dari memori ke storage/uploads/<dir>/, kembalikan URL publiknya. */
function save(file, kind) {
  const k = KINDS[kind];
  if (file.size > k.maxMB * 1024 * 1024) throw new ValidationError(`Ukuran file maksimal ${k.maxMB} MB.`);
  const ext = path.extname(file.originalname).toLowerCase();
  if (kind === 'model' && file.buffer.subarray(0, 4).toString('latin1') !== 'glTF') {
    throw new ValidationError('File bukan GLB yang valid (header glTF tidak ditemukan).');
  }
  const dir = path.join(UPLOAD_DIR, k.dir);
  fs.mkdirSync(dir, { recursive: true });
  const name = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(dir, name), file.buffer);
  return `uploads/${k.dir}/${name}`;
}

/** Hapus file lama, hanya kalau memang berada di folder uploads (file contoh bawaan tidak disentuh). */
function removeIfUploaded(url) {
  if (!url || !url.startsWith('uploads/')) return;
  const p = path.resolve(UPLOAD_DIR, url.slice('uploads/'.length));
  if (!p.startsWith(UPLOAD_DIR + path.sep)) return;
  fs.rm(p, { force: true }, () => {});
}

module.exports = { accept, fileOf, save, removeIfUploaded, KINDS };
