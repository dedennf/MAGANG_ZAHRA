# Kontrak API (rancangan untuk tahap back end)

Front end saat ini membaca file statis di `frontend/data/`. Back end nanti cukup
menyediakan endpoint dengan **bentuk respons yang sama**, lalu ubah
`DATA_MODE: 'api'` di `frontend/js/config.js`.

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
