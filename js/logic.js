// Snow Tracker — pure, testable data logic. No DOM access here.
// Sources: NOAA/NWS api.weather.gov (forecastGridData), USDA NRCS SNOTEL (AWDB REST),
// NOAA GFS via Open-Meteo (cross-check only). No resort-reported numbers anywhere.

export const MM_PER_INCH = 25.4;

// ---------- time helpers ----------

/** Parse an ISO-8601 duration like "PT6H", "P1DT3H", "P2D" into milliseconds. */
export function parseIsoDuration(dur) {
  const m = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(dur || '');
  if (!m) throw new Error('Bad ISO duration: ' + dur);
  const d = +(m[1] || 0), h = +(m[2] || 0), mi = +(m[3] || 0), s = +(m[4] || 0);
  return ((d * 24 + h) * 60 + mi) * 60000 + s * 1000;
}

/** Split an NWS validTime "start/duration" into [startMs, endMs]. */
export function parseValidTime(vt) {
  const [start, dur] = String(vt).split('/');
  const s = Date.parse(start);
  return [s, s + parseIsoDuration(dur)];
}

const fmtCache = new Map();
function partsFormatter(tz) {
  if (!fmtCache.has(tz)) {
    fmtCache.set(tz, new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', weekday: 'short',
    }));
  }
  return fmtCache.get(tz);
}

/** Local calendar parts of an instant in a time zone. */
export function localParts(ms, tz) {
  const out = {};
  for (const p of partsFormatter(tz).formatToParts(new Date(ms))) out[p.type] = p.value;
  return {
    year: +out.year, month: +out.month, day: +out.day,
    hour: +out.hour % 24, minute: +out.minute, weekday: out.weekday,
    date: `${out.year}-${out.month}-${out.day}`,
  };
}

export function localDateKey(ms, tz) { return localParts(ms, tz).date; }

/** Add n days to a YYYY-MM-DD key. */
export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export function weekdayOfKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

export function isWeekendKey(key) { const w = weekdayOfKey(key); return w === 'Sat' || w === 'Sun'; }

// ---------- unit helpers ----------

export function toInches(value, uom) {
  if (value == null || Number.isNaN(value)) return null;
  const u = String(uom || '').toLowerCase();
  if (u.includes('mm')) return value / MM_PER_INCH;
  if (u.includes(':cm') || u.endsWith('cm')) return value / 2.54;
  if (u.includes(':m') && !u.includes('mm') && !u.includes('cm')) return value * 39.3701;
  if (u.includes('[in_i]') || u.includes('inch')) return value;
  return value / MM_PER_INCH; // NWS snowfallAmount is mm
}
export const cToF = c => (c == null ? null : c * 9 / 5 + 32);
export function toMph(value, uom) {
  if (value == null) return null;
  const u = String(uom || '').toLowerCase();
  if (u.includes('km_h') || u.includes('km/h')) return value * 0.621371;
  if (u.includes('m_s')) return value * 2.23694;
  if (u.includes('kn')) return value * 1.15078;
  return value; // already mph
}
export function tempToF(value, uom) {
  if (value == null) return null;
  return String(uom || '').includes('degF') ? value : cToF(value);
}

// ---------- NOAA grid parsing ----------

/**
 * Expand an NWS grid series ({uom, values:[{validTime, value}]}) into hourly samples.
 * Each hour gets the value of the interval covering it (NWS intervals are stepwise).
 */
export function expandHourly(series, convert = v => v) {
  const hours = new Map();
  if (!series || !Array.isArray(series.values)) return hours;
  for (const v of series.values) {
    if (v.value == null) continue;
    const [s, e] = parseValidTime(v.validTime);
    for (let t = s; t < e; t += 3600000) hours.set(t, convert(v.value, series.uom));
  }
  return hours;
}

/**
 * Distribute an accumulated NWS series (e.g. snowfallAmount, mm per interval) across hours,
 * proportionally by time, then sum by local calendar day in tz.
 * Returns Map<YYYY-MM-DD, inches>.
 */
export function accumulateByLocalDay(series, tz) {
  const days = new Map();
  if (!series || !Array.isArray(series.values)) return days;
  for (const v of series.values) {
    if (v.value == null) continue;
    const [s, e] = parseValidTime(v.validTime);
    const total = toInches(v.value, series.uom);
    const nHours = Math.max(1, Math.round((e - s) / 3600000));
    const perHour = total / nHours;
    for (let i = 0; i < nHours; i++) {
      const key = localDateKey(s + i * 3600000 + 60000, tz); // +1 min guards exact boundaries
      days.set(key, (days.get(key) || 0) + perHour);
    }
  }
  return days;
}

function dayAgg(hourly, tz, fn) {
  const buckets = new Map();
  for (const [t, val] of hourly) {
    if (val == null) continue;
    const k = localDateKey(t, tz);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(val);
  }
  const out = new Map();
  for (const [k, arr] of buckets) out.set(k, fn(arr));
  return out;
}
const maxOf = a => Math.max(...a);
const minOf = a => Math.min(...a);
const avgOf = a => a.reduce((x, y) => x + y, 0) / a.length;

/**
 * Ski-day snowfall buckets.
 * First-chair fresh snow for ski day D = 4:00 PM local on D-1 through 8:59 AM local on D.
 * Daytime snow for ski day D = 9:00 AM through 3:59 PM local on D.
 * Each hour maps to exactly one bucket:
 *   local hour 16..23 on date X -> freshIn of X+1
 *   local hour 0..8 on date X   -> freshIn of X
 *   local hour 9..15 on date X  -> daytimeIn of X
 * Returns Map<skiDay, { freshIn, daytimeIn }> in inches (unrounded).
 */
export function skiDayBuckets(series, tz) {
  const days = new Map();
  const add = (key, field, inches) => {
    if (!days.has(key)) days.set(key, { freshIn: 0, daytimeIn: 0 });
    days.get(key)[field] += inches;
  };
  if (!series || !Array.isArray(series.values)) return days;
  for (const v of series.values) {
    if (v.value == null) continue;
    const [s, e] = parseValidTime(v.validTime);
    const total = toInches(v.value, series.uom);
    const nHours = Math.max(1, Math.round((e - s) / 3600000));
    const perHour = total / nHours;
    for (let i = 0; i < nHours; i++) {
      const lp = localParts(s + i * 3600000 + 60000, tz);
      if (lp.hour >= 16) add(addDays(lp.date, 1), 'freshIn', perHour);
      else if (lp.hour <= 8) add(lp.date, 'freshIn', perHour);
      else add(lp.date, 'daytimeIn', perHour);
    }
  }
  return days;
}

/** Earliest instant covered by an NWS series, or null. */
export function seriesStartMs(series) {
  if (!series || !Array.isArray(series.values) || !series.values.length) return null;
  let min = Infinity;
  for (const v of series.values) {
    const [s] = parseValidTime(v.validTime);
    if (s < min) min = s;
  }
  return Number.isFinite(min) ? min : null;
}

/** UTC ms for a local wall time in tz. Walks hourly offsets so DST is handled. */
export function localWallToMs(dateKey, hour, tz) {
  const [y, m, d] = dateKey.split('-').map(Number);
  // Start from UTC midnight of that date, then search +/- 14h.
  const base = Date.UTC(y, m - 1, d, 0, 0);
  for (let off = -36; off <= 36; off++) {
    const t = base + off * 3600000;
    const lp = localParts(t, tz);
    if (lp.date === dateKey && lp.hour === hour && lp.minute === 0) return t;
  }
  return base;
}

/**
 * Parse an NWS forecastGridData response into per-local-day rows for the next `numDays` days
 * starting today (local mountain date).
 */
export function parseNoaaGrid(grid, tz, nowMs = Date.now(), numDays = 7) {
  const p = grid && grid.properties ? grid.properties : grid;
  if (!p) return { days: [], updated: null };
  const snow = accumulateByLocalDay(p.snowfallAmount, tz);
  const ski = skiDayBuckets(p.snowfallAmount, tz);
  const coverStart = seriesStartMs(p.snowfallAmount);
  const tempH = expandHourly(p.temperature, tempToF);
  const windH = expandHourly(p.windSpeed, toMph);
  const gustH = expandHourly(p.windGust, toMph);
  const popH = expandHourly(p.probabilityOfPrecipitation, v => v);
  const hiDay = dayAgg(expandHourly(p.maxTemperature, tempToF), tz, maxOf);
  const loDay = dayAgg(expandHourly(p.minTemperature, tempToF), tz, minOf);
  const tMax = dayAgg(tempH, tz, maxOf);
  const tMin = dayAgg(tempH, tz, minOf);
  const wMax = dayAgg(windH, tz, maxOf);
  const gMax = dayAgg(gustH, tz, maxOf);
  const popMax = dayAgg(popH, tz, maxOf);

  // daytime sky summary from the weather layer
  const sky = new Map();
  if (p.weather && Array.isArray(p.weather.values)) {
    for (const v of p.weather.values) {
      const [s, e] = parseValidTime(v.validTime);
      const w = (v.value || []).find(x => x && x.weather);
      for (let t = s; t < e; t += 3600000) {
        const lp = localParts(t + 60000, tz);
        if (lp.hour < 7 || lp.hour > 17) continue;
        if (!sky.has(lp.date)) sky.set(lp.date, { snow: 0, n: 0 });
        const o = sky.get(lp.date); o.n++;
        if (w && /snow|sleet|ice/.test(w.weather)) o.snow++;
      }
    }
  }

  const today = localDateKey(nowMs, tz);
  const days = [];
  for (let i = 0; i < numDays; i++) {
    const key = addDays(today, i);
    const has = snow.has(key) || tMax.has(key) || hiDay.has(key);
    if (!has && i > 0 && !snow.has(key)) {
      // still include the day with nulls so the UI shows the gap honestly
    }
    const sk = sky.get(key);
    const bucket = ski.get(key) || { freshIn: 0, daytimeIn: 0 };
    const freshIn = round1(bucket.freshIn);
    const daytimeIn = round1(bucket.daytimeIn);
    const skiTotal = round1(bucket.freshIn + bucket.daytimeIn);
    days.push({
      date: key,
      weekday: weekdayOfKey(key),
      weekend: isWeekendKey(key),
      freshIn,
      daytimeIn,
      // 24-hour ski-day total ending at 4 PM (first-chair window + daytime window)
      snowIn: ski.has(key) ? skiTotal : (i < numDays - 1 ? 0 : null),
      calendarSnowIn: snow.has(key) ? round1(snow.get(key)) : (i < numDays - 1 ? 0 : null),
      freshPartial: false,
      freshWindowPassed: false,
      highF: roundOrNull(hiDay.has(key) ? hiDay.get(key) : tMax.get(key)),
      lowF: roundOrNull(loDay.has(key) ? loDay.get(key) : tMin.get(key)),
      windMph: roundOrNull(wMax.get(key)),
      gustMph: roundOrNull(gMax.get(key)),
      popPct: roundOrNull(popMax.get(key)),
      snowyDaytime: sk ? sk.snow / Math.max(1, sk.n) >= 0.5 : null,
    });
  }

  // Today edge case: NWS often drops hours already in the past, so today's
  // first-chair window (4 PM yesterday -> 9 AM today) may be incomplete.
  if (days.length) {
    const todayKey = days[0].date;
    const windowStart = localWallToMs(addDays(todayKey, -1), 16, tz);
    const nowLocal = localParts(nowMs, tz);
    const passed = nowLocal.hour >= 9;
    const partial = coverStart != null && coverStart > windowStart + 30 * 60000;
    days[0].freshWindowPassed = passed;
    days[0].freshPartial = partial;
  }

  // current conditions: latest hour at or before now
  const cur = { tempF: null, windMph: null, gustMph: null };
  const pick = h => {
    let best = null;
    for (const [t, v] of h) if (t <= nowMs + 1800000 && (best == null || t > best[0])) best = [t, v];
    return best ? best[1] : null;
  };
  cur.tempF = roundOrNull(pick(tempH));
  cur.windMph = roundOrNull(pick(windH));
  cur.gustMph = roundOrNull(pick(gustH));
  return { days, current: cur, updated: p.updateTime || p.updated || null };
}

export const round1 = x => (x == null ? null : Math.round(x * 10) / 10);
const roundOrNull = x => (x == null || Number.isNaN(x) ? null : Math.round(x));

// ---------- SNOTEL ----------

/** AWDB hourly timestamps are local STANDARD time (dataTimeZone, e.g. -8, no DST). */
export function snotelTimeToMs(dateStr, tzOffsetHours = -8) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?/.exec(dateStr);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) - tzOffsetHours * 3600000;
}

/**
 * Compute measured snow stats from AWDB hourly data for one station.
 * newSnow24h = sum of hour-to-hour INCREASES in snow depth over the last 24 h, after a 3-hour
 *   median filter (settling/melt decreases are ignored, so this estimates snowfall better than a net change).
 * depthChange24h = net depth difference vs ~24 h earlier.
 */
export function computeSnotel(stationData, nowMs = Date.now(), tzOffsetHours = -8) {
  const res = {
    ok: false, status: 'offline', latestMs: null, latestLocal: null,
    depthIn: null, sweIn: null, tempF: null,
    newSnow24h: null, depthChange24h: null, newSnow48h: null, sweChange24h: null,
    hourly: [],
  };
  if (!stationData || !Array.isArray(stationData.data)) return res;
  const series = {};
  for (const el of stationData.data) {
    const code = el.stationElement && el.stationElement.elementCode;
    series[code] = (el.values || [])
      .map(v => ({ ms: snotelTimeToMs(v.date, tzOffsetHours), local: v.date, value: v.value }))
      .filter(v => Number.isFinite(v.ms))
      .sort((a, b) => a.ms - b.ms);
  }
  const snwd = (series.SNWD || []).filter(v => v.value != null);
  if (!snwd.length) { res.status = 'no snow-depth data'; return res; }
  const last = snwd[snwd.length - 1];
  res.latestMs = last.ms; res.latestLocal = last.local;
  res.depthIn = last.value;
  const ageH = (nowMs - last.ms) / 3600000;
  res.ageHours = Math.round(ageH * 10) / 10;
  const lastVal = (arr, atMs) => {
    let best = null;
    for (const v of arr || []) if (v.value != null && v.ms <= atMs + 1800000 && (!best || v.ms > best.ms)) best = v;
    return best;
  };
  const swe = lastVal(series.WTEQ, last.ms);
  const tob = lastVal(series.TOBS, last.ms);
  res.sweIn = swe ? swe.value : null;
  res.tempF = tob ? tob.value : null;

  // 3-hour median filter removes +/-1 inch sensor jitter (a 57 -> 58 -> 57 blip is not new snow).
  const med = snwd.map((v, i) => {
    const w = [snwd[i - 1], v, snwd[i + 1]].filter(Boolean).map(x => x.value).sort((a, b) => a - b);
    return { ms: v.ms, value: w.length === 3 ? w[1] : v.value };
  });
  const windowStats = hours => {
    const start = last.ms - hours * 3600000;
    const inWin = med.filter(v => v.ms >= start - 1800000);
    if (inWin.length < 2) return null;
    // include the reading just before the window start as the baseline if present
    const before = med.filter(v => v.ms < start - 1800000).pop();
    const seq = before ? [before, ...inWin] : inWin;
    let rises = 0;
    for (let i = 1; i < seq.length; i++) {
      const d = seq[i].value - seq[i - 1].value;
      if (d > 0) rises += d;
    }
    const rawWin = snwd.filter(v => v.ms >= start - 1800000);
    const rawBefore = snwd.filter(v => v.ms < start - 1800000).pop();
    const base = rawBefore || rawWin[0];
    return { rises, net: last.value - base.value, baseMs: base.ms, coverageH: (last.ms - base.ms) / 3600000 };
  };
  const w24 = windowStats(24);
  const w48 = windowStats(48);
  if (w24 && w24.coverageH >= 18) {
    res.newSnow24h = round1(w24.rises);
    res.depthChange24h = round1(w24.net);
  }
  if (w48 && w48.coverageH >= 36) res.newSnow48h = round1(w48.rises);
  const sweArr = (series.WTEQ || []).filter(v => v.value != null);
  const sweBefore = lastVal(sweArr, last.ms - 24 * 3600000);
  if (swe && sweBefore && swe.ms !== sweBefore.ms) res.sweChange24h = Math.round((swe.value - sweBefore.value) * 10) / 10;

  res.hourly = snwd.filter(v => v.ms >= last.ms - 48 * 3600000).map(v => ({ ms: v.ms, value: v.value }));
  if (ageH > 12) { res.status = 'stale'; res.ok = false; }
  else { res.status = 'ok'; res.ok = true; }
  return res;
}

// ---------- Open-Meteo (NOAA GFS / HRRR) ----------

/** Parse one Open-Meteo location result into per-day model snowfall (inches) + past 24h. */
export function parseOpenMeteo(loc, nowMs = Date.now()) {
  const out = { gfs: new Map(), hrrr: new Map(), past24Gfs: null, elevationM: null, timezone: null };
  if (!loc) return out;
  out.elevationM = loc.elevation ?? null;
  out.timezone = loc.timezone ?? null;
  const d = loc.daily || {};
  const times = d.time || [];
  const gfsKey = Object.keys(d).find(k => k.startsWith('snowfall_sum') && k.includes('gfs')) || (d.snowfall_sum ? 'snowfall_sum' : null);
  const hrrrKey = Object.keys(d).find(k => k.startsWith('snowfall_sum') && k.includes('hrrr'));
  times.forEach((t, i) => {
    if (gfsKey && d[gfsKey][i] != null) out.gfs.set(t, round1(d[gfsKey][i]));
    if (hrrrKey && d[hrrrKey][i] != null) out.hrrr.set(t, round1(d[hrrrKey][i]));
  });
  const h = loc.hourly || {};
  const ht = h.time || [];
  const hg = Object.keys(h).find(k => k.startsWith('snowfall') && k.includes('gfs')) || (h.snowfall ? 'snowfall' : null);
  if (hg && loc.utc_offset_seconds != null) {
    let sum = 0, n = 0;
    ht.forEach((t, i) => {
      // hourly time is local; convert using utc offset
      const ms = Date.parse(t + 'Z') - loc.utc_offset_seconds * 1000;
      if (ms <= nowMs && ms > nowMs - 24 * 3600000 && h[hg][i] != null) { sum += h[hg][i]; n++; }
    });
    if (n) out.past24Gfs = round1(sum);
  }
  return out;
}

// ---------- scoring ----------

/**
 * Day ski score (0-100): rewards snow falling that day and fresh snow from the day before,
 * penalizes strong wind/gusts and very cold temps. Transparent and deterministic.
 */
export function dayScore(day, prevDay) {
  // First-chair fresh snow is the main driver. prevDay is unused now because
  // overnight snow is already inside freshIn, and counting it again would double-count.
  void prevDay;
  const fresh = day.freshIn != null ? day.freshIn : (day.snowIn || 0);
  const daytime = day.daytimeIn || 0;
  let s = Math.min(fresh, 18) / 18 * 70;          // up to 70 pts for first-chair snow
  s += Math.min(daytime, 12) / 12 * 15;           // up to 15 pts for daytime refreshes
  const gust = day.gustMph ?? day.windMph ?? 0;
  if (gust > 25) s -= Math.min(20, (gust - 25) * 0.8); // wind penalty
  if (day.highF != null && day.highF < 0) s -= 5;
  if (day.highF != null && day.highF > 38) s -= 5;     // warm/wet snow
  if (fresh < 1 && daytime < 1) s += 5 * (gust <= 20 ? 1 : 0.3); // pleasant non-storm day baseline
  return Math.round(Math.max(0, Math.min(100, s)) * 10) / 10;
}

/** Pick the best ski day in the forecast window. Returns index or -1. */
export function pickBestDay(days) {
  if (!days || !days.length) return -1;
  let best = -1, bestScore = -Infinity;
  days.forEach((d, i) => {
    if (d.snowIn == null && d.highF == null) return;
    const sc = dayScore(d, days[i - 1]);
    d.score = sc;
    // tie-break: more snow that day, then earlier day
    if (sc > bestScore + 0.05) { best = i; bestScore = sc; }
  });
  return best;
}

/**
 * Resort score: 7-day NOAA snow (primary), best-day snow, measured 24h sensor snow,
 * minus a small wind penalty on the best day. Drive time is NOT in the score; it is a filter.
 */
export function resortScore(r) {
  const days = r.days || [];
  const total7 = days.reduce((a, d) => a + (d.snowIn || 0), 0);
  const bi = r.bestDayIndex ?? pickBestDay(days);
  const bestSnow = bi >= 0
    ? ((days[bi].freshIn != null ? days[bi].freshIn : (days[bi].snowIn || 0)) + 0.25 * (days[bi].daytimeIn || 0))
    : 0;
  const measured = r.snotel && r.snotel.ok && r.snotel.newSnow24h != null ? r.snotel.newSnow24h : 0;
  const gust = bi >= 0 ? (days[bi].gustMph ?? 0) : 0;
  const windPen = gust > 30 ? Math.min(8, (gust - 30) * 0.4) : 0;
  const score = total7 * 1.0 + bestSnow * 1.5 + measured * 0.8 - windPen;
  return { score: Math.round(score * 10) / 10, total7: round1(total7), measured24: measured, windPen: round1(windPen) };
}

export function rankResorts(list, mode = 'best', driveableOnly = false, maxHours = 4.5) {
  const arr = list.filter(r => !driveableOnly || r.resort.driveHours <= maxHours);
  const val = r => {
    if (mode === 'snow24') return r.snotel && r.snotel.ok && r.snotel.newSnow24h != null ? r.snotel.newSnow24h : -1;
    if (mode === 'storm7') return (r.days || []).reduce((a, d) => a + (d.snowIn || 0), 0);
    if (mode === 'closest') return -r.resort.driveHours;
    return r.score ?? resortScore(r).score;
  };
  return [...arr].sort((a, b) => val(b) - val(a) || a.resort.driveHours - b.resort.driveHours);
}

/** Plain-English reason for the best pick. */
export function explainPick(r) {
  if (!r) return '';
  const days = r.days || [];
  const bi = r.bestDayIndex;
  const total7 = round1(days.reduce((a, d) => a + (d.snowIn || 0), 0));
  const parts = [];
  if (bi >= 0) {
    const d = days[bi];
    const label = d.weekday + ' ' + d.date.slice(5).replace('-', '/');
    const fresh = d.freshIn != null ? d.freshIn : (d.snowIn || 0);
    const daytime = d.daytimeIn || 0;
    if (fresh >= 1 || daytime >= 1) {
      let line = `${label} looks like the best day, with about ${fmtIn(fresh)} fresh for first chair (4 PM–9 AM)`;
      if (daytime >= 1) line += `, plus ${fmtIn(daytime)} during the day`;
      parts.push(line);
    } else {
      parts.push(`No big storm in the next 7 days; ${label} has the calmest forecast`);
    }
    if (bi === 0 && d.freshPartial) {
      parts.push(d.freshWindowPassed
        ? "Today's first-chair window (4 PM–9 AM) has partly passed, and NOAA may have dropped earlier hours"
        : "Today's first-chair window is only partly covered by the NOAA forecast");
    } else if (bi === 0 && d.freshWindowPassed) {
      parts.push("Today's first-chair window (4 PM–9 AM) has already passed");
    }
  }
  parts.push(`${fmtIn(total7)} forecast over 7 days`);
  if (r.snotel && r.snotel.ok && r.snotel.newSnow24h != null) parts.push(`${fmtIn(r.snotel.newSnow24h)} measured by SNOTEL in the last 24h`);
  return parts.join(' · ');
}

export function fmtIn(x) {
  if (x == null || Number.isNaN(x)) return '—';
  if (x === 0) return '0"';
  if (x < 0.1) return '<0.1"';
  return (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, '') + '"';
}

/** Approximate hours away, rounded to the nearest half hour: "~3 hrs away", "~3.5 hrs away". */
export function fmtAway(h) {
  if (h == null || Number.isNaN(h)) return '—';
  const r = Math.round(h * 2) / 2;
  const n = Number.isInteger(r) ? String(r) : r.toFixed(1);
  return `~${n} ${r === 1 ? 'hr' : 'hrs'} away`;
}
