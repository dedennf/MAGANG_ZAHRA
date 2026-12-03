# GeoProperti: Geodata Harga Properti (Luaran Magang)

Prototipe web peta interaktif harga properti per m² bergaya artikel geodata,
sebagai luaran magang di PT Jaya Real Property.

> **Status:** Front end dan back end (dengan halaman admin) sudah jalan. Isi awal database masih
> **data contoh sintetis**, bukan data resmi perusahaan. Ganti lewat halaman admin.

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

## Menjalankan (dengan back end, disarankan)
Butuh **Node.js 22.13 atau lebih baru** (database SQLite sudah bawaan Node, tidak perlu instal database).
```bash
cd backend
npm install
npm start
```
- Web: http://localhost:3000
- Admin: http://localhost:3000/admin/

Saat pertama kali jalan, terminal mencetak **username dan password admin** acak. Simpan, lalu ganti
lewat menu **Akun**. Bisa juga menentukan sendiri dengan file `backend/.env` (contoh di `.env.example`).
Kalau lupa password, jalankan sekali dengan `ADMIN_PASSWORD=passwordbaru npm start`.

## Yang bisa diganti lewat halaman admin
| Menu | Isi |
|---|---|
| Identitas | nama, NIM, prodi, fakultas, periode, pembimbing, logo kampus, foto |
| Listing | tambah/ubah/hapus satu per satu (lokasi tinggal klik di peta), import & unduh CSV |
| Grid harga | ganti grid heksagon dengan file GeoJSON |
| Model 3D | unggah .glb dari Metashape, data pemotretan, lokasi, label (klik langsung di model) |
| Foto udara | unggah ortomosaik/DEM, atur batas koordinat (bisa digambar di peta), legenda elevasi |
| Akun | ganti password |

Semua data tersimpan di `backend/storage/` (database `data.db` + folder `uploads/`).
**Folder ini yang perlu di-backup.** Folder ini tidak ikut ke git.

## Menjalankan tanpa back end (hanya tampilan)
```bash
cd frontend && python3 -m http.server 8000
```
Web memakai data contoh di `frontend/data/` dan identitas di `frontend/js/config.js`. Halaman admin tidak bisa dipakai.

## Tes
```bash
cd backend && npm test
```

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
  admin/           # halaman admin (index.html, admin.js, admin.css)
backend/
  server.js        # Express: web + API + admin
  src/             # db (SQLite), auth, validasi data, unggahan, route
  test/            # tes API
  storage/         # database + file unggahan (dibuat otomatis, tidak masuk git)
scripts/generate-dummy-data.js
docs/API_CONTRACT.md      # bentuk data yang harus disediakan back end
docs/METASHAPE_EXPORT.md  # cara ekspor model 3D, ortomosaik, DEM dari Metashape
```

Regenerasi data contoh: `node   admin/           # halaman admin (index.html, admin.js, admin.css)
backend/
  server.js        # Express: web + API + admin
  src/             # db (SQLite), auth, validasi data, unggahan, route
  test/            # tes API
  storage/         # database + file unggahan (dibuat otomatis, tidak masuk git)
scripts/generate-dummy-data.js`
