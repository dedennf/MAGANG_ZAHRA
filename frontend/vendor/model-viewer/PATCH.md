# Tambalan lokal model-viewer

`model-viewer-umd.min.js` diberi satu tambalan kecil:

- `onUpdateScene` pada AR renderer sekarang hanya membuat panel menu AR kalau AR sedang aktif (`this.isPresenting&&`).
  Tanpa tambalan ini, mengubah `orientation` (rotasi model) saat tidak dalam mode AR melempar error
  `Cannot read properties of null (reading 'add')`. Akibatnya framing kamera tidak diperbarui, dan pusat sumbu kamera meleset.

Kalau file ini diganti versi baru, cek apakah bug itu sudah diperbaiki sebelum menghapus catatan ini.
