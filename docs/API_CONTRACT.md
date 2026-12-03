# Kontrak API (rancangan untuk tahap back end)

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

---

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
| PUT | `/identity` | ubah identitas (JSON) |
| POST / DELETE | `/identity/logo_kampus`, `/identity/foto` | unggah (multipart `file`) / kembalikan bawaan |
| GET / POST | `/listings` | daftar / tambah |
| PUT / DELETE | `/listings/:id` | ubah / hapus |
| POST | `/listings/import` | multipart `file` (CSV) + `mode` = `append` atau `replace` |
| GET | `/listings/export.csv` | unduh semua listing |
| PUT | `/grid` | multipart `file` (GeoJSON), mengganti seluruh grid |
| POST | `/models` | multipart: `data` (JSON) + `file` (.glb) + `poster` (opsional) |
| PUT / DELETE | `/models/:id` | file boleh tidak dikirim saat ubah |
| POST | `/rasters` | multipart: `data` (JSON) + `file` (PNG/JPG) atau `data.format = "tiles"` + `data.url` |
| PUT / DELETE | `/rasters/:id` | |

Batas ukuran unggahan: model 150 MB, gambar foto udara 80 MB, logo/foto/poster 5 MB, CSV 10 MB, GeoJSON 30 MB.
