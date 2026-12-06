# Konsep Front End: WebGIS Pemasaran Vazza Living at Graha Raya

Status: **konsep, belum dieksekusi.** Dokumen ini jadi pegangan sebelum kode front end ditulis ulang.
Data proyek di bawah (tipe unit, harga, akses) diambil dari listing pemasaran publik dan **wajib dicek ulang
dengan tim pemasaran PT Jaya Real Property** sebelum tayang.

---

## 1. Ide besarnya

Web perumahan biasa menjual *rumah*. Web ini menjual *lokasi* sekaligus rumahnya.

Pengunjung datang ke satu peta. Di tengahnya ada cluster Vazza Living (dikelola PT Jaya Real Property),
dikelilingi cincin radius seperti fitur analisis lokasi di platform WebGIS (contoh tangkapan layar: panel Demografi,
Perkiraan nilai tanah, Point of Interest, Kerawanan bencana). Analisis utamanya adalah
**radius ke fasilitas publik**: seberapa jauh sekolah, rumah sakit, stasiun, gerbang tol, tempat ibadah,
dan pasar dari rumah. Panel samping lalu menambah konteks (demografi, nilai tanah, rawan bencana)
dan diakhiri dengan model 3D rumah contoh.

Jadi alurnya: **fasilitas di sekitar dulu, lingkungan, lalu rumahnya, ditutup ajakan menghubungi sales.**

## 2. Siapa penggunanya

| Pengguna | Yang dicari | Fitur yang melayani |
|---|---|---|
| Calon pembeli (keluarga muda, pekerja Jakarta) | Jarak ke tol/KRL, sekolah, RS, keamanan lingkungan | Analisis radius fasilitas publik, tipe unit, rumah contoh 3D |
| Investor | Nilai tanah, tren harga sekitar | Kartu nilai tanah, perbandingan listing sekitar |
| Tim sales JRP | Alat presentasi saat pameran atau di kantor pemasaran | Mode presentasi (layar penuh), ringkasan jarak fasilitas |
| Penilai magang (kampus) | Bukti analisis spasial | Metodologi, sumber data, hasil olah drone (ortomosaik, DEM, 3D) |

## 3. Fakta proyek yang sudah ditemukan (perlu verifikasi)

- **Pengelola:** Vazza Living dikelola PT Jaya Real Property.
- **Kawasan:** Graha Raya dikembangkan PT Jaya Real Property, sekitar 350 ha, berdiri 1997, berada di antara
  Bintaro Jaya dan Alam Sutera, wilayah Serpong Utara (Pakujaya, Pondok Jagung) Kota Tangerang Selatan
  ([Jurnal STUPA Untar](https://journal.untar.ac.id/index.php/jstupa/article/view/27506),
  [Kontan](https://industri.kontan.co.id/news/jaya-real-properti-jrpt-luncurkan-klaster-hunian-baru-dengan-luas-350-hektare),
  [Bisnis.com](https://ekonomi.bisnis.com/read/20210913/47/1441585/jaya-real-property-luncurkan-rumah-seharga-rp25-miliar-dekat-bintaro-jaya-dan-alam-sutera)).
- **Nama cluster:** di listing tertulis **Vazza Living** (dua huruf z).
- **Tipe unit (luas tanah/bangunan m²):** Pearl 60/69, Ruby 72/83, Jewell 85/112, Sapphire 90/112, juga Jade, Jade Y2, Vyne
  ([Rumah123](https://www.rumah123.com/en/property/tangerang-selatan/hos18725173/),
  [Dekoruma](https://www.dekoruma.com/properti/static/perumahan-vazza-living-at-graha-raya-tangerang-selatan)).
- **Klaim akses di materi pemasaran:** sekitar 5 menit ke gerbang tol Parigi, shuttle ke Stasiun Jurang Mangu, halte TransJakarta
  ([bintaro.web.id](https://bintaro.web.id/vazza-graha-raya-bintaro/)). Di web, angka waktu tempuh sebaiknya dihitung sendiri
  dari peta jalan, bukan disalin dari brosur.
- **Harga:** sumber listing berbeda-beda (sekitar Rp1,4 M sampai Rp2,5 M) dan sudah lama. Harga resmi wajib dari JRP.

## 4. Riset web perumahan: pola yang lazim

| Pola | Contoh yang ditemukan | Dipakai di konsep ini |
|---|---|---|
| Virtual tour 3D dan e-brochure | [Summarecon Serpong](https://summareconserpong.com/lang/en) | Ya, diganti model 3D hasil drone + Metashape |
| Microsite per proyek, foto dan video | [Sinar Mas Land microsite](https://microsite.sinarmasland.com/bsd-city) | Ya, satu web khusus satu cluster |
| Gambar siteplan, siteplan interaktif | Listing [Rumah123](https://www.rumah123.com/perumahan-baru/properti/tangerang/summarecon-serpong/nps1786/), vendor seperti [Anewgo](https://anewgo.com/communities) | **Tidak dipakai** (sudah diputuskan) |
| Simulasi KPR | Umum di listing portal | **Tidak dipakai** (sudah diputuskan) |
| Daftar "dekat dengan ..." berupa teks | Umum di brosur dan listing | Diganti analisis radius fasilitas publik di peta, dengan jarak terukur |
| Tombol WhatsApp | Umum di listing portal | Ya |

Yang **jarang** ada di web pengembang: analisis lingkungan berbasis peta (demografi, nilai tanah, rawan bencana)
dalam radius tertentu. Biasanya ini hanya ada di platform WebGIS. Di sinilah nilai beda web ini.

## 5. Tata letak

### Desktop (≥ 1024 px)

```
┌──────────────────────────────────────────────────────────────┬───────────────────────────┐
│ [logo JRP] Vazza Living at Graha Raya  [Cari fasilitas]      │ FASILITAS│LINGKUNGAN│PROYEK│
├──────────────────────────────────────────────────────────────┼───────────────────────────┤
│                                                              │ ┌───────────────────────┐ │
│                   PETA (Leaflet)                             │ │ Fasilitas terdekat    │ │
│                                                              │ │ SD      0,8 km  3 mnt │ │
│      [SD]    ╭─────────── 2 km ───────────╮                  │ │ RS      2,1 km  6 mnt │ │
│     ·       ╱    ╭─────── 1 km ───────╮    ╲    [KRL]        │ │ KRL     4,3 km 12 mnt │ │
│  [tol] ·───│─────│──── ◉ Vazza ────────│────│── garis jarak  │ └───────────────────────┘ │
│     ·       ╲    ╰────── 500 m ───────╯    ╱                 │ ┌───────────────────────┐ │
│      [RS]    ╰────────────────────────────╯   [pasar]        │ │ Jumlah dalam 2 km     │ │
│                                                              │ │ Pendidikan ████   14  │ │
│                                                              │ │ Kesehatan  ██      8  │ │
│  [Lapisan ▾] [Cincin 500 m · 1 · 2 · 5 km] [Peta dasar ▾]    │ │ Ibadah     ███    11  │ │
│                                       skala | atribusi OSM   │ └───────────────────────┘ │
└──────────────────────────────────────────────────────────────┴───────────────────────────┘
```

### HP (< 768 px)

```
┌──────────────────────┐
│ Vazza Living  [Cari] │
│                      │
│      PETA penuh      │
│     ◉ + radius       │
│                      │
├──────────────────────┤  ← lembar bawah (bottom sheet) bisa ditarik
│ ━━━━                 │
│ FASILITAS LINGK. ... │
│ [kartu ringkas ...]  │
└──────────────────────┘
│ [WhatsApp sales]     │  ← tombol tetap di bawah
```

## 6. Isi panel

### Tab FASILITAS (analisis utama: radius ke fasilitas publik)
Pusat analisis dikunci di Vazza Living. Peta menampilkan **cincin radius bertingkat** (500 m, 1 km, 2 km, 5 km)
dan titik fasilitas publik berwarna sesuai kategori.

| Kategori | Contoh isi |
|---|---|
| Transportasi | gerbang tol, stasiun KRL, halte TransJakarta, titik shuttle |
| Pendidikan | TK, SD, SMP, SMA, perguruan tinggi |
| Kesehatan | rumah sakit, puskesmas, klinik, apotek |
| Ibadah | masjid, gereja, pura, vihara |
| Belanja dan kebutuhan harian | pasar, pusat belanja, supermarket, minimarket |
| Layanan publik | kantor kelurahan/kecamatan, polsek, pemadam kebakaran, kantor pos |
| Ruang terbuka dan olahraga | taman, lapangan, jogging track |

Isi panel:
1. **Fasilitas terdekat per kategori:** nama, jarak garis lurus, dan jarak tempuh lewat jalan beserta perkiraan waktu
   berkendara. Klik satu baris menggambar garis atau rute dari Vazza Living ke fasilitas itu di peta.
2. **Jumlah fasilitas per cincin radius:** batang horizontal per kategori (gaya panel Point of Interest pada tangkapan layar).
   Ganti cincin aktif, angka ikut berubah.
3. **Daftar lengkap:** bisa disaring per kategori dan diurutkan dari yang terdekat.
4. **Ringkasan satu kalimat** yang dibuat otomatis, misalnya "Dalam radius 2 km terdapat 14 sekolah dan 3 fasilitas kesehatan".
   Kalimat ini bisa langsung dipakai sales.

Catatan metode: jarak garis lurus dihitung di browser (rumus haversine). Jarak dan waktu tempuh lewat jalan dihitung
**sekali** saat menyiapkan data (analisis jaringan jalan OSM, misalnya di QGIS), lalu disimpan, supaya web tidak bergantung
pada layanan rute pihak lain saat dibuka. Waktu tempuh diberi label "perkiraan, kondisi lalu lintas tidak dihitung".

### Tab LINGKUNGAN (konteks pendukung)
| Kartu | Isi | Sumber data |
|---|---|---|
| Demografi | jumlah penduduk dan kepadatan kecamatan/kelurahan yang tersentuh radius | BPS Kota Tangerang Selatan (Kecamatan Dalam Angka) |
| Nilai tanah | kisaran Zona Nilai Tanah dan median harga listing sekitar per m² | Bhumi ATR/BPN (dibaca manual, ada disclaimer) dan data listing yang dikumpulkan saat magang |
| Kerawanan bencana | tingkat bahaya banjir, longsor dengan legenda 5 kelas | inaRISK BNPB |
| Lahan dari udara | ortomosaik dan DEM hasil drone | Pemotretan sendiri, olah Metashape |

### Tab PROYEK (rumahnya)
1. **Ringkasan cluster:** Vazza Living, dikelola PT Jaya Real Property, alamat, foto utama, tombol "Jadwalkan kunjungan" dan WhatsApp sales.
2. **Tipe unit:** kartu per tipe (LT/LB, jumlah kamar, harga mulai bila diizinkan JRP).
3. **Rumah contoh 3D:** model-viewer dengan label bernomor (atap, carport, taman), tombol AR di HP. Model dari pemotretan
   drone yang diolah Agisoft Metashape, sama seperti yang sudah jalan di versi sekarang.

### Alat kecil (tombol di peta, bukan tab)
- Pilih cincin radius aktif dan saring kategori fasilitas.
- Unduh ringkasan jarak fasilitas (PDF satu halaman) untuk dibawa calon pembeli.
- Mode presentasi untuk sales: layar penuh, tanpa menu, tombol besar.

## 7. Lapisan peta

| Lapisan | Bentuk | Bawaan |
|---|---|---|
| Titik Vazza Living + cincin radius 500 m, 1, 2, 5 km | titik + poligon | menyala |
| Fasilitas publik per kategori | titik berwarna, dikelompokkan saat zoom jauh | menyala |
| Garis/rute ke fasilitas terpilih | garis | muncul saat baris fasilitas diklik |
| Bahaya banjir | poligon/raster 5 kelas, transparan | mati |
| Zona nilai tanah / grid harga | poligon berwarna (choropleth) | mati |
| Ortomosaik dan DEM drone | raster | mati |
| Jalan utama ke tol dan stasiun | garis | mati |

## 8. Sumber data dan catatan kejujuran

| Data | Status | Catatan |
|---|---|---|
| Tipe unit, harga, foto, logo | **minta JRP** | Data listing publik hanya untuk dummy sementara |
| Fasilitas publik | OSM + cek lapangan | Dilengkapi survei saat magang (nama, koordinat, kategori), karena data OSM bisa kurang lengkap |
| Jarak tempuh lewat jalan | dihitung sendiri | Analisis jaringan jalan OSM, disimpan sebagai tabel jarak |
| BPS Kota Tangerang Selatan | tersedia publik | Tingkat kecamatan, ada tahun terbitnya, cantumkan |
| OpenStreetMap POI | tersedia publik | Lisensi ODbL, wajib atribusi "© OpenStreetMap contributors". Kelengkapan POI di Indonesia tidak merata, perlu dicek lapangan |
| inaRISK BNPB | sudah dipakai | Indeks bahaya diambil dari layanan ArcGIS ImageServer `gis.bnpb.go.id/server/rest/services/inarisk` (operasi getSamples, maksimal 1000 titik per permintaan, sel 100 m). Grid empat jenis bahaya (banjir, cuaca ekstrem, gempa bumi, kekeringan) radius 5 km dan nilainya di titik pusat disimpan sebagai cuplikan. Banjir bandang dan tanah longsor tidak dipakai karena di luar cakupan kawasan dataran rendah ini, diperbarui dari admin. Server BNPB kadang membalas 522, jadi pengambilan dilakukan browser admin dengan ulang otomatis. Kelas mengikuti dokumen Kajian Risiko Bencana BNPB ([contoh DKI Jakarta](https://inarisk.bnpb.go.id/pdf/DKI%20Jakarta/Dokumen%20KRB%20Prov.%20DKI%20Jakarta_final%20draft.pdf)) |
| Zona Nilai Tanah (Bhumi ATR/BPN) | publik, tanpa API resmi | Bisa dilihat dan dicetak ([Rumah123](https://www.rumah123.com/panduan-properti/cek-zona-tanah-online/)). ZNT hanya nilai tanah kosong, bukan bangunan. Jangan disedot otomatis, cukup dikutip kisarannya dengan sumber |
| Model 3D, ortomosaik, DEM | milik sendiri | Hasil drone + Metashape |

Prinsip: setiap kartu menampilkan **sumber dan tahun data** di bagian bawahnya. Angka yang masih dummy diberi label "contoh".

## 9. Gaya visual

- Peta jadi panggung utama, panel samping putih bersih dengan kartu bersudut membulat, mirip tangkapan layar acuan
  tetapi dengan identitas warna sendiri.
- Warna utama bisa diambil dari materi pemasaran Vazza Living (perlu file logo/brand guide dari JRP).
  Sementara tetap teal versi sekarang.
- Huruf tetap Plus Jakarta Sans (teks) dan Newsreader (judul artikel).
- Legenda bencana memakai skala hijau → kuning → merah yang sudah lazim dibaca orang.
- Ikon SVG, bukan emoji. Target sentuh minimal 44 px di HP.

## 10. Yang dipakai ulang dari kode sekarang

| Bagian | Nasib |
|---|---|
| Leaflet, Chart.js, model-viewer (lokal, tanpa CDN) | dipakai lagi |
| Viewer 3D dengan label bernomor dan AR | dipakai lagi di tab PROYEK |
| Lapisan ortomosaik dan DEM | dipakai lagi |
| Backend Vercel + Supabase + admin | dipakai lagi, tabel baru: fasilitas publik, tipe unit, zona bencana, kartu demografi |
| Artikel panjang (latar, analisis, penutup) | dipindah ke halaman "Tentang analisis" terpisah, supaya halaman utama fokus ke peta |
| Grid heksagon harga Bintaro | jadi salah satu lapisan nilai tanah, opsional |

## 11. Tahap eksekusi (usulan)

1. **Wireframe interaktif statis**: peta + cincin radius + panel tiga tab dengan data dummy, untuk disetujui pembimbing dan JRP.
2. **Data fasilitas publik**: tarik dari OSM, cek dan lengkapi lewat survei, hitung jarak garis lurus dan jarak tempuh.
3. **Data lingkungan**: BPS, bahaya banjir inaRISK, kisaran ZNT. Simpan sebagai GeoJSON.
4. **Tab PROYEK**: tipe unit dan rumah contoh 3D.
5. **Admin**: menu baru untuk fasilitas publik, tipe unit, dan kartu sumber data.
6. **Uji di HP dan uji pengguna kecil** (5 orang cukup) sebelum presentasi akhir.

## 12. Keputusan

> Keputusan di bagian ini menggantikan usulan di bagian sebelumnya kalau ada yang bertentangan
> (misalnya jarak tempuh lewat jalan, lapisan nilai tanah, dan tombol sales).

Sudah diputuskan:
- Siteplan dan simulasi KPR **tidak** dibuat.
- Analisis utama adalah **radius ke fasilitas publik**, berpusat di Vazza Living.
- Vazza Living dikelola PT Jaya Real Property.
- Foto, denah, logo, dan brosur JRP **boleh dipakai** karena web ini output magang di JRP.
- **Cincin radius bisa diatur pengguna** (bawaan 500 m, 1 km, 2 km, 5 km, aktif 2 km, maksimal 5 cincin, 100 m sampai 5 km). Pengaturan disimpan di peramban.
- Jarak yang dipakai **jarak lewat jalan**: graf berarah dari jaringan jalan kendaraan OSM radius 7 km, rute terpendek dengan algoritma Dijkstra (jalan satu arah dihormati), dihitung sekali oleh `scripts/ambil-jalan.js`. Waktu tempuh tidak ditampilkan. Rute ke fasilitas yang dipilih digambar mengikuti jalan.
- Tipe unit yang ditampilkan **hanya Pearl** (spesifikasi dan denah dari brosur resmi).
- Lapisan dan kartu **nilai tanah (ZNT) tidak dipakai**. Grid harga Bintaro juga tidak dibawa ke web ini.
- Kategori fasilitas publik ditambah **Bank & ATM** dan **SPBU**, jadi 9 kategori.
- Nada web adalah **alat analisis, bukan iklan**: tidak ada tombol sales, jadwal kunjungan, atau harga. Gantinya dialog "Tentang & metode" berisi tujuan, metode, sumber data, batasan, dan keterangan output magang.

Masih perlu:
1. ~~Pin koordinat resmi Vazza Living~~ Sudah: -6.257708, 106.684198. Menurut batas wilayah OSM titik ini masuk
   Kelurahan Pondok Kacang Barat, Kecamatan Pondok Aren, jadi data demografi diambil dari BPS untuk wilayah itu.
2. Koordinat fasilitas dari brosur, supaya bisa dijadikan titik di peta.
3. Data fasilitas asli dari OpenStreetMap dan survei lapangan menggantikan data contoh.
   Caranya: dari folder repo jalankan `node scripts/ambil-osm.js` (butuh Node 18 ke atas dan internet).
   Skrip mengambil fasilitas dalam radius 5 km lewat Overpass API, memetakan tag OSM ke 9 kategori,
   lalu menulis `frontend/js/fasilitas-osm.js`. Peta otomatis memakai file itu dan teks sumbernya
   berganti menjadi OSM beserta tanggal pengambilan. Commit file itu supaya ikut ter-deploy.
   Jika titik pusat diganti, samakan `CENTER` di skrip dan di `vazza-data.js`, lalu jalankan ulang.
