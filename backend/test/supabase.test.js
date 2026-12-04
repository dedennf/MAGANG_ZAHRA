/* Uji API end-to-end memakai driver Supabase (dengan tiruan Supabase lokal). Jalankan: npm test */
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { createFakeSupabase } = require('./fake-supabase');
const { createSupabaseStore } = require('../src/store/supabase');
const { setStore } = require('../src/store');

process.env.ADMIN_USER = 'admin';
process.env.ADMIN_PASSWORD = 'rahasia-uji-123';

const fake = createFakeSupabase();
const BUCKET = 'geoproperti';

before(async () => {
  const url = await fake.start();
  setStore(createSupabaseStore({ url, key: 'kunci-uji', bucket: BUCKET, client: fake.client }));
});

require('./suite')({ cleanup: () => fake.stop() });

test('Supabase: bucket publik dibuat, impor lewat fungsi database, data dibaca per halaman', async () => {
  assert.equal(fake.buckets.get(BUCKET)?.public, true);
  assert.ok(fake.calls.rpc >= 1, 'import CSV memakai fungsi import_listings');
  assert.ok(fake.calls.pages >= 1);
  assert.ok(fake.db.settings.get('seeded'));
});

test('Supabase: tabel belum dibuat memberi pesan yang jelas', async () => {
  const broken = { ...fake.client, from: () => ({ select: () => ({ limit: async () => ({ data: null, error: { code: 'PGRST205', message: 'schema cache' } }) }) }) };
  const s = createSupabaseStore({ url: 'http://127.0.0.1:1', key: 'x', bucket: BUCKET, client: broken });
  await assert.rejects(s.init(), (e) => e.status === 503 && /schema\.sql/.test(e.message));
});
