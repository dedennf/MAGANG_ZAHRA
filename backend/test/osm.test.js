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
    // nama mengoreksi tag OSM yang keliru
    [{ amenity: 'hospital', name: 'Puskesmas Ciledug' }, ['kesehatan', 'Puskesmas']],
    [{ amenity: 'hospital', name: 'Bidan Ani' }, ['kesehatan', 'Klinik']],
    [{ amenity: 'hospital', name: 'RS Insan Permata' }, ['kesehatan', 'Rumah sakit']],
    [{ amenity: 'university', name: 'SMP Islam Terpadu An Nuqthah' }, ['pendidikan', 'SMP']],
    [{ amenity: 'university', name: 'Binus University' }, ['pendidikan', 'Kampus']],
    [{ amenity: 'place_of_worship', name: 'Gereja Santa Bernadet' }, ['ibadah', 'Gereja']],
    [{ amenity: 'office', office: 'government', name: 'Kantor Lurah Parigi' }, ['layanan', 'Kantor kelurahan']],
    [{ office: 'government', name: 'Kantor Camat Serpong Utara' }, ['layanan', 'Kantor kecamatan']],
  ];
  for (const [tags, harap] of cek) assert.deepEqual(classify(tags), harap, JSON.stringify(tags));
  assert.equal(classify({ amenity: 'restaurant' }), null);
  assert.equal(classify({ amenity: 'marketplace', name: 'Toko Satria Jaya' }), null);
  assert.equal(classify({ office: 'government' }), null); // kantor tanpa nama dilewati
});

test('query memakai titik pusat dan radius', () => {
  assert.match(QUERY, /around:5000,-6\.257708,106\.684198/);
  assert.match(QUERY, /out center tags/);
});
