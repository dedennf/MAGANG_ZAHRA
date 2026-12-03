/**
 * Lapisan akses data. Front end hanya memanggil fungsi di sini,
 * jadi saat back end siap cukup ganti DATA_MODE di config.js.
 * Bentuk respons API harus sama dengan file di data/ (lihat docs/API_CONTRACT.md).
 */
window.DataAPI = (function () {
  const cfg = window.APP_CONFIG;

  async function getJSON(url) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Gagal memuat ${url} (${res.status})`);
    return res.json();
  }

  const isApi = () => cfg.DATA_MODE === 'api';

  return {
    /** GeoJSON FeatureCollection grid heksagon */
    getGrid() {
      return getJSON(isApi() ? `${cfg.API_BASE_URL}/grid` : 'data/grid.geojson');
    },
    /** { meta, data: Listing[] } */
    getListings() {
      return getJSON(isApi() ? `${cfg.API_BASE_URL}/listings` : 'data/listings.json');
    },
    /** { meta, data: Model3D[] } – model hasil Agisoft Metashape */
    getModels() {
      return getJSON(isApi() ? `${cfg.API_BASE_URL}/models` : 'data/models.json');
    },
    /** { meta, data: Raster[] } – ortomosaik & DEM hasil Agisoft Metashape */
    getRasters() {
      return getJSON(isApi() ? `${cfg.API_BASE_URL}/rasters` : 'data/rasters.json');
    },
  };
})();
