/**
 * Jenis file yang boleh diunggah. Nama file selalu dibuat ulang oleh server
 * (tidak memakai nama asli) dan ekstensinya dibatasi per jenis.
 * maxMB untuk mode Supabase juga dibatasi batas bucket (paket gratis: 50 MB per file).
 */
const path = require('node:path');
const crypto = require('node:crypto');

const KINDS = {
  model:   { dir: 'models',  ext: ['.glb'],                                   maxMB: 150 },
  poster:  { dir: 'models',  ext: ['.jpg', '.jpeg', '.png', '.webp'],         maxMB: 5 },
  raster:  { dir: 'rasters', ext: ['.png', '.jpg', '.jpeg', '.webp'],         maxMB: 80 },
  logo:    { dir: 'logo',    ext: ['.png', '.jpg', '.jpeg', '.webp', '.svg'], maxMB: 5 },
  csv:     { dir: 'tmp',     ext: ['.csv', '.txt'],                           maxMB: 10 },
  geojson: { dir: 'tmp',     ext: ['.geojson', '.json'],                      maxMB: 30 },
};

const MIME = {
  '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.csv': 'text/csv', '.txt': 'text/plain',
  '.geojson': 'application/geo+json', '.json': 'application/json',
};

/** Buat path penyimpanan baru, mis. "models/m3k2x9-1a2b3c4d.glb" */
function newPath(kind, originalName) {
  const ext = path.extname(String(originalName || '')).toLowerCase();
  return `${KINDS[kind].dir}/${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}${ext}`;
}

/** Path aman: hanya folder yang dikenal, nama acak, ekstensi sesuai jenis. */
function validPathFor(kind, p) {
  const k = KINDS[kind];
  return !!k && typeof p === 'string' && new RegExp(`^${k.dir}/[a-z0-9]+-[a-f0-9]{8}\\.[a-z]+$`).test(p) && k.ext.includes(path.extname(p));
}

module.exports = { KINDS, MIME, newPath, validPathFor };
