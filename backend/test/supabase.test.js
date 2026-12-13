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

test('Supabase: bucket publik dibuat, data dibaca per halaman', async () => {
  assert.equal(fake.buckets.get(BUCKET)?.public, true);
  assert.ok(fake.calls.pages >= 1);
  assert.ok(fake.db.settings.get('seeded'));
});

test('Supabase: tabel belum dibuat memberi pesan yang jelas', async () => {
  const broken = { ...fake.client, from: () => ({ select: () => ({ limit: async () => ({ data: null, error: { code: 'PGRST205', message: 'schema cache' } }) }) }) };
  const s = createSupabaseStore({ url: 'http://127.0.0.1:1', key: 'x', bucket: BUCKET, client: broken });
  await assert.rejects(s.init(), (e) => e.status === 503 && /schema\.sql/.test(e.message));
});

test('Supabase: salah isi URL atau kunci langsung diberi pesan yang jelas', () => {
  const { createSupabaseStore: mk, keyProblem, explain } = require('../src/store/supabase');
  const jwt = (role) => ['e30', Buffer.from(JSON.stringify({ role })).toString('base64url'), 'x'].join('.');
  assert.equal(keyProblem(jwt('anon')), 'anon');
  assert.equal(keyProblem(jwt('service_role')), null);
  assert.equal(keyProblem('sb_publishable_abc'), 'publishable');
  assert.equal(keyProblem('sb_secret_abc'), null);
  assert.throws(() => mk({ url: 'https://abc.supabase.co', key: jwt('anon'), bucket: 'b' }), (e) => e.status === 503 && /anon/.test(e.message));
  assert.throws(() => mk({ url: 'https://supabase.com/dashboard/project/abc', key: 'sb_secret_x', bucket: 'b' }), (e) => e.expose && /Project URL/.test(e.message));
  assert.ok(mk({ url: 'https://abc.supabase.co', key: 'sb_secret_x', bucket: 'b' }));
  assert.match(explain({ message: 'Invalid API key' }, 'x'), /service_role/);
  assert.match(explain({ message: 'TypeError: fetch failed' }, 'x'), /Project URL/);
  assert.match(explain({ message: 'new row violates row-level security policy' }, 'x'), /anon/);
  assert.match(explain({ message: 'permission denied for table settings' }, 'cek tabel'), /schema\.sql.*Detail saat cek tabel: permission denied/);
  // proyek di-pause: Supabase menjawab halaman HTML Cloudflare, pesan harus ringkas dan tanpa HTML
  const html = '<!DOCTYPE html><html><head><title>supabase.co | 526: Invalid SSL certificate</title></head><body>Error code 526 ... x.hibernation-pool-ap-southeast-1.supabase.com</body></html>';
  const pesan = explain({ message: html }, 'cek tabel');
  assert.match(pesan, /di-pause.*Restore project/);
  assert.match(pesan, /error 526 dari hibernation pool/);
  assert.doesNotMatch(pesan, /<html|<!DOCTYPE/i);
});
