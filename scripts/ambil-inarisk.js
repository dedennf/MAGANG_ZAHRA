/**
 * Ambil cuplikan bahaya bencana inaRISK BNPB di sekitar Vazza Living
 * lalu tulis ke frontend/js/inarisk.js (data cadangan bila server tidak bisa diakses).
 * Jalankan: node scripts/ambil-inarisk.js
 * Di admin, hal yang sama dilakukan tombol "Perbarui dari inaRISK" (dijalankan di browser).
 */
const fs = require('node:fs');
const path = require('node:path');
const inarisk = require('../frontend/js/inarisk-ambil.js');
const { DEFAULT_VAZZA } = require('../backend/src/vazza');

const OUT = path.join(__dirname, '..', 'frontend', 'js', 'inarisk.js');

(async () => {
  const c = DEFAULT_VAZZA.pusat;
  const data = await inarisk.ambil({ center: [c.lat, c.lng], radius: DEFAULT_VAZZA.radius_osm, tries: 6, timeoutMs: 30000, paralel: 2,
    onProgress: (a, b) => process.stdout.write(`\r${a}/${b} permintaan selesai`) });
  process.stdout.write('\n');
  const head = '/* Cuplikan inaRISK BNPB, dibuat oleh scripts/ambil-inarisk.js. Jangan diedit manual. */\n';
  fs.writeFileSync(OUT, `${head}window.VAZZA_INARISK = ${JSON.stringify(data)};\n`);
  const hit = {};
  for (const ch of data.grid.kelas) if (ch !== ' ') hit[ch] = (hit[ch] || 0) + 1;
  console.log('kelas grid (0 tidak terpetakan, 1 rendah, 2 sedang, 3 tinggi):', hit);
  console.log('titik pusat:', data.titik.map((t) => `${t.label} ${t.nilai ?? '-'} (${inarisk.KELAS[t.kelas] ?? 'gagal'})`).join(', '));
  console.log('ditulis ke', path.relative(process.cwd(), OUT));
})().catch((e) => { console.error(e.message); process.exit(1); });
