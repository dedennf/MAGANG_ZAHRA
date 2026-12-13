# Panduan Memasukkan Hasil Agisoft Metashape ke Web

Web ini memakai tiga luaran Metashape:

| Luaran | Dipakai di | Format untuk web | Konfigurasi |
|---|---|---|---|
| Model 3D rumah | Bagian "Model 3D" (model-viewer) | `.obj` + `.mtl` + `.jpg`, atau `.glb` | admin, menu Model 3D |
| Ortomosaik | Lapisan peta "Ortomosaik" | PNG/JPEG + batas koordinat, atau tile `{z}/{x}/{y}` | admin, menu Foto udara |
| DEM / DSM | Lapisan peta "DEM / elevasi" | PNG berwarna + batas koordinat | admin, menu Foto udara |

Nama menu di bawah mengikuti Metashape versi 2.x. Di versi 1.x, langkah "Build Point Cloud" bernama "Build Dense Cloud". Kalau menu di versi yang dipakai berbeda, cek manual resmi di https://www.agisoft.com/downloads/user-manuals/

## 1. Alur pengolahan (ringkas)
1. Add Photos, lalu **Align Photos**
2. (Disarankan) pasang marker/GCP agar model berskala meter dan bergeoreferensi
3. **Build Point Cloud**, lalu **Build Mesh**, lalu **Build Texture**
4. **Build DEM**, lalu **Build Orthomosaic**

## 2. Model 3D (`.obj` + tekstur `.jpg`, atau `.glb`)
1. Potong area agar hanya rumah dan halamannya (atur *Region* / hapus bagian mesh yang tidak perlu).
2. Kurangi jumlah face supaya ringan di browser: **Tools > Mesh > Decimate Mesh**.
   Patokan untuk web: sekitar 100 ribu sampai 300 ribu face, tekstur 4096 px.
3. **File > Export > Export Model**, pilih format **Wavefront OBJ (*.obj)** dengan tekstur JPEG.
   Hasilnya tiga jenis file: `.obj`, `.mtl`, dan satu atau beberapa tekstur `.jpg`.
4. Di admin, menu **Model 3D > + Tambah model**, pada isian *File model* pilih **semua file itu sekaligus**
   (tahan Ctrl/Cmd). Browser mengubahnya menjadi satu file `.glb` (tekstur ikut di dalamnya), menampilkan
   pratinjau, lalu mengunggahnya saat disimpan. Bila model diekspor dalam koordinat UTM 48S, lokasi model
   di peta terisi otomatis. Bila model tampil rebah, ganti *Arah atas model* ke sumbu Y.
   Bagian **Kamera dan rotasi model** mengatur tampilan di halaman 3D, dan pratinjau langsung mengikuti:
   - **Pusat sumbu putar**: tekan *Pilih pusat sumbu dengan klik model* lalu klik objek utama (misalnya atap
     rumah), atau isi X, Y, Z (meter, koordinat model). Kamera lalu berputar mengelilingi titik itu,
     bukan tengah seluruh area hasil foto. Kosongkan ketiganya untuk kembali ke tengah model.
   - **Sudut kamera awal**: putar kiri-kanan, kemiringan pandang, jarak kamera, dan sudut lensa. Memutar
     atau memperbesar pratinjau dengan mouse juga mengubah angka-angka ini.
   - **Rotasi model**: memutar model pada sumbu X, Y, Z, misalnya kalau model tampil miring atau menghadap
     ke arah yang salah. Pusat sumbu ikut berputar bersama model.
   - **Putar otomatis**: kecepatan putar di halaman 3D dalam derajat per detik. Nilai minus memutar ke arah
     sebaliknya, 0 membuat model diam.
   - **Fit model** menampilkan seluruh model pas di layar. **Kembalikan otomatis** menghapus semua pengaturan.
   Klik **Simpan model** untuk menerapkannya.
   Versi Metashape yang menyediakan **glTF Binary (*.glb)** juga bisa langsung diunggah sebagai satu file `.glb`.
5. Batas penyimpanan online (paket gratis Supabase) 50 MB per file. Kalau lebih, kurangi face (langkah 2)
   atau perkecil ukuran tekstur saat **Workflow > Build Texture**, lalu ekspor ulang.
6. Posisi label (hotspot) dalam koordinat model (meter). Cara termudah mendapatkannya adalah dengan
   editor resmi model-viewer (https://modelviewer.dev/editor/): buka file `.glb`, klik titik di model, lalu salin
   nilai `data-position` dan `data-normal` ke `hotspots`.

## 3. Ortomosaik
**Cara tercepat: unggah GeoTIFF langsung**
1. **File > Export > Export Orthomosaic > GeoTIFF**. Pilih sistem koordinat **WGS 84 (EPSG:4326)**
   atau **WGS 84 / UTM zone 48S (EPSG:32748)**, lalu centang **Generate TIFF overviews**
   supaya file besar tetap cepat dibaca.
2. Di admin, buka **Foto udara > Tambah lapisan**, lalu pilih file `.tif`. Browser membaca georeferensinya,
   mengisi batas koordinat, jenis (ortomosaik atau DEM), dan legenda elevasi secara otomatis, kemudian
   menyimpannya sebagai WebP (ukuran turun drastis, sisi terpanjang maksimal 4096 px).
3. Untuk sekadar melihat tanpa menyimpan, file `.tif` bisa diseret ke peta di halaman `vazza/`
   (pratinjau lokal, tidak terunggah ke server).

Sistem koordinat yang dikenali: EPSG:4326, 3857, dan UTM WGS 84 (326xx/327xx). File di luar itu
ditolak dengan pesan untuk mengekspor ulang. DEM satu band (float) diwarnai otomatis memakai
rentang persentil 2 sampai 98.

**Cara A: gambar tunggal (area kecil, file < ~10 MB)**
1. **File > Export > Export Orthomosaic > JPEG/PNG**, sistem koordinat **WGS 84 (EPSG:4326)**,
   centang opsi *world file*.
2. Ambil batas koordinat (pojok kiri bawah dan kanan atas), misalnya dengan
   `gdalinfo ortho.tif` dari GDAL/QGIS.
3. Isi `rasters.json`: `"format": "image"`, `"url": "rasters/ortho.png"`,
   `"bounds": [[lat_selatan, lng_barat], [lat_utara, lng_timur]]`.

**Cara B: tile (area besar, lebih ringan)**
1. Ekspor GeoTIFF, lalu buat tile:
   `gdal2tiles.py --xyz -z 16-21 ortho.tif frontend/rasters/ortho_tiles`
   (atau ekspor tile langsung dari Metashape bila tersedia di versi yang dipakai).
2. Isi `rasters.json`: `"format": "tiles"`, `"url": "rasters/ortho_tiles/{z}/{x}/{y}.png"`,
   `"tms": false` (untuk `--xyz`), `"max_zoom": 21`, dan `bounds`.

## 4. DEM / DSM
DEM mentah berisi angka elevasi, jadi harus diberi warna dulu agar bisa ditampilkan:
1. **File > Export > Export DEM** sebagai GeoTIFF (EPSG:4326).
2. Lihat nilai minimum dan maksimum: `gdalinfo -stats dem.tif`.
3. Beri warna: `gdaldem color-relief -alpha dem.tif ramp.txt dem_warna.png`
   (`ramp.txt` berisi pasangan `nilai R G B`, contohnya ada di dokumentasi gdaldem).
4. Isi `rasters.json` (format `image`), dan perbarui `legenda.min`, `legenda.max`, `legenda.satuan` (misalnya `"m"`)
   sesuai hasil langkah 2.

## Catatan
- Semua file contoh (`models/rumah-contoh.glb`, `rasters/*-contoh.png`) adalah placeholder dan boleh dihapus.
- File-file ini diunggah lewat halaman admin (menu Model 3D dan Foto udara) lalu disajikan dari `/api/models` dan `/api/rasters`.
- Versi online memakai Supabase Storage. Paket gratisnya membatasi 50 MB per file, jadi kecilkan model (Decimate Mesh, tekstur 4096 px atau 2048 px) dan foto udara bila melebihi batas itu.
