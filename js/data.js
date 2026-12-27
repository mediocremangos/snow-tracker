// Snow Tracker — live data loading with caching, plus ?demo=1 snapshot mode.
import { RESORTS } from './resorts.js';
import { parseNoaaGrid, computeSnotel, parseOpenMeteo, pickBestDay, resortScore } from './logic.js';

export const NWS_UA_NOTE = 'Snow Tracker personal ski forecast app';
const CACHE_KEY = 'snow-tracker-cache-v1';
const POINTS_KEY = 'snow-tracker-points-v1';
export const CACHE_TTL_MS = 30 * 60 * 1000;

async function getJson(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeoutMs || 20000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: opts.headers || {} });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json();
  } finally { clearTimeout(t); }
}

function lsGet(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } }
function lsSet(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* quota */ } }

async function nwsGridUrl(resort) {
  const pts = lsGet(POINTS_KEY) || {};
  if (pts[resort.id]) return pts[resort.id];
  const p = await getJson(`https://api.weather.gov/points/${resort.lat.toFixed(4)},${resort.lon.toFixed(4)}`);
  const url = p.properties.forecastGridData;
  pts[resort.id] = { grid: url, tz: p.properties.timeZone, office: p.properties.gridId };
  lsSet(POINTS_KEY, pts);
  return pts[resort.id];
}

export function nwsForecastPageUrl(resort) {
  return `https://forecast.weather.gov/MapClick.php?lat=${resort.lat.toFixed(4)}&lon=${resort.lon.toFixed(4)}`;
}
export function snotelPageUrl(triplet) {
  const [id, st] = triplet.split(':');
  return `https://wcc.sc.egov.usda.gov/nwcc/site?sitenum=${id}&state=${st.toLowerCase()}`;
}

async function fetchSnotelAll() {
  const trips = [...new Set(RESORTS.map(r => r.snotel.triplet))];
  const end = new Date();
  const begin = new Date(end.getTime() - 3 * 86400000);
  const fmt = d => d.toISOString().slice(0, 10);
  const url = 'https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data?stationTriplets=' + trips.join(',')
    + '&elements=SNWD,WTEQ,TOBS&duration=HOURLY&beginDate=' + fmt(begin) + '&endDate=' + fmt(new Date(end.getTime() + 86400000));
  const arr = await getJson(url, { timeoutMs: 30000 });
  const map = {};
  for (const s of arr) map[s.stationTriplet] = s;
  return map;
}

async function fetchOpenMeteoAll() {
  const lats = RESORTS.map(r => r.lat.toFixed(4)).join(',');
  const lons = RESORTS.map(r => r.lon.toFixed(4)).join(',');
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}`
    + '&daily=snowfall_sum&hourly=snowfall&models=gfs_seamless,ncep_hrrr_conus'
    + '&forecast_days=8&past_days=2&timezone=auto&precipitation_unit=inch';
  const j = await getJson(url, { timeoutMs: 30000 });
  const arr = Array.isArray(j) ? j : [j];
  const map = {};
  RESORTS.forEach((r, i) => { map[r.id] = arr[i]; });
  return map;
}

/** Fetch raw payloads from all sources. Each source fails independently. */
export async function fetchLiveRaw() {
  const errors = [];
  const noaa = {};
  const noaaJobs = RESORTS.map(async r => {
    try {
      const info = await nwsGridUrl(r);
      noaa[r.id] = await getJson(info.grid, { headers: { Accept: 'application/geo+json' } });
    } catch (e) { errors.push(`NOAA ${r.name}: ${e.message}`); }
  });
  const snotelJob = fetchSnotelAll().catch(e => { errors.push('SNOTEL: ' + e.message); return null; });
  const omJob = fetchOpenMeteoAll().catch(e => { errors.push('Open-Meteo GFS: ' + e.message); return null; });
  const [, snotel, om] = await Promise.all([Promise.all(noaaJobs), snotelJob, omJob]);
  return { fetchedAt: Date.now(), noaa, snotel, openMeteo: om, errors };
}

/** Turn raw payloads into per-resort view models. */
export function buildModels(raw, nowMs = Date.now()) {
  return RESORTS.map(resort => {
    const grid = raw.noaa && raw.noaa[resort.id];
    const n = grid ? parseNoaaGrid(grid, resort.tz, nowMs, 7) : { days: [], current: {}, updated: null };
    const stRaw = raw.snotel && raw.snotel[resort.snotel.triplet];
    const snotel = stRaw ? computeSnotel(stRaw, nowMs, -8) : { ok: false, status: raw.snotel ? 'no data' : 'unavailable' };
    const om = parseOpenMeteo(raw.openMeteo && raw.openMeteo[resort.id], nowMs);
    const days = (n.days || []).map(d => ({
      ...d,
      gfsIn: om.gfs.has(d.date) ? om.gfs.get(d.date) : null,
      hrrrIn: om.hrrr.has(d.date) ? om.hrrr.get(d.date) : null,
    }));
    const m = {
      resort, days, current: n.current || {}, noaaUpdated: n.updated, noaaOk: !!grid,
      snotel, modelPast24: om.past24Gfs,
    };
    m.bestDayIndex = pickBestDay(days);
    const sc = resortScore(m);
    m.score = sc.score; m.total7 = sc.total7;
    m.next3 = Math.round(days.slice(0, 3).reduce((a, d) => a + (d.snowIn || 0), 0) * 10) / 10;
    return m;
  });
}

export function loadCache() { return lsGet(CACHE_KEY); }
export function saveCache(raw) { lsSet(CACHE_KEY, raw); }

export async function loadDemo() {
  const j = await getJson('./data/demo.json');
  return j;
}
