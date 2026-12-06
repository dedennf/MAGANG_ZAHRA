/** Kolom tiap tabel, dipakai kedua mode penyimpanan (SQLite dan Supabase). */
const COLS = {
  listings: ['id', 'nama', 'tipe', 'tahun', 'zona', 'lat', 'lng', 'luas_tanah', 'luas_bangunan', 'harga_m2', 'harga_total'],
  models: ['id', 'nama', 'file', 'poster', 'lat', 'lng', 'tipe', 'deskripsi', 'akuisisi', 'hotspots', 'urutan'],
  rasters: ['id', 'nama', 'jenis', 'format', 'url', 'bounds', 'tms', 'max_zoom', 'legenda', 'tanggal'],
  fasilitas: ['id', 'kategori', 'tipe', 'nama', 'lat', 'lng', 'sumber', 'osm_ref', 'catatan', 'tampil', 'terverifikasi', 'disunting'],
};
/** Kolom berisi objek/array (SQLite: teks JSON, Postgres: jsonb). */
const JSON_COLS = { models: ['akuisisi', 'hotspots'], rasters: ['bounds', 'legenda'] };
/** Kolom ya/tidak (SQLite: 0/1, Postgres: boolean). */
const BOOL_COLS = { rasters: ['tms'], fasilitas: ['tampil', 'terverifikasi', 'disunting'] };

module.exports = { COLS, JSON_COLS, BOOL_COLS };
