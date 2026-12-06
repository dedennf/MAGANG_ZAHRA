'use strict';
/**
 * Penulis GeoTIFF minimal untuk pengujian (little endian, satu strip, tanpa kompresi).
 * Mendukung uint8 banyak band (RGB/RGBA) dan float32 satu band (DEM), plus tag GeoTIFF dan GDAL_NODATA.
 */
const TYPE = { BYTE: 1, ASCII: 2, SHORT: 3, LONG: 4, DOUBLE: 12 };
const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 12: 8 };

function writeGeoTiff({ width, height, bands, float = false, geo = null, nodata = null, photometric = null, colorMap = null, jpeg = null }) {
  const spp = jpeg ? 3 : bands.length;
  const bps = float ? 4 : 1;
  // jpeg: satu strip berisi aliran JPEG utuh (kompresi 7), bands diabaikan
  const pixels = jpeg ? Buffer.from(jpeg) : Buffer.alloc(width * height * spp * bps);
  for (let i = 0; !jpeg && i < width * height; i++) {
    for (let b = 0; b < spp; b++) {
      const o = (i * spp + b) * bps;
      if (float) pixels.writeFloatLE(bands[b][i], o); else pixels[o] = bands[b][i];
    }
  }

  const tags = [
    [256, TYPE.LONG, [width]],
    [257, TYPE.LONG, [height]],
    [258, TYPE.SHORT, Array(spp).fill(bps * 8)],
    [259, TYPE.SHORT, [jpeg ? 7 : 1]],
    [262, TYPE.SHORT, [photometric ?? (spp >= 3 ? 2 : 1)]],
    [273, TYPE.LONG, [0]], // diisi belakangan
    [277, TYPE.SHORT, [spp]],
    [278, TYPE.LONG, [height]],
    [279, TYPE.LONG, [pixels.length]],
    [284, TYPE.SHORT, [1]],
  ];
  if (spp === 4 || spp === 2) tags.push([338, TYPE.SHORT, [2]]);
  if (colorMap) tags.push([320, TYPE.SHORT, colorMap]);
  tags.push([339, TYPE.SHORT, Array(spp).fill(float ? 3 : 1)]);
  if (geo) {
    tags.push([33550, TYPE.DOUBLE, [geo.res[0], geo.res[1], 0]]);
    tags.push([33922, TYPE.DOUBLE, [0, 0, 0, geo.origin[0], geo.origin[1], 0]]);
  }
  if (geo && !geo.tanpaKunci) {
    const keys = [[1024, geo.epsgType === 'geographic' ? 2 : 1], [1025, 1]];
    if (geo.epsgType === 'geographic') keys.push([2048, geo.epsg]); else keys.push([3072, geo.epsg]);
    tags.push([34735, TYPE.SHORT, [1, 1, 0, keys.length, ...keys.flatMap(([k, v]) => [k, 0, 1, v])]]);
  }
  if (nodata != null) tags.push([42113, TYPE.ASCII, `${nodata}\0`]);
  tags.sort((a, b) => a[0] - b[0]);

  const ifdOffset = 8;
  const ifdSize = 2 + tags.length * 12 + 4;
  let extra = ifdOffset + ifdSize;
  const extraParts = [];
  const entries = tags.map(([tag, type, vals]) => {
    const count = type === TYPE.ASCII ? vals.length : vals.length;
    const bytes = count * SIZE[type];
    const buf = Buffer.alloc(Math.max(4, bytes));
    if (type === TYPE.ASCII) buf.write(vals, 0, 'latin1');
    else vals.forEach((v, i) => {
      if (type === TYPE.SHORT) buf.writeUInt16LE(v, i * 2);
      else if (type === TYPE.LONG) buf.writeUInt32LE(v, i * 4);
      else if (type === TYPE.DOUBLE) buf.writeDoubleLE(v, i * 8);
      else buf[i] = v;
    });
    let valueField;
    if (bytes <= 4) valueField = buf.subarray(0, 4);
    else {
      valueField = Buffer.alloc(4); valueField.writeUInt32LE(extra, 0);
      extraParts.push(buf.subarray(0, bytes)); extra += bytes + (bytes % 2);
      if (bytes % 2) extraParts.push(Buffer.alloc(1));
    }
    return { tag, type, count, valueField };
  });
  const pixelOffset = extra;
  const strip = entries.find((e) => e.tag === 273);
  strip.valueField = Buffer.alloc(4); strip.valueField.writeUInt32LE(pixelOffset, 0);

  const head = Buffer.alloc(8);
  head.write('II', 0, 'latin1'); head.writeUInt16LE(42, 2); head.writeUInt32LE(ifdOffset, 4);
  const ifd = Buffer.alloc(ifdSize);
  ifd.writeUInt16LE(entries.length, 0);
  entries.forEach((e, i) => {
    const o = 2 + i * 12;
    ifd.writeUInt16LE(e.tag, o); ifd.writeUInt16LE(e.type, o + 2); ifd.writeUInt32LE(e.count, o + 4);
    e.valueField.copy(ifd, o + 8);
  });
  ifd.writeUInt32LE(0, ifdSize - 4);
  const all = Buffer.concat([head, ifd, ...extraParts, pixels]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.byteLength);
}

module.exports = { writeGeoTiff };
