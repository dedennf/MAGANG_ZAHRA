'use strict';
/* Uji pemetaan tag OpenStreetMap ke kategori peta Vazza (scripts/ambil-osm.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { classify, QUERY } = require('../../scripts/ambil-osm.js');

test('tag OSM masuk ke kategori dan tipe yang benar', () => {
  const cek = [
    [{ amenity: 'school', name: 'SDN Pakujaya 01' }, ['pendidikan', 'SD']],
    [{ amenity: 'school', name: 'SMP Negeri 12 Tangerang Selatan' }, ['pendidikan', 'SMP']],
    [{ amenity: 'school', name: 'SMK Bina Insan' }, ['pendidikan', 'SMA']],
    [{ amenity: 'school', name: 'TK Islam Al Azhar' }, ['pendidikan', 'TK']],
    [{ amenity: 'place_of_worship', religion: 'muslim', name: 'Musholla Al Ikhlas' }, ['ibadah', 'Musala']],
    [{ amenity: 'place_of_worship', religion: 'muslim', name: 'Masjid Raya' }, ['ibadah', 'Masjid']],
    [{ amenity: 'place_of_worship', religion: 'christian' }, ['ibadah', 'Gereja']],
    [{ amenity: 'clinic', name: 'Puskesmas Pakujaya' }, ['kesehatan', 'Puskesmas']],
    [{ shop: 'convenience', name: 'Indomaret' }, ['belanja', 'Minimarket']],
    [{ railway: 'station', name: 'Stasiun Jurangmangu' }, ['transportasi', 'Stasiun KRL']],
    [{ barrier: 'toll_booth' }, ['transportasi', 'Gerbang tol']],
    [{ amenity: 'townhall', name: 'Kantor Kecamatan Serpong Utara' }, ['layanan', 'Kantor kecamatan']],
    [{ amenity: 'fuel', name: 'SPBU Pertamina' }, ['spbu', 'SPBU']],
    [{ amenity: 'atm' }, ['keuangan', 'ATM']],
    [{ leisure: 'park' }, ['ruang', 'Taman']],
  ];
  for (const [tags, harap] of cek) assert.deepEqual(classify(tags), harap, JSON.stringify(tags));
  assert.equal(classify({ amenity: 'restaurant' }), null);
  assert.equal(classify({ office: 'government' }), null); // kantor tanpa nama dilewati
});

test('query memakai titik pusat dan radius', () => {
  assert.match(QUERY, /around:5000,-6\.2395,106\.6765/);
  assert.match(QUERY, /out center tags/);
});
