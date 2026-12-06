# Kontrak API

Back end (`backend/`) menyediakan endpoint di bawah dengan **bentuk respons yang sama** seperti
file statis di `frontend/data/`. Dengan `DATA_MODE: 'auto'` (bawaan), front end otomatis memakai API
kalau back end berjalan, dan kembali ke file statis kalau tidak.

## `GET /api/identity`
Identitas pembuat: `{ nama, panggilan, nim, prodi, fakultas, universitas, email, tempat_magang,
divisi_magang, periode_magang, pembimbing_akademik, pembimbing_lapangan, logo_kampus, foto }`.

## `GET /api/grid`
GeoJSON `FeatureCollection` grid heksagon.

```json
{
  "type": "FeatureCollection",
  "meta": { "sumber": "...", "dibuat": "2026-12-03", "tahun": [2021, 2022, 2023, 2024, 2025], "tipe": ["rumah", "ruko", "kavling"] },
  "features": [{
    "type": "Feature",
    "properties": {
      "id": "HX-001",
      "zona": "Barat",
      "jumlah_listing": 12,
      "harga_m2": { "rumah": { "2021": 15000000, "2025": 18000000 }, "ruko": { }, "kavling": { } }
    },
    "geometry": { "type": "Polygon", "coordinates": [[[106.68, -6.30], "..."]] }
  }]
}
```

## `GET /api/listings`
```json
{
  "meta": { "...": "..." },
  "data": [{
    "id": "LS-001", "nama": "...", "tipe": "rumah|ruko|kavling", "tahun": 2024,
    "zona": "Pusat", "lat": -6.27, "lng": 106.72,
    "luas_tanah": 120, "luas_bangunan": 150,
    "harga_m2": 20000000, "harga_total": 2400000000
  }]
}
```

Satuan harga: Rupiah. Koordinat: WGS84 (EPSG:4326).

## `GET /api/models`
Sama dengan `frontend/data/models.json`: `{ meta, data: [{ id, nama, file, poster, lat, lng, tipe, deskripsi, akuisisi: { tanggal, wahana, jumlah_foto, gsd_cm, jumlah_face, software }, hotspots: [{ posisi, normal, label }] }] }`.
`file` berupa URL `.glb`.

## `GET /api/rasters`
Sama dengan `frontend/data/rasters.json`: `{ meta, data: [{ id, nama, jenis: "ortho"|"dem", format: "image"|"tiles", url, bounds, tms?, max_zoom?, legenda?, tanggal }] }`.

## `GET /api/vazza`
Data WebGIS Vazza Living untuk `/vazza/` dan `/vazza/3d.html`:
`{ meta: { osm: { diambil, radius_m, jumlah, server }, jumlah }, pengaturan: { nama, pusat: { lat, lng }, wilayah: { kota, kecamatan, kelurahan, sumber }, demografi: { penduduk, kepadatan, usia_produktif, tahun, sumber }, radius_osm }, fasilitas: [{ id, cat, type, nama, lat, lng, sumber: "osm"|"survei"|"brosur", terverifikasi }] }`.
Hanya fasilitas yang tidak disembunyikan, urut dari yang terdekat. Bila gagal, halaman memakai data statis (`vazza-data.js`, `fasilitas-osm.js`).

---

## `GET /api/konten`
Teks artikel halaman utama. Bentuk sama dengan `frontend/data/konten.json`. `draft: true` menampilkan label "teks contoh".
Teks mendukung `**tebal**` dan `*miring*`.

## `GET /api/health`
`{ ok: true }` bila penyimpanan siap. Bila Supabase belum diatur atau tabel belum dibuat: status 503 dengan `{ ok: false, error }`.

# API Admin (wajib login)

Semua di bawah `/api/admin`. Login membuat cookie sesi `sid` (HttpOnly, SameSite=Strict).
Setiap permintaan selain GET wajib membawa header `X-Requested-With: fetch`.
Error dikembalikan sebagai `{ "error": "pesan" }`.

| Metode | Path | Keterangan |
|---|---|---|
| POST | `/login` | `{ username, password }` |
| POST | `/logout` | |
| GET | `/me` | cek sesi |
| PUT | `/password` | `{ lama, baru }` (min. 8 karakter) |
| POST | `/uploads` | minta izin unggah `{ kind, name, size }` (lihat di bawah) |
| PUT | `/identity` | ubah identitas (JSON) |
| POST / DELETE | `/identity/logo_kampus`, `/identity/foto` | `{ url }` hasil unggahan / kembalikan bawaan |
| GET / PUT | `/konten` | teks artikel (bentuk sama dengan `frontend/data/konten.json`) |
| GET / POST | `/listings` | daftar / tambah |
| PUT / DELETE | `/listings/:id` | ubah / hapus |
| POST | `/listings/import` | `{ path, mode }`, path hasil unggahan CSV, `mode` = `append` atau `replace` |
| GET | `/listings/export.csv` | unduh semua listing |
| PUT | `/grid` | `{ path }` hasil unggahan GeoJSON, mengganti seluruh grid |
| POST | `/models` | JSON model + `file` (URL .glb hasil unggahan) + `poster` (opsional) |
| PUT / DELETE | `/models/:id` | kirim `file` lama bila tidak diganti, `hapus_poster: true` untuk membuang poster |
| POST | `/rasters` | JSON lapisan + `file_url` (gambar hasil unggahan) atau `format = "tiles"` + `url` |
| PUT / DELETE | `/rasters/:id` | |
| GET / PUT | `/vazza` | pengaturan lokasi, wilayah, demografi (GET juga memuat semua fasilitas, termasuk yang disembunyikan) |
| POST | `/vazza/fasilitas` | tambah fasilitas `{ kategori, tipe, nama, lat, lng, catatan?, tampil?, terverifikasi? }`, sumber `survei` |
| PUT / DELETE | `/vazza/fasilitas/:id` | ubah / hapus. Fasilitas OSM yang diubah ditandai `disunting` dan tidak ditimpa pembaruan OSM |
| POST | `/vazza/osm` | ambil ulang dari OpenStreetMap di sekitar titik pusat (maksimal sekitar 50 detik) |

## Unggah file (dua langkah)
Vercel membatasi body permintaan 4,5 MB, jadi file tidak dikirim lewat API.
1. `POST /api/admin/uploads { kind, name, size }`. `kind`: `model`, `poster`, `raster`, `logo`, `csv`, `geojson`.
   Server mengecek ekstensi dan ukuran, membuat nama file acak, lalu membalas
   `{ path, url, upload: { url, method, headers, sameOrigin } }`.
2. Browser mengirim isi file mentah ke `upload.url` dengan `upload.method` dan `upload.headers`.
   Online: signed upload URL Supabase Storage (berlaku 2 jam). Lokal: `PUT /api/admin/uploads/put?...` bertanda tangan.
3. Simpan data dengan `url` (model, poster, raster, logo) atau `path` (CSV, GeoJSON). Server memeriksa file
   benar-benar ada, ukurannya, dan isinya (GLB wajib berheader `glTF`). File CSV/GeoJSON sementara dihapus setelah dibaca.

Batas ukuran: model 150 MB, gambar foto udara 80 MB, logo/foto/poster 5 MB, CSV 10 MB, GeoJSON 30 MB.
Di paket gratis Supabase setiap file juga dibatasi 50 MB.
