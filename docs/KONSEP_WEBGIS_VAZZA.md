# Konsep Front End: WebGIS Pemasaran Vazza Living at Graha Raya

Status: **konsep, belum dieksekusi.** Dokumen ini jadi pegangan sebelum kode front end ditulis ulang.
Data proyek di bawah (tipe unit, harga, akses) diambil dari listing pemasaran publik dan **wajib dicek ulang
dengan tim pemasaran PT Jaya Real Property** sebelum tayang.

---

## 1. Ide besarnya

Web perumahan biasa menjual *rumah*. Web ini menjual *lokasi* sekaligus rumahnya.

Pengunjung datang ke satu peta. Di tengahnya ada cluster Vazza Living, dikelilingi lingkaran radius
seperti fitur analisis lokasi di platform WebGIS (contoh tangkapan layar: panel Demografi,
Perkiraan nilai tanah, Point of Interest, Kerawanan bencana). Panel samping menjawab pertanyaan
calon pembeli satu per satu: siapa tetangganya, berapa nilai tanahnya, apa saja yang dekat,
aman dari banjir atau tidak, lalu seperti apa rumahnya, lewat model 3D rumah contoh.

Jadi alurnya: **lokasi dulu, rumah kemudian, lalu ajakan menghubungi sales.**

## 2. Siapa penggunanya

| Pengguna | Yang dicari | Fitur yang melayani |
|---|---|---|
| Calon pembeli (keluarga muda, pekerja Jakarta) | Akses ke tol/KRL, sekolah, RS, harga, keamanan lingkungan | Panel analisis radius, waktu tempuh, tipe unit, rumah contoh 3D |
| Investor | Nilai tanah, tren harga sekitar | Kartu nilai tanah, perbandingan listing sekitar |
| Tim sales JRP | Alat presentasi saat pameran atau di kantor pemasaran | Mode presentasi (layar penuh), siteplan status unit |
| Penilai magang (kampus) | Bukti analisis spasial | Metodologi, sumber data, hasil olah drone (ortomosaik, DEM, 3D) |

## 3. Fakta proyek yang sudah ditemukan (perlu verifikasi)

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
| Gambar siteplan statis | Listing [Rumah123](https://www.rumah123.com/perumahan-baru/properti/tangerang/summarecon-serpong/nps1786/) | Ditingkatkan jadi siteplan di atas peta |
| Siteplan interaktif dengan status kavling | Ditawarkan vendor seperti [Anewgo](https://anewgo.com/communities) | Ya, status unit (tersedia, dipesan, terjual) |
| Tombol WhatsApp, simulasi KPR | Umum di listing portal | Ya |

Yang **jarang** ada di web pengembang: analisis lingkungan berbasis peta (demografi, nilai tanah, rawan bencana)
dalam radius tertentu. Biasanya ini hanya ada di platform WebGIS. Di sinilah nilai beda web ini.

## 5. Tata letak

### Desktop (≥ 1024 px)

```
┌──────────────────────────────────────────────────────────────┬───────────────────────────┐
│ [logo JRP] Vazza Living at Graha Raya     [Cari lokasi ...]  │  PROYEK │ SEKITAR │ ALAT  │
├──────────────────────────────────────────────────────────────┼───────────────────────────┤
│                                                              │ ┌───────────────────────┐ │
│                   PETA (Leaflet)                             │ │ Demografi             │ │
│                                                              │ │ Kel. Pakujaya         │ │
│        · · POI · ·    ╭───────────╮                          │ │ Penduduk  ...         │ │
│     ·          · ·   ╱   radius    ╲      [stasiun]          │ └───────────────────────┘ │
│   [tol]   ·         │   ◉ Vazza    │  ·                      │ ┌───────────────────────┐ │
│      ·      ·        ╲   1/3/5 km ╱                          │ │ Nilai tanah           │ │
│          ·             ╰─────────╯     ·                     │ │ ZNT  Rp ... /m²       │ │
│                                                              │ └───────────────────────┘ │
│  [Lapisan ▾] [Radius 1 · 3 · 5 km] [Peta dasar ▾]            │ ┌───────────────────────┐ │
│                                      skala | atribusi OSM    │ │ Kerawanan bencana  ▸  │ │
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
│ PROYEK SEKITAR ALAT  │
│ [kartu ringkas ...]  │
└──────────────────────┘
│ [WhatsApp sales]     │  ← tombol tetap di bawah
```

## 6. Isi panel

### Tab PROYEK (jualan rumahnya)
1. **Ringkasan cluster:** nama, pengembang, alamat, foto utama, tombol "Jadwalkan kunjungan".
2. **Tipe unit:** kartu per tipe (LT/LB, kamar, harga mulai, cicilan mulai). Klik kartu membuka detail dan denah.
3. **Rumah contoh 3D:** model-viewer dengan label bernomor (atap, carport, taman), tombol AR di HP. Model dari pemotretan
   drone yang diolah Agisoft Metashape, sama seperti yang sudah jalan di versi sekarang.
4. **Siteplan di peta:** gambar siteplan ditumpuk tepat di atas peta (georeferensi), tiap kavling berwarna sesuai status.
5. **Simulasi KPR:** harga, uang muka, tenor, bunga, hasil cicilan per bulan. Diberi catatan bahwa angka hanya ilustrasi.

### Tab SEKITAR (jualan lokasinya, gaya analisis radius)
Semua kartu dihitung untuk **lingkaran radius yang aktif** (1, 3, atau 5 km) dan bisa dipindah dengan klik titik lain di peta
supaya pengunjung bisa membandingkan dengan lokasi lain.

| Kartu | Isi | Sumber data |
|---|---|---|
| Demografi | jumlah penduduk dan kepadatan kecamatan/kelurahan yang tersentuh radius | BPS Kota Tangerang Selatan (Kecamatan Dalam Angka) |
| Nilai tanah | kisaran Zona Nilai Tanah dan median harga listing sekitar per m² | Bhumi ATR/BPN (dibaca manual, ada disclaimer) dan data listing yang dikumpulkan saat magang |
| Point of Interest | jumlah per kategori dengan batang horizontal (sekolah, RS, belanja, ibadah, transportasi, kuliner) | OpenStreetMap, wajib mencantumkan atribusi |
| Kerawanan bencana | tingkat bahaya banjir, longsor dengan legenda 5 kelas | inaRISK BNPB |
| Aksesibilitas | waktu tempuh ke tol, stasiun KRL, RS, sekolah, mal terdekat | Dihitung dari jaringan jalan OSM |
| Lahan dari udara | ortomosaik dan DEM hasil drone | Pemotretan sendiri, olah Metashape |

### Tab ALAT
- Ubah radius, pindah titik analisis, bandingkan dua titik berdampingan.
- Unduh ringkasan lokasi (PDF satu halaman) untuk dibawa calon pembeli.
- Mode presentasi untuk sales: layar penuh, tanpa menu, tombol besar.

## 7. Lapisan peta

| Lapisan | Bentuk | Bawaan |
|---|---|---|
| Titik Vazza Living + lingkaran radius | titik + poligon | menyala |
| Siteplan dengan status unit | gambar + poligon kavling | menyala saat zoom dekat |
| POI per kategori | titik berwarna, dikelompokkan saat zoom jauh | menyala |
| Bahaya banjir | poligon/raster 5 kelas, transparan | mati |
| Zona nilai tanah / grid harga | poligon berwarna (choropleth) | mati |
| Ortomosaik dan DEM drone | raster | mati |
| Rute akses utama (tol, stasiun, shuttle) | garis | mati |

## 8. Sumber data dan catatan kejujuran

| Data | Status | Catatan |
|---|---|---|
| Tipe unit, harga, siteplan, status unit | **minta JRP** | Data listing publik hanya untuk dummy sementara |
| BPS Kota Tangerang Selatan | tersedia publik | Tingkat kecamatan, ada tahun terbitnya, cantumkan |
| OpenStreetMap POI | tersedia publik | Lisensi ODbL, wajib atribusi "© OpenStreetMap contributors". Kelengkapan POI di Indonesia tidak merata, perlu dicek lapangan |
| inaRISK BNPB | tersedia, akses teknis perlu diuji | Panduan BNPB menyebut layanan ArcGIS REST di inarisk.bnpb.go.id ([materi BNPB di ITS](https://www.its.ac.id/tgeofisika/wp-content/uploads/sites/33/2024/03/Materi-Kuliah-Tamu-Teknik-Geofisika-ITS_Pengenalan-inaRISK_23Maret2024.pdf)). Bila tidak bisa dipanggil langsung, ekspor sekali lalu simpan sebagai lapisan sendiri |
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
| Viewer 3D dengan label bernomor dan AR | dipakai lagi, dipindah ke tab PROYEK |
| Lapisan ortomosaik dan DEM | dipakai lagi |
| Backend Vercel + Supabase + admin | dipakai lagi, tabel baru: unit, POI, zona bencana, kartu demografi |
| Artikel panjang (latar, analisis, penutup) | dipindah ke halaman "Tentang analisis" terpisah, supaya halaman utama fokus ke peta |
| Grid heksagon harga Bintaro | jadi salah satu lapisan nilai tanah, opsional |

## 11. Tahap eksekusi (usulan)

1. **Wireframe interaktif statis**: peta + panel tiga tab dengan data dummy, untuk disetujui pembimbing dan JRP.
2. **Data lingkungan**: kumpulkan BPS, POI OSM, bahaya banjir inaRISK, kisaran ZNT. Simpan sebagai GeoJSON.
3. **Analisis radius di browser**: hitung isi kartu dari titik dan radius (Turf.js atau hitungan sederhana jarak).
4. **Tab PROYEK**: tipe unit, 3D, siteplan, simulasi KPR.
5. **Admin**: menu baru untuk unit, status kavling, POI, dan kartu sumber data.
6. **Uji di HP dan uji pengguna kecil** (5 orang cukup) sebelum presentasi akhir.

## 12. Keputusan yang perlu diambil

1. Penulisan resmi nama cluster dan izin memakai logo/foto/harga dari JRP.
2. Radius bawaan: 1 km, 3 km, atau 5 km.
3. Apakah titik analisis boleh dipindah bebas oleh pengunjung atau dikunci di Vazza Living saja.
4. Apakah data harga grid Bintaro versi sekarang tetap ditampilkan.
5. Apakah ada data status unit (tersedia/terjual) yang boleh dibuka ke publik.
