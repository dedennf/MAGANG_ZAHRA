# Kontrak API

Back end (`backend/`) menyediakan endpoint di bawah. Halaman WebGIS (`/` dan `/3d.html`) membaca
`/api/vazza`, `/api/models`, dan `/api/rasters`. Bila API tidak bisa diakses (misalnya halaman dibuka
sebagai file statis), halaman memakai data cadangan di `frontend/js/vazza-data.js` dan `frontend/js/fasilitas-osm.js`.

## `GET /api/vazza`
Satu paket untuk halaman peta dan halaman 3D:

```json
{
  "meta": { "osm": { "diambil": "2026-12-06", "radius_m": 5000, "jumlah": 775, "server": "..." }, "jumlah": 775 },
  "pengaturan": {
    "nama": "Vazza Living at Graha Raya", "pusat": { "lat": -6.257708, "lng": 106.684198 },
    "wilayah": { "kota": "...", "kecamatan": "...", "kelurahan": "...", "sumber": "..." },
    "radius_osm": 5000
  },
  "konten": {
    "judul": "...", "subjudul": "...", "logo": "assets/logo-jrp.png",
    "proyek": { "judul": "...", "deskripsi": "...", "foto": "...", "keterangan_foto": "..." },
    "unit_label": "...", "unit_catatan": "...",
    "unit": [{ "nama": "Pearl", "lt": 60, "lb": 69, "kt": 2, "km": 2, "carport": 1, "lantai": 2, "dimensi": "5 x 12", "denah": "...", "ruang": ["Lantai 1: ..."] }],
    "brosur": { "gambar": "...", "catatan": "...", "tempat": [{ "nama": "...", "kategori": "transportasi", "foto": "... atau null" }] },
    "tentang": { "tujuan": "...", "batasan": "..." }
  },
  "pembuat": { "nama": "...", "nim": "...", "prodi": "...", "kampus": "...", "tempat": "...", "divisi": "...", "periode": "...", "pembimbing": "...", "foto": null, "logo_kampus": "..." },
  "fasilitas": [{ "id": "...", "cat": "ibadah", "type": "Masjid", "nama": "...", "lat": -6.25, "lng": 106.68, "sumber": "osm|survei|brosur", "terverifikasi": false }],
  "inarisk": {
    "sumber": "inaRISK BNPB, indeks bahaya (ArcGIS ImageServer)", "diambil": "2026-12-06", "cadangan": true,
    "pusat": [-6.257708, 106.684198], "radius_m": 5000, "step_m": 100,
    "grid": { "sisi": 101, "dlat": 0.000898, "dlng": 0.000904, "lapisan": { "banjir": "   ...0123...", "kekeringan": "..." } },
    "titik": [{ "id": "banjir", "label": "Banjir", "layanan": "INDEKS_BAHAYA_BANJIR", "nilai": 0.333, "kelas": 1 }]
  }
}
```

`inarisk` adalah cuplikan indeks bahaya inaRISK BNPB. `grid.lapisan` berisi satu grid per jenis bahaya
(`banjir`, `banjir_bandang`, `cuaca_ekstrem`, `tanah_longsor`, `gempabumi`, `kekeringan`). Tiap grid berisi `sisi x sisi` karakter, baris pertama
paling utara: spasi berarti di luar lingkaran radius, `0` tidak terpetakan (NoData), `1` rendah (0 sampai 0,333),
`2` sedang (0,334 sampai 0,666), `3` tinggi (0,667 sampai 1). Jenis yang gagal diambil tidak ada di `lapisan`. `titik`
berisi nilai beberapa jenis bahaya tepat di titik pusat (`kelas: null` berarti gagal diambil). `cadangan: true`
berarti data bawaan dari `frontend/js/inarisk.js`, belum pernah diperbarui lewat admin.

Fasilitas hanya yang tidak disembunyikan, urut dari yang terdekat. Gambar di `konten` berupa path bawaan
(`assets/...`) atau URL hasil unggahan. Koordinat: WGS84 (EPSG:4326).

## `GET /api/identity`
Identitas pembuat lengkap: `{ nama, panggilan, nim, prodi, fakultas, universitas, email, tempat_magang,
divisi_magang, periode_magang, pembimbing_akademik, pembimbing_lapangan, logo_kampus, foto }`.

## `GET /api/models`
`{ meta, data: [{ id, nama, file, poster, lat, lng, tipe, deskripsi, akuisisi: { tanggal, wahana, jumlah_foto, gsd_cm, jumlah_face, software }, hotspots: [{ posisi, normal, label }] }] }`.
`file` berupa URL `.glb`, `tipe` nama tipe unit (misalnya `Pearl`). Halaman 3D memakai model terdekat
dari titik pusat (maksimal 3 km), bila tidak ada memakai `frontend/models/rumah-contoh.glb`.

## `GET /api/rasters`
`{ meta, data: [{ id, nama, jenis: "ortho"|"dem", format: "image"|"tiles", url, bounds, tms?, max_zoom?, legenda?, tanggal }] }`.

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
| GET / PUT | `/vazza` | pengaturan lokasi dan wilayah (GET juga memuat semua fasilitas, termasuk yang disembunyikan) |
| POST | `/vazza/fasilitas` | tambah fasilitas `{ kategori, tipe, nama, lat, lng, catatan?, tampil?, terverifikasi? }`, sumber `survei` |
| PUT / DELETE | `/vazza/fasilitas/:id` | ubah / hapus. Fasilitas OSM yang diubah ditandai `disunting` dan tidak ditimpa pembaruan OSM |
| POST | `/vazza/osm` | ambil ulang dari OpenStreetMap di sekitar titik pusat (maksimal sekitar 50 detik) |
| PUT | `/vazza/inarisk` | simpan cuplikan inaRISK (bentuk sama dengan `inarisk` di atas). Data diambil oleh browser admin langsung dari `gis.bnpb.go.id` lalu dikirim ke sini. Server memeriksa titik pusat, ukuran grid, karakter kelas, dan nilai indeks 0 sampai 1, lalu mengisi tanggal dan sumber sendiri |
| GET / PUT | `/vazza/konten` | konten halaman (bentuk sama dengan `konten` di `/api/vazza`). Gambar baru dikirim sebagai URL hasil unggahan jenis `gambar`. Gambar unggahan yang tidak dipakai lagi dihapus otomatis |
| POST | `/models` | JSON model + `file` (URL .glb hasil unggahan) + `poster` (opsional) |
| PUT / DELETE | `/models/:id` | kirim `file` lama bila tidak diganti, `hapus_poster: true` untuk membuang poster |
| POST | `/rasters` | JSON lapisan + `file_url` (gambar hasil unggahan) atau `format = "tiles"` + `url` |
| PUT / DELETE | `/rasters/:id` | |

## Unggah file (dua langkah)
Vercel membatasi body permintaan 4,5 MB, jadi file tidak dikirim lewat API.
1. `POST /api/admin/uploads { kind, name, size }`. `kind`: `model`, `poster`, `raster`, `logo`, `gambar`.
   Server mengecek ekstensi dan ukuran, membuat nama file acak, lalu membalas
   `{ path, url, upload: { url, method, headers, sameOrigin } }`.
2. Browser mengirim isi file mentah ke `upload.url` dengan `upload.method` dan `upload.headers`.
   Online: signed upload URL Supabase Storage (berlaku 2 jam). Lokal: `PUT /api/admin/uploads/put?...` bertanda tangan.
3. Simpan data dengan `url` hasil langkah 1. Server memeriksa file benar-benar ada, ukurannya, dan isinya (GLB wajib berheader `glTF`).

Batas ukuran: model 150 MB, gambar foto udara 80 MB, gambar konten (denah, foto, brosur) 10 MB, logo/foto/poster 5 MB.
Di paket gratis Supabase setiap file juga dibatasi 50 MB.
