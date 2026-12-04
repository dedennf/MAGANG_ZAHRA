/**
 * Alur unggah dua langkah (sama untuk mode lokal dan Supabase):
 *   1. Admin minta izin unggah: POST /api/admin/uploads { kind, name, size, type }
 *      -> server cek jenis & ukuran, buat nama file acak, kembalikan URL tujuan PUT.
 *   2. Browser mengirim file langsung ke URL itu (Supabase Storage atau API lokal).
 *   3. Saat data disimpan, server memeriksa file benar-benar ada, ukurannya sesuai,
 *      dan isinya cocok (GLB harus diawali header "glTF").
 */
const { getStore } = require('./store');
const { KINDS, MIME, newPath, validPathFor } = require('./kinds');
const { ValidationError } = require('./repo');

const MB = 1024 * 1024;
const files = () => getStore().files;

async function startUpload({ kind, name, size }) {
  const k = KINDS[kind];
  if (!k) throw new ValidationError('Jenis file tidak dikenal.');
  const ext = (String(name || '').match(/\.[A-Za-z0-9]+$/) || [''])[0].toLowerCase();
  if (!k.ext.includes(ext)) throw new ValidationError(`Format ${ext || '(tanpa ekstensi)'} tidak didukung. Gunakan: ${k.ext.join(', ')}`);
  const n = Number(size);
  if (!Number.isFinite(n) || n <= 0) throw new ValidationError('File kosong.');
  if (n > k.maxMB * MB) throw new ValidationError(`Ukuran file maksimal ${k.maxMB} MB.`);
  const path = newPath(kind, name);
  const upload = await files().createUpload({ path, contentType: MIME[ext], maxBytes: k.maxMB * MB });
  return { path, url: files().publicUrl(path), upload };
}

/**
 * Terima URL file untuk disimpan ke data.
 * - sama dengan nilai lama  -> dipakai apa adanya
 * - file unggahan baru      -> dicek ada, ukuran, dan isinya
 */
async function acceptFile(url, kind, oldUrl) {
  if (!url || url === oldUrl) return oldUrl || null;
  const p = files().pathFromUrl(url);
  if (!p || !validPathFor(kind, p)) throw new ValidationError('File belum diunggah dengan benar. Coba pilih ulang filenya.');
  const st = await files().stat(p);
  if (!st) throw new ValidationError('File unggahan tidak ditemukan. Coba unggah ulang.');
  if (st.size > KINDS[kind].maxMB * MB) {
    await files().remove(p);
    throw new ValidationError(`Ukuran file maksimal ${KINDS[kind].maxMB} MB.`);
  }
  if (kind === 'model') {
    const head = await files().readHead(p, 4);
    if (!head || head.toString('latin1') !== 'glTF') {
      await files().remove(p);
      throw new ValidationError('File bukan GLB yang valid (header glTF tidak ditemukan).');
    }
  }
  return url;
}

/** Baca file sementara (CSV/GeoJSON) lalu hapus. */
async function takeTempText(kind, p) {
  if (!validPathFor(kind, p)) throw new ValidationError('File belum diunggah dengan benar.');
  const st = await files().stat(p);
  if (!st) throw new ValidationError('File unggahan tidak ditemukan. Coba unggah ulang.');
  try {
    if (st.size > KINDS[kind].maxMB * MB) throw new ValidationError(`Ukuran file maksimal ${KINDS[kind].maxMB} MB.`);
    return await files().readText(p);
  } finally {
    await files().remove(p);
  }
}

/** Hapus file lama, hanya kalau memang hasil unggahan (file contoh bawaan tidak disentuh). */
async function removeIfUploaded(url) {
  const p = files().pathFromUrl(url);
  if (p) await files().remove(p);
}

module.exports = { startUpload, acceptFile, takeTempText, removeIfUploaded };
