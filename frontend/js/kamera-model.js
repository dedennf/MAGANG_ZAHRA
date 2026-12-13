/**
 * Pengaturan kamera dan rotasi model 3D (dipakai admin, halaman 3D, dan pengujian Node).
 *
 * Data yang disimpan (semua teks, format model-viewer):
 *   pusat    "x y z" (m)  titik pusat putaran dalam koordinat MODEL (hasil klik model)
 *   target   "x y z" (m)  titik yang sama dalam koordinat SCENE, dipakai camera-target
 *   orbit    "θdeg φdeg r m"  sudut kamera awal
 *   fov      "Ndeg"        sudut lensa
 *   orientasi "roll pitch yaw" (deg)  rotasi model, atribut orientation model-viewer
 *   putar    "Ndeg"        kecepatan putar otomatis per detik (minus = arah sebaliknya, 0 = diam)
 *
 * Kenapa pusat dan target dibedakan: model-viewer memutar model (orientation) dengan Euler urutan YXZ
 * (x = pitch, y = yaw, z = roll), sedangkan camera-target dibaca di ruang scene. Titik hasil klik
 * ada di ruang model, jadi harus ikut diputar supaya kamera tetap mengorbit titik yang sama.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KameraModel = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const RAD = Math.PI / 180;
  const bulat = (v, n = 3) => Number(v.toFixed(n)) || 0; // || 0 membuang -0

  /** Titik ruang model -> ruang scene. rot = [rx, ry, rz] derajat (sumbu X, Y, Z model). */
  function keScene(p, rot) {
    let [x, y, z] = p;
    const [ax, ay, az] = (rot || [0, 0, 0]).map((d) => d * RAD);
    // R = Ry · Rx · Rz (Euler YXZ three.js): putar Z dulu, lalu X, lalu Y
    [x, y] = [x * Math.cos(az) - y * Math.sin(az), x * Math.sin(az) + y * Math.cos(az)];
    [y, z] = [y * Math.cos(ax) - z * Math.sin(ax), y * Math.sin(ax) + z * Math.cos(ax)];
    [x, z] = [x * Math.cos(ay) + z * Math.sin(ay), -x * Math.sin(ay) + z * Math.cos(ay)];
    return [x, y, z];
  }

  const angka = (s) => String(s || '').trim().split(/\s+/).map((t) => parseFloat(t));
  const vec = (p) => p.map((v) => `${bulat(v)}m`).join(' ');
  /** "roll pitch yaw" model-viewer <-> [rx, ry, rz] */
  const keOrientasi = ([rx, ry, rz]) => `${bulat(rz, 1)}deg ${bulat(rx, 1)}deg ${bulat(ry, 1)}deg`;
  function dariOrientasi(s) {
    const [roll, pitch, yaw] = angka(s);
    return [pitch, yaw, roll].every(Number.isFinite) ? [pitch, yaw, roll] : [0, 0, 0];
  }
  /** sudut ke rentang -180..180 */
  const normal180 = (d) => { const v = ((d + 180) % 360 + 360) % 360 - 180; return bulat(v, 1); };

  /** Data tersimpan -> isian pengaturan (angka). */
  function dariData(k) {
    k = k || {};
    const [theta, phi, radius] = angka(k.orbit);
    const pusat = angka(k.pusat || k.target);
    const putar = parseFloat(k.putar);
    return {
      pusat: pusat.length === 3 && pusat.every(Number.isFinite) ? pusat : null,
      theta: Number.isFinite(theta) ? normal180(theta) : 35,
      phi: Number.isFinite(phi) ? phi : 70,
      radius: Number.isFinite(radius) ? radius : null,
      fov: Number.isFinite(parseFloat(k.fov)) ? parseFloat(k.fov) : null,
      rot: k.orientasi ? dariOrientasi(k.orientasi) : [0, 0, 0],
      putar: Number.isFinite(putar) ? putar : 14,
    };
  }

  /** Isian pengaturan -> nilai atribut model-viewer. */
  function keViewer(c) {
    return {
      target: c.pusat ? vec(keScene(c.pusat, c.rot)) : 'auto auto auto',
      orbit: `${bulat(c.theta, 1)}deg ${bulat(c.phi, 1)}deg ${c.radius == null ? 'auto' : `${bulat(c.radius, 2)}m`}`,
      fov: c.fov == null ? 'auto' : `${bulat(c.fov, 1)}deg`,
      orientasi: keOrientasi(c.rot),
      putar: `${bulat(c.putar, 1)}deg`,
    };
  }

  /** Isian pengaturan -> data yang dikirim ke server. */
  function keData(c) {
    const v = keViewer(c);
    const out = { orientasi: v.orientasi, putar: v.putar };
    if (c.pusat) { out.pusat = vec(c.pusat); out.target = v.target; }
    if (c.radius != null || c.theta !== 35 || c.phi !== 70) out.orbit = v.orbit; // jarak boleh "auto" (hasil fit)
    if (c.fov != null) out.fov = v.fov;
    return out;
  }

  /** Posisi label (ruang model) -> titik scene, untuk memfokuskan kamera ke label. */
  function labelKeTarget(posisi, orientasi) {
    const p = angka(posisi);
    if (p.length !== 3 || !p.every(Number.isFinite)) return posisi;
    return vec(keScene(p, dariOrientasi(orientasi)));
  }

  return { keScene, dariData, keViewer, keData, labelKeTarget, normal180, dariOrientasi, keOrientasi };
}));
