/**
 * Lapisan akses data. Front end hanya memanggil fungsi di sini.
 * Bentuk respons API sama dengan file di data/ (lihat docs/API_CONTRACT.md).
 */
window.DataAPI = (function () {
  const cfg = window.APP_CONFIG;

  async function getJSON(url) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Gagal memuat ${url} (${res.status})`);
    return res.json();
  }

  // Tentukan sekali: pakai back end atau file statis
  let modePromise = null;
  function mode() {
    if (!modePromise) {
      modePromise = cfg.DATA_MODE !== 'auto'
        ? Promise.resolve(cfg.DATA_MODE)
        : fetch(`${cfg.API_BASE_URL}/health`, { cache: 'no-store' })
            .then((r) => (r.ok ? 'api' : 'static'))
            .catch(() => 'static');
    }
    return modePromise;
  }

  async function load(apiPath, staticPath) {
    return (await mode()) === 'api' ? getJSON(cfg.API_BASE_URL + apiPath) : getJSON(staticPath);
  }

  return {
    mode,
    /** Identitas pembuat */
    async getIdentity() {
      return (await mode()) === 'api' ? getJSON(`${cfg.API_BASE_URL}/identity`) : (cfg.IDENTITAS || {});
    },
    /** Teks artikel (latar belakang, penjelasan peta, analisis, penutup) */
    async getKonten() {
      try { return await load('/konten', 'data/konten.json'); } catch (e) { return getJSON('data/konten.json'); }
    },
    /** GeoJSON FeatureCollection grid heksagon */
    getGrid: () => load('/grid', 'data/grid.geojson'),
    /** { meta, data: Listing[] } */
    getListings: () => load('/listings', 'data/listings.json'),
    /** { meta, data: Model3D[] } – model hasil Agisoft Metashape */
    getModels: () => load('/models', 'data/models.json'),
    /** { meta, data: Raster[] } – ortomosaik & DEM hasil Agisoft Metashape */
    getRasters: () => load('/rasters', 'data/rasters.json'),
  };
})();
