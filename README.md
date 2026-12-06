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

## Online: Vercel + Supabase
Web statis (folder `frontend`) dan API (`api/index.js`, Vercel Function) dideploy bersama oleh Vercel.
Data disimpan di **Supabase**: tabel Postgres untuk data, Supabase Storage untuk file (model 3D, foto udara, logo).

**1. Siapkan Supabase (sekali saja)**
1. Buat proyek di https://supabase.com (paket gratis cukup).
2. Buka **SQL Editor > New query**, tempel seluruh isi `supabase/schema.sql`, klik **Run**.
   Aman dijalankan ulang. **Jalankan ulang setiap kali file ini berubah**, misalnya saat tabel `fasilitas`
   untuk WebGIS Vazza ditambahkan. Tanpa itu, peta Vazza tetap tampil memakai data statis, tetapi menu Vazza di admin menampilkan pesan "Tabel database belum dibuat". Tabel dikunci (RLS aktif tanpa policy), jadi hanya server yang bisa mengakses.
3. Buka **Project Settings > API** (atau **API Keys**), catat **Project URL** dan kunci
   **service_role** / **secret**. Kunci ini rahasia: jangan ditaruh di kode atau dibagikan.

Bucket Storage `geoproperti` (publik) dibuat otomatis oleh server saat pertama kali jalan.

**2. Atur proyek Vercel**
- **Settings > Build and Deployment > Root Directory**: kosongkan (akar repo), bukan `frontend`.
  Framework Preset: *Other*. Build command dan output (`public`) sudah diatur `vercel.json`, jangan diisi manual.
- **Settings > Environment Variables**:

| Nama | Isi |
|---|---|
| `SUPABASE_URL` | Project URL, misal `https://abcd1234.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | kunci service_role / secret (boleh juga dinamai `SUPABASE_SECRET_KEY`) |
| `ADMIN_PASSWORD` | password admin awal (min. 8 karakter). Username default `admin` (ubah dengan `ADMIN_USER`) |
| `SESSION_SECRET` | opsional, teks acak panjang untuk menandatangani cookie login |

- **Redeploy**. Buka `/admin/` di domain Vercel, login dengan `admin` dan `ADMIN_PASSWORD`.

Catatan:
- `ADMIN_PASSWORD` hanya dipakai saat akun admin belum ada. Setelah itu ganti lewat menu **Akun**.
  Lupa password: isi `ADMIN_PASSWORD` baru dan `ADMIN_RESET=1`, redeploy, login, lalu hapus `ADMIN_RESET`.
- Paket gratis Supabase membatasi **50 MB per file**. Model .glb yang lebih besar perlu dikecilkan dulu
  (lihat `docs/METASHAPE_EXPORT.md`) atau proyek Supabase dinaikkan ke paket berbayar.
- File diunggah langsung dari browser ke Supabase Storage (tidak lewat Vercel), jadi batas body 4,5 MB
  di Vercel tidak berlaku untuk unggahan.
- Tanpa variabel Supabase, web tetap tampil dengan data contoh, tetapi admin tidak bisa dipakai.

## Menjalankan di laptop
Butuh **Node.js 22.13 atau lebih baru**. Dari folder utama repo:
```bash
npm install
npm start
```
- Web: http://localhost:3000
- Admin: http://localhost:3000/admin/

Tanpa konfigurasi apa pun, data disimpan lokal di `backend/storage/` (SQLite bawaan Node + folder `uploads/`).
Saat pertama kali jalan, terminal mencetak **username dan password admin** acak. Simpan, lalu ganti lewat menu **Akun**.
Kalau file `backend/.env` berisi `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` (contoh di `backend/.env.example`),
server lokal memakai database Supabase yang sama dengan versi online.

## Yang bisa diganti lewat halaman admin
| Menu | Isi |
|---|---|
| Identitas | nama, NIM, prodi, fakultas, periode, pembimbing, logo kampus, foto |
| Listing | tambah/ubah/hapus satu per satu (lokasi tinggal klik di peta), import & unduh CSV |
| Grid harga | ganti grid heksagon dengan file GeoJSON |
| Model 3D | unggah .glb dari Metashape, data pemotretan, lokasi, label (klik langsung di model) |
| Foto udara | unggah ortomosaik/DEM, atur batas koordinat (bisa digambar di peta), legenda elevasi |
| Konten | teks artikel: latar belakang, cara membaca peta, analisis, penutup, referensi |
| Akun | ganti password |

Mode lokal: yang perlu di-backup adalah folder `backend/storage/` (tidak ikut ke git).
Mode online: data ada di Supabase (Database dan Storage).

## Menjalankan tanpa back end (hanya tampilan)
```bash
cd frontend && python3 -m http.server 8000
```
Web memakai data contoh di `frontend/data/` (termasuk teks artikel `konten.json`) dan identitas di
`frontend/js/config.js`. Halaman admin tidak bisa dipakai.

## Tes
```bash
npm test
```
Menguji seluruh API dua kali: dengan penyimpanan lokal dan dengan driver Supabase (memakai tiruan Supabase lokal, tanpa internet).

## Struktur
```
frontend/                 # web statis (saat build Vercel disalin ke public/)
  index.html
  css/style.css
  js/config.js            # pengaturan (mode data, warna, peta dasar)
  js/api.js               # lapisan data: API bila ada, data statis bila tidak
  js/app.js               # logika peta, grafik, tabel
  js/konten.js            # mengisi teks artikel dari API / data/konten.json
  data/                   # data contoh + konten.json (isi awal database)
  models/ rasters/        # contoh model 3D dan foto udara
  vendor/                 # Leaflet 1.9.4, Chart.js 4.4.4, model-viewer 4.4.0 (lokal, tanpa CDN)
  admin/                  # halaman admin
api/index.js              # Vercel Function: semua /api/*
backend/
  server.js               # server lokal: web + API + admin
  src/app.js              # aplikasi Express (dipakai lokal dan Vercel)
  src/store/              # penyimpanan: supabase.js (online) dan sqlite.js (lokal)
  src/                    # auth, validasi data, unggahan, isi awal, route
  test/                   # tes API
supabase/schema.sql       # tabel + fungsi import untuk Supabase
vercel.json               # konfigurasi deploy
scripts/generate-dummy-data.js
docs/API_CONTRACT.md      # bentuk data API
docs/METASHAPE_EXPORT.md  # cara ekspor model 3D, ortomosaik, DEM dari Metashape
```

Regenerasi data contoh: `node scripts/generate-dummy-data.js`
