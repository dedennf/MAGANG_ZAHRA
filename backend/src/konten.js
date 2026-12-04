/**
 * Teks artikel di web (latar belakang, penjelasan lapisan peta, analisis, penutup).
 * Bentuk datanya mengikuti frontend/data/konten.json. Masukan dari admin dibersihkan
 * dengan cara mengikuti bentuk template itu: kunci asing dibuang, teks dipotong,
 * daftar dibatasi jumlahnya. Teks ditampilkan front end dengan di-escape, jadi aman dari HTML.
 */
const fs = require('node:fs');
const path = require('node:path');
const { FRONTEND_DIR } = require('./paths');

class ValidationError extends Error {
  constructor(msg) { super(msg); this.status = 400; }
}

const TEMPLATE = JSON.parse(fs.readFileSync(path.join(FRONTEND_DIR, 'data', 'konten.json'), 'utf8'));
const MAX_TEXT = 4000;
const MAX_ITEMS = 30;

function cleanBy(tpl, val, where) {
  if (Array.isArray(tpl)) {
    if (val == null) return [];
    if (!Array.isArray(val)) throw new ValidationError(`${where} harus berupa daftar.`);
    return val.slice(0, MAX_ITEMS).map((v, i) => cleanBy(tpl[0], v, `${where} ke-${i + 1}`))
      .filter((v) => v !== '' && !(typeof v === 'object' && Object.values(v).every((x) => x === '' || x == null)));
  }
  if (tpl !== null && typeof tpl === 'object') {
    const src = val && typeof val === 'object' ? val : {};
    return Object.fromEntries(Object.keys(tpl).map((k) => [k, cleanBy(tpl[k], src[k], `${where}.${k}`)]));
  }
  if (typeof tpl === 'boolean') return !!val;
  if (typeof tpl === 'number') {
    if (val === '' || val == null) return 0;
    const n = Number(String(val).replace(',', '.'));
    if (!Number.isFinite(n)) throw new ValidationError(`${where} harus angka.`);
    return Math.max(0, Math.min(100, n));
  }
  return val == null ? '' : String(val).replace(/\r\n?/g, '\n').trim().slice(0, MAX_TEXT);
}

const cleanKonten = (b) => cleanBy(TEMPLATE, b, 'konten');
const defaultKonten = () => structuredClone(TEMPLATE);

module.exports = { cleanKonten, defaultKonten };
