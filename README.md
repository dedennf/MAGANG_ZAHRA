# WebGIS Vazza Living at Graha Raya (Luaran Magang)

WebGIS aksesibilitas fasilitas publik di sekitar Vazza Living at Graha Raya, Pondok Aren, Tangerang Selatan.
Luaran kegiatan magang di PT Jaya Real Property. Isi halaman dikelola lewat halaman admin.

> Versi 2.0 menggantikan web GeoProperti lama (peta harga properti Bintaro). Alamat `/vazza/` lama
> otomatis dialihkan ke halaman utama.

## Fitur
- Peta fasilitas publik dari OpenStreetMap dan survei lapangan, 9 kategori, pencarian, filter kategori
- Cincin radius (buffer) yang bisa diatur, jarak lewat jalan (rute terpendek di jaringan jalan OSM), ringkasan jumlah dan fasilitas terdekat per kategori
- 7 pilihan peta dasar, lapisan foto udara drone dan DEM (GeoTIFF dari Agisoft Metashape), contoh lapisan bahaya banjir
- Tab Lingkungan (bahaya bencana inaRISK BNPB, foto udara drone) dan tab Proyek (foto, tipe unit, denah)
- Halaman rumah 3D (`/3d.html`): model .glb hasil fotogrametri dengan label, AR di HP
- Mode presentasi, tampilan HP dengan lembar bawah, navigasi keyboard

## Online: Vercel + Supabase
Web statis (folder `frontend`) dan API (`api/index.js`, Vercel Function) dideploy bersama oleh Vercel.
Data disimpan di **Supabase**: tabel Postgres untuk data, Supabase Storage untuk file (model 3D, foto udara, logo).

**1. Siapkan Supabase (sekali saja)**
1. Buat proyek di https://supabase.com (paket gratis cukup).
2. Buka **SQL Editor > New query**, tempel seluruh isi `supabase/schema.sql`, klik **Run**.
   Aman dijalankan ulang. **Jalankan ulang setiap kali file ini berubah.** Tanpa itu, peta tetap tampil memakai
   data cadangan, tetapi menu Lokasi & fasilitas di admin menampilkan pesan "Tabel database belum dibuat".
   Tabel `listings` dari web lama tidak dihapus otomatis. Perintah untuk menghapusnya ada di bagian akhir file. Tabel dikunci (RLS aktif tanpa policy), jadi hanya server yang bisa mengakses.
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
- Tanpa variabel Supabase, WebGIS tetap tampil dengan data cadangan, tetapi admin tidak bisa dipakai.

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
| Lokasi & fasilitas | titik pusat, wilayah, ambil ulang dari OSM, perbarui indeks bahaya bencana dari inaRISK BNPB, tambah/ubah/sembunyikan fasilitas hasil survei |
| Konten WebGIS | judul, subjudul, logo, foto dan deskripsi proyek, tipe unit + denah, tempat dari brosur + foto, teks Tentang |
| Foto udara | unggah ortomosaik/DEM (GeoTIFF dibaca langsung di browser), batas koordinat, legenda elevasi |
| Model 3D | unggah .obj + .mtl + tekstur .jpg dari Metashape (diubah otomatis ke .glb) atau .glb, tipe unit, data pemotretan, lokasi, label (klik langsung di model) |
| Identitas pembuat | nama, NIM, prodi, periode, pembimbing, logo kampus, foto (tampil di kredit dan "Tentang") |
| Akun | ganti password |

Mode lokal: yang perlu di-backup adalah folder `backend/storage/` (tidak ikut ke git).
Mode online: data ada di Supabase (Database dan Storage).

## Menjalankan tanpa back end (hanya tampilan)
```bash
cd frontend && python3 -m http.server 8000
```
WebGIS memakai data cadangan di `frontend/js/vazza-data.js` dan `frontend/js/fasilitas-osm.js`. Halaman admin tidak bisa dipakai.

## Tes
```bash
npm test
```
Menguji seluruh API dua kali: dengan penyimpanan lokal dan dengan driver Supabase (memakai tiruan Supabase lokal, tanpa internet).

## Struktur
```
frontend/                 # web statis (saat build Vercel disalin ke public/)
  index.html              # peta WebGIS
  3d.html                 # rumah contoh 3D
  css/vazza.css, css/3d.css
  js/vazza.js, js/3d.js   # logika halaman
  js/vazza-server.js      # baca /api/vazza, kembali ke data cadangan bila gagal
  js/vazza-data.js        # kategori, cincin, konten cadangan
  js/fasilitas-osm.js     # fasilitas OSM cadangan (hasil scripts/ambil-osm.js)
  js/jalan.js             # pohon rute terpendek dari jaringan jalan OSM (hasil scripts/ambil-jalan.js)
  js/inarisk.js           # cuplikan inaRISK BNPB cadangan (hasil scripts/ambil-inarisk.js)
  js/inarisk-ambil.js     # pengambil data inaRISK BNPB (dipakai admin, skrip, dan back end)
  js/obj-ke-glb.js        # pengubah OBJ + MTL + tekstur Metashape menjadi GLB (dipakai admin)
  js/foto-udara.js        # pembaca GeoTIFF (dipakai peta dan admin)
  assets/ models/         # logo, foto brosur, denah, model contoh
  vendor/                 # Leaflet, geotiff.js, model-viewer (lokal, tanpa CDN)
  admin/                  # halaman admin
  vazza/                  # pengalihan alamat lama ke halaman utama
api/index.js              # Vercel Function: semua /api/*
backend/
  server.js               # server lokal: web + API + admin
  src/app.js              # aplikasi Express (dipakai lokal dan Vercel)
  src/vazza.js            # lokasi, fasilitas, pembaruan OSM
  src/konten.js           # konten halaman WebGIS
  src/osm.js              # kueri Overpass API dan pengelompokan tag OSM
  src/jalan.js            # graf jalan OSM dan algoritma Dijkstra untuk jarak lewat jalan
  src/inarisk.js          # pemeriksa cuplikan inaRISK kiriman admin
  src/store/              # penyimpanan: supabase.js (online) dan sqlite.js (lokal)
  test/                   # tes API
supabase/schema.sql       # tabel untuk Supabase
vercel.json               # konfigurasi deploy
scripts/ambil-osm.js      # ambil ulang fasilitas OSM ke frontend/js/fasilitas-osm.js
scripts/ambil-jalan.js    # hitung ulang jarak lewat jalan ke frontend/js/jalan.js (jalankan setelah fasilitas OSM diperbarui)
scripts/ambil-inarisk.js  # ambil ulang cuplikan inaRISK BNPB ke frontend/js/inarisk.js
docs/API_CONTRACT.md      # bentuk data API
docs/METASHAPE_EXPORT.md  # cara ekspor model 3D, ortomosaik, DEM dari Metashape
docs/KONSEP_WEBGIS_VAZZA.md
```
