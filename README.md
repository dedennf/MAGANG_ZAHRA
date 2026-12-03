# GeoProperti: Geodata Harga Properti (Luaran Magang)

Prototipe web peta interaktif harga properti per m² bergaya artikel geodata,
sebagai luaran magang di PT Jaya Real Property.

> **Status:** Tahap 1 (front end / UI-UX) selesai. Semua angka masih **data contoh sintetis**,
> bukan data resmi perusahaan. Tahap berikutnya: back end + data asli.

## Fitur front end
- Hero artikel + byline + label prototipe
- 4 kartu KPI (rata-rata, median, kenaikan tahunan, zona termahal)
- Peta choropleth grid heksagon (Leaflet): filter jenis properti, slider tahun + animasi,
  toggle lapisan listing, pilihan peta dasar, transparansi, legenda kuantil, panel detail + sparkline
- Grafik batang per zona dan grafik tren 2021–2025 (Chart.js)
- Insight otomatis
- Tabel listing: cari, filter, urutkan, paginasi, klik baris = zoom ke peta, unduh CSV
- Model 3D rumah (hasil Agisoft Metashape, format GLB) dengan putar otomatis, label bernomor,
  kecerahan, layar penuh, AR di HP, dan dimensi model
- Lapisan ortomosaik dan DEM dari Metashape di peta, serta penanda lokasi model 3D yang terhubung ke viewer
- Metodologi + batasan data
- Responsif (desktop / tablet / HP), navigasi keyboard

## Identitas pembuat & logo UPI
- Isi data diri di `frontend/js/config.js` bagian `IDENTITAS` (nama, NIM, prodi, fakultas,
  periode magang, pembimbing). Kolom yang masih `null` tampil sebagai **[belum diisi]**.
- Taruh logo resmi UPI di `frontend/assets/logo/logo-upi.png` (dan foto opsional `foto-pembuat.jpg`).
  Identitas dan logo tampil di navbar, byline, bagian "Tentang Pembuat", dan footer.

## Menjalankan
```bash
cd frontend && python3 -m http.server 8000
# buka http://localhost:8000
```
(Jangan buka `index.html` langsung via file://, karena data dimuat dengan fetch.)

## Struktur
```
frontend/
  index.html
  css/style.css
  js/config.js     # pengaturan (mode data, warna, peta dasar)
  js/api.js        # lapisan data: static sekarang, API nanti
  js/app.js        # logika peta, grafik, tabel
  data/            # data contoh hasil generator
  models/          # model 3D .glb (placeholder)
  rasters/         # ortomosaik & DEM (placeholder)
  vendor/          # Leaflet 1.9.4, Chart.js 4.4.4, model-viewer 4.4.0 (lokal, tanpa CDN)
scripts/generate-dummy-data.js
docs/API_CONTRACT.md      # bentuk data yang harus disediakan back end
docs/METASHAPE_EXPORT.md  # cara ekspor model 3D, ortomosaik, DEM dari Metashape
```

Regenerasi data contoh: `node scripts/generate-dummy-data.js`
