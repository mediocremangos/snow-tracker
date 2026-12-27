// Snow Tracker — UI (vanilla JS, no build step).
import { DRIVEABLE_MAX_HOURS } from './resorts.js';
import { rankResorts, explainPick, fmtIn, weekdayOfKey, fmtAway } from './logic.js';
import { fetchLiveRaw, buildModels, loadCache, saveCache, loadDemo, nwsForecastPageUrl, snotelPageUrl, CACHE_TTL_MS } from './data.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const DEMO = params.get('demo') === '1';

const state = {
  models: [], raw: null, range: localStorage.getItem('st-range') || 'drive',
  sort: 'best', detailOrder: [], detailIndex: 0, demoNow: null,
};

// ---------- SVG graphics ----------
export function gogglesSvg(size = 46) {
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">
    <defs>
      <linearGradient id="lens${size}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7fe3ff"/><stop offset="0.5" stop-color="#2b8fe6"/><stop offset="1" stop-color="#1b4fa8"/></linearGradient>
      <linearGradient id="frame${size}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9ecfb"/></linearGradient>
    </defs>
    <path d="M6 24 C6 18 12 15 20 15 L44 15 C52 15 58 18 58 24 L58 30 L64 30 L64 38 L58 38 C57 46 50 50 42 49 L37 48 C34 47 33 44 32 42 C31 44 30 47 27 48 L22 49 C14 50 7 46 6 38 L0 38 L0 30 L6 30 Z" fill="#ff7a3d"/>
    <path d="M9 25 C9 20 14 18 20 18 L44 18 C50 18 55 20 55 25 L55 36 C55 43 49 47 42 46 L37 45 C34 44 34 40 32 40 C30 40 30 44 27 45 L22 46 C15 47 9 43 9 36 Z" fill="url(#frame${size})"/>
    <path d="M12 26 C12 22 16 21 21 21 L43 21 C48 21 52 22 52 26 L52 35 C52 41 47 44 42 43 L37 42.5 C34.5 42 34.5 38 32 38 C29.5 38 29.5 42 27 42.5 L22 43 C17 44 12 41 12 35 Z" fill="url(#lens${size})"/>
    <path d="M17 24 L27 24 L19 38 L15 36 Z" fill="#ffffff" opacity="0.55"/>
    <path d="M31 23 L35 23 L28 36 L25 35 Z" fill="#ffffff" opacity="0.35"/>
  </svg>`;
}

function skierSvg(size = 54, color = '#ffffff') {
  // carving skier silhouette
  return `<svg class="skier" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">
    <g fill="${color}" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="40" cy="11" r="5.2" stroke="none"/>
      <path d="M36 18 L28 27 L33 33 L30 41" fill="none" stroke-width="5"/>
      <path d="M36 19 L44 25 L50 22" fill="none" stroke-width="3.6"/>
      <path d="M33 33 L41 36 L40 44" fill="none" stroke-width="4.6"/>
      <path d="M50 20 L55 40" fill="none" stroke-width="1.6"/>
      <path d="M47 25 L52 42" fill="none" stroke-width="1.6"/>
    </g>
    <path d="M8 52 Q30 50 56 40" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M12 57 Q34 54 58 45" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" opacity="0.8"/>
  </svg>`;
}

function ridgeSvg() {
  return `<svg class="hero-ridge" viewBox="0 0 390 90" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 70 L50 30 L90 60 L140 15 L200 62 L250 28 L310 66 L350 40 L390 62 L390 90 L0 90Z" fill="#ffffff"/>
  </svg>`;
}

/** Snow-stake graphic: stake with inch ticks and fill showing 24h new snow + base depth label. */
function stakeSvg(newSnow, depth) {
  const maxScale = Math.max(12, Math.ceil((newSnow || 0) / 6) * 6);
  const top = 22, bottom = 128, h = bottom - top;
  const snowH = Math.min(h, ((newSnow || 0) / maxScale) * h);
  let ticks = '';
  for (let i = 0; i <= maxScale; i += 2) {
    const y = bottom - (i / maxScale) * h;
    const major = i % 6 === 0;
    ticks += '<line x1="62" y1="' + y + '" x2="' + (major ? 74 : 68) + '" y2="' + y + '" stroke="#ffffff" stroke-width="' + (major ? 2 : 1.2) + '"/>';
    if (major) ticks += '<text x="78" y="' + (y + 3.5) + '" font-size="9.5" font-weight="700" fill="#3b5670">' + i + '"</text>';
  }
  const pileTop = bottom - snowH;
  return '<svg class="stake" viewBox="0 0 118 150" role="img" aria-label="Snow stake showing ' + fmtIn(newSnow) + ' of new snow in the last 24 hours">'
    + '<defs><linearGradient id="pile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cfeafc"/></linearGradient>'
    + '<linearGradient id="stakeg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff9a5c"/><stop offset="1" stop-color="#f0642a"/></linearGradient></defs>'
    + '<rect x="2" y="2" width="114" height="146" rx="16" fill="#e8f5fe"/>'
    + '<text x="59" y="15" text-anchor="middle" font-size="10" font-weight="800" fill="#0d5fb3">24h new snow</text>'
    + '<rect x="50" y="' + (top - 4) + '" width="12" height="' + (bottom - top + 10) + '" rx="3" fill="url(#stakeg)"/>'
    + ticks
    + '<path d="M8 ' + (bottom + 8) + ' Q 20 ' + (pileTop + 2) + ' 40 ' + pileTop + ' L 74 ' + pileTop + ' Q 96 ' + (pileTop + 2) + ' 110 ' + (bottom + 8) + ' L 110 ' + (bottom + 12) + ' L 8 ' + (bottom + 12) + ' Z" fill="url(#pile)" stroke="#9fd0f2" stroke-width="1.2"/>'
    + '<text x="59" y="146" text-anchor="middle" font-size="10.5" font-weight="800" fill="#0b6fb8">' + fmtIn(newSnow) + '</text>'
    + '<title>Snowpack depth ' + (depth ?? 'n/a') + ' in</title></svg>';
}

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const deg = v => (v == null ? '—' : Math.round(v) + '°');
function dayLabel(d, i) { return i === 0 ? 'Today' : d.weekday; }
function shortDate(key) { const [, m, d] = key.split('-'); return `${+m}/${+d}`; }
function fmtTime(ms) { return new Date(ms).toLocaleString('en-US', { timeZone: 'America/Boise', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' MT'; }

// ---------- overview ----------
function visibleRanked() {
  return rankResorts(state.models, state.sort, state.range === 'drive', DRIVEABLE_MAX_HOURS);
}

function renderHero() {
  const hero = $('#hero');
  const best = rankResorts(state.models, 'best', state.range === 'drive', DRIVEABLE_MAX_HOURS)[0];
  if (!best) { hero.innerHTML = '<div class="loading">Loading NOAA + SNOTEL data…</div>'; return; }
  const bi = best.bestDayIndex;
  const bd = bi >= 0 ? best.days[bi] : null;
  const storm = best.total7 >= 6;
  hero.classList.toggle('storm', storm);
  hero.dataset.id = best.resort.id;
  const fresh = bd ? (bd.freshIn != null ? bd.freshIn : (bd.snowIn || 0)) : null;
  const daytime = bd ? (bd.daytimeIn || 0) : 0;
  const snowLine = fmtIn(fresh);
  const snowCap = 'First chair (4 PM–9 AM)';
  const dayNote = daytime >= 0.5 ? `<span class="bd-daytime">+${fmtIn(daytime)} daytime</span>` : '';
  let todayNote = '';
  if (bd && bi === 0 && bd.freshPartial) {
    const measured = best.snotel && best.snotel.ok && best.snotel.newSnow24h != null ? best.snotel.newSnow24h : null;
    todayNote = bd.freshWindowPassed
      ? `Today's first-chair window has partly passed.${measured != null ? ` SNOTEL measured ${fmtIn(measured)} in the last 24h.` : ''}`
      : "Today's first-chair window is only partly in the NOAA forecast.";
  } else if (bd && bi === 0 && bd.freshWindowPassed) {
    todayNote = "Today's first-chair window (4 PM–9 AM) has already passed.";
  }
  hero.innerHTML = `
    ${ridgeSvg()}
    <span class="eyebrow">★ Best Pick · ${fmtAway(best.resort.driveHours)}</span>
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
      <div><h2>${esc(best.resort.name)}</h2><p class="where">${esc(best.resort.area)}, ${esc(best.resort.state)} · ${fmtAway(best.resort.driveHours)}</p></div>
      ${skierSvg(62)}
    </div>
    <div class="bestday">
      <div><div class="bd-label">Best day</div><div class="bd-day">${bd ? esc(bi === 0 ? 'Today' : bd.weekday) + ' ' + shortDate(bd.date) : '—'}</div></div>
      <div class="bd-snow"><b>${snowLine}</b><span>${snowCap}</span>${dayNote}</div>
    </div>
    ${todayNote ? `<p class="why today-note">${esc(todayNote)}</p>` : ''}
    <p class="why">${esc(explainPick(best))}</p>`;
}

function renderList() {
  const list = $('#resortList');
  const ranked = visibleRanked();
  const bestId = (rankResorts(state.models, 'best', state.range === 'drive', DRIVEABLE_MAX_HOURS)[0] || {}).resort?.id;
  list.innerHTML = ranked.map((m, idx) => {
    const r = m.resort;
    const s = m.snotel || {};
    const new24 = s.ok && s.newSnow24h != null ? fmtIn(s.newSnow24h) : (m.modelPast24 != null ? fmtIn(m.modelPast24) + '*' : '—');
    const bi = m.bestDayIndex;
    const bd = bi >= 0 ? m.days[bi] : null;
    return `<article class="card rcard" data-id="${r.id}" tabindex="0" role="button" aria-label="${esc(r.name)} details">
      <div>
        <div class="r-name">${esc(r.name)} ${r.id === bestId ? '<span class="pill best">★ BEST PICK</span>' : `<span class="pill rank">#${idx + 1}</span>`}</div>
        <div class="r-meta">${esc(r.state)} · ${r.elevationFt.toLocaleString()} ft · ${fmtAway(r.driveHours)}</div>
      </div>
      <div class="r-temp"><b>${deg(m.current.tempF)}</b><span>${m.current.windMph != null ? 'wind ' + m.current.windMph + ' mph' : ''}</span></div>
      <div class="stats">
        <div class="stat sensor"><div class="k">24h real snow</div><div class="v">${new24}</div></div>
        <div class="stat"><div class="k">Next 3 days</div><div class="v">${m.noaaOk ? fmtIn(m.next3) : '—'}</div></div>
        <div class="stat"><div class="k">7-day NOAA</div><div class="v">${m.noaaOk ? fmtIn(m.total7) : '—'}</div></div>
      </div>
      <div class="r-meta" style="grid-column:1/-1">${bd ? `Best day: <b>${esc(bi === 0 ? 'Today' : bd.weekday)} ${shortDate(bd.date)}</b>` : ''}${s.ok ? ` · SNOTEL base ${s.depthIn}"` : ' · SNOTEL ' + esc(s.status || 'unavailable')}</div>
    </article>`;
  }).join('');
}

function renderStatus() {
  const el = $('#statusLine');
  if (!state.raw) { el.textContent = ''; return; }
  const errs = state.raw.errors || [];
  el.textContent = (DEMO ? 'Demo snapshot from ' : 'Updated ') + fmtTime(state.raw.fetchedAt) + (errs.length ? ' · Some sources failed: ' + errs.join('; ') : '');
}

function renderOverview() {
  document.querySelectorAll('.seg-btn').forEach(b => {
    const on = b.dataset.range === state.range;
    b.classList.toggle('active', on); b.setAttribute('aria-selected', on);
  });
  $('#sortSel').value = state.sort;
  renderHero(); renderList(); renderStatus();
}

// ---------- detail ----------
function detailPageHtml(m) {
  const r = m.resort, s = m.snotel || {};
  const bi = m.bestDayIndex;
  const maxSnow = Math.max(1, ...m.days.map(d => d.freshIn || 0));
  const sensorOk = s.ok;
  const new24 = sensorOk ? s.newSnow24h : null;
  const days = m.days.map((d, i) => {
    const fresh = d.freshIn != null ? d.freshIn : d.snowIn;
    const daytime = d.daytimeIn;
    const pct = Math.round(((fresh || 0) / maxSnow) * 100);
    const partial = i === 0 && d.freshPartial ? '<small class="partial">partial</small>' : '';
    const dayZero = daytime == null || daytime === 0;
    return `<div class="day ${i === bi ? 'best' : ''}" data-date="${d.date}">
      <div class="d-label"><span class="d-name">${esc(dayLabel(d, i))}</span><span class="d-date">${shortDate(d.date)}</span>${i === bi ? `<span class="best-badge">${skierSvg(12, '#5a3a00')} BEST DAY</span>` : ''}</div>
      <div class="snow overnight">${fresh == null ? '—' : fmtIn(fresh)}${partial}</div>
      <div class="snow daytime${dayZero ? ' zero' : ''}">${daytime == null ? '—' : fmtIn(daytime)}</div>
      <div class="temps">${deg(d.highF)} <span>${deg(d.lowF)}</span></div>
      <div class="day-sub"><div class="bar-wrap"><div class="bar" aria-hidden="true"><i style="width:${pct}%"></i></div></div><div class="wind">Wind ${d.windMph ?? '—'} mph${d.gustMph != null ? ', gusts ' + d.gustMph + ' mph' : ''}${d.popPct != null ? ' · ' + d.popPct + '% precip' : ''}</div></div>
    </div>`;
  }).join('');

  const sensorBlock = sensorOk ? `
    <div class="sensor-grid">
      ${stakeSvg(new24, s.depthIn)}
      <div class="sensor-nums">
        <div class="snum big"><div class="k">New snow · last 24h</div><div class="v">${fmtIn(new24)}</div></div>
        <div class="snum"><div class="k">Snow depth</div><div class="v">${s.depthIn != null ? s.depthIn + '"' : '—'}</div></div>
        <div class="snum"><div class="k">SWE</div><div class="v">${s.sweIn != null ? s.sweIn + '"' : '—'}</div></div>
        <div class="snum"><div class="k">Depth change</div><div class="v">${s.depthChange24h != null ? (s.depthChange24h > 0 ? '+' : '') + s.depthChange24h + '"' : '—'}</div></div>
        <div class="snum"><div class="k">Sensor temp</div><div class="v">${deg(s.tempF)}</div></div>
      </div>
    </div>` : `
    <p class="warn">SNOTEL sensor ${esc(s.status || 'unavailable')} right now.${m.modelPast24 != null ? ` NOAA GFS model estimate for the past 24h: <b>${fmtIn(m.modelPast24)}</b> (model, not measured).` : ''}</p>`;

  const dist = r.snotel.distanceKm;
  const distNote = dist <= 3 ? 'on the mountain' : `${dist.toFixed(1)} km away`;
  return `<div class="page" data-id="${r.id}">
    <div class="page-inner">
      <div class="dhero">
        <h2>${esc(r.name)}</h2>
        <p class="sub">${esc(r.area)}, ${esc(r.state)} · ${r.elevationFt.toLocaleString()} ft upper mountain</p>
        <div class="temp">${deg(m.current.tempF)}</div>
        <div class="cond">${m.noaaOk ? 'NOAA mountain forecast' : 'NOAA forecast unavailable'}</div>
        <div class="chips">
          <span class="chip">Wind ${m.current.windMph != null ? m.current.windMph + ' mph' : '—'}${m.current.gustMph != null ? ' · gusts ' + m.current.gustMph : ''}</span>
          <span class="chip">${fmtAway(r.driveHours)} from Idaho Falls</span>
          <span class="chip">7-day snow ${m.noaaOk ? fmtIn(m.total7) : '—'}</span>
        </div>
      </div>

      <section class="card panel sensor-panel">
        <h3>Last 24 Hours ${skierSvg(16, '#1f7fd6')}<span class="tag">USDA SNOTEL sensor</span></h3>
        ${sensorBlock}
        <p class="station">Station: <b>${esc(r.snotel.name)} SNOTEL</b> (${esc(r.snotel.triplet)}) · ${r.snotel.elevationFt.toLocaleString()} ft · ${distNote}.
          "New snow" adds up hourly rises in measured snow depth (settling not subtracted). Measured by government sensor, not resort-reported.${s.latestMs ? ' Latest reading ' + fmtTime(s.latestMs) + '.' : ''}</p>
      </section>

      <section class="card panel forecast-panel">
        <h3>7-Day Storm Forecast <span class="tag">NOAA NWS</span></h3>
        <div class="day-head" aria-hidden="true">
          <span>Day</span>
          <span class="h-num">Overnight<small>4 PM–9 AM</small></span>
          <span class="h-num">Daytime<small>9 AM–4 PM</small></span>
          <span class="h-num">High / Low</span>
        </div>
        <div class="days">${days || '<p>Forecast unavailable.</p>'}</div>
        <p class="legend">Overnight = 4 PM prev day – 9 AM (first chair)<br>Daytime = 9 AM – 4 PM</p>
      </section>

      <section class="links">
        <a href="${nwsForecastPageUrl(r)}" target="_blank" rel="noopener">NOAA point forecast ↗</a>
        <a href="${snotelPageUrl(r.snotel.triplet)}" target="_blank" rel="noopener">SNOTEL station report ↗</a>
      </section>
      <p class="station" style="text-align:center">Forecast point: ${esc(r.pointNote)} (${r.lat.toFixed(4)}, ${r.lon.toFixed(4)}).</p>
    </div>
  </div>`;
}

function openDetail(id) {
  state.detailOrder = visibleRanked().map(m => m.resort.id);
  if (!state.detailOrder.includes(id)) state.detailOrder = state.models.map(m => m.resort.id);
  const pager = $('#pager');
  pager.innerHTML = state.detailOrder.map(rid => detailPageHtml(state.models.find(m => m.resort.id === rid))).join('');
  $('#dots').innerHTML = state.detailOrder.map((rid, i) => `<button data-i="${i}" aria-label="Go to resort ${i + 1}"></button>`).join('');
  $('#detail').hidden = false;
  document.body.style.overflow = 'hidden';
  const idx = Math.max(0, state.detailOrder.indexOf(id));
  requestAnimationFrame(() => { pager.scrollLeft = idx * pager.clientWidth; updateDetailIndex(); });
  history.pushState({ detail: id }, '');
}

function closeDetail(fromPop) {
  $('#detail').hidden = true;
  document.body.style.overflow = '';
  if (!fromPop && history.state && history.state.detail) history.back();
}

function updateDetailIndex() {
  const pager = $('#pager');
  const i = Math.round(pager.scrollLeft / Math.max(1, pager.clientWidth));
  state.detailIndex = i;
  const rid = state.detailOrder[i];
  const m = state.models.find(x => x.resort.id === rid);
  $('#detailTitle').textContent = m ? `${i + 1} of ${state.detailOrder.length}` : '';
  document.querySelectorAll('#dots button').forEach((b, j) => b.classList.toggle('active', j === i));
  $('#prevBtn').style.visibility = i <= 0 ? 'hidden' : 'visible';
  $('#nextBtn').style.visibility = i >= state.detailOrder.length - 1 ? 'hidden' : 'visible';
}

function goTo(i) {
  const pager = $('#pager');
  i = Math.max(0, Math.min(state.detailOrder.length - 1, i));
  pager.scrollTo({ left: i * pager.clientWidth, behavior: 'smooth' });
}

// ---------- data ----------
async function load(force = false) {
  if (DEMO) {
    state.raw = await loadDemo();
    state.demoNow = state.raw.fetchedAt;
    state.models = buildModels(state.raw, state.raw.fetchedAt);
    renderOverview();
    return;
  }
  const cached = loadCache();
  if (cached && !force) {
    state.raw = cached;
    state.models = buildModels(cached, Date.now());
    renderOverview();
    if (Date.now() - cached.fetchedAt < CACHE_TTL_MS) return;
  }
  try {
    const raw = await fetchLiveRaw();
    // keep cached pieces for sources that failed this time
    if (cached) {
      raw.noaa = { ...(cached.noaa || {}), ...raw.noaa };
      raw.snotel = raw.snotel || cached.snotel;
      raw.openMeteo = raw.openMeteo || cached.openMeteo;
    }
    state.raw = raw;
    saveCache(raw);
    state.models = buildModels(raw, Date.now());
  } catch (e) {
    if (!state.raw) $('#hero').innerHTML = `<div class="loading">Couldn't load data: ${esc(e.message)}</div>`;
  }
  renderOverview();
  if (!$('#detail').hidden) {
    const rid = state.detailOrder[state.detailIndex];
    const keep = state.detailOrder;
    $('#pager').innerHTML = keep.map(id => detailPageHtml(state.models.find(m => m.resort.id === id))).join('');
    $('#pager').scrollLeft = state.detailIndex * $('#pager').clientWidth;
    void rid;
  }
}

function makeFlakes() {
  const box = $('#flakes');
  let html = '';
  for (let i = 0; i < 22; i++) {
    const left = Math.random() * 100, dur = 9 + Math.random() * 10, delay = -Math.random() * 15, size = 8 + Math.random() * 10;
    html += `<span style="left:${left}%;animation-duration:${dur}s;animation-delay:${delay}s;font-size:${size}px">❄</span>`;
  }
  box.innerHTML = html;
}

function bind() {
  $('#brandIcon').innerHTML = '<img src="icons/icon-192.png" width="46" height="46" alt="">';
  document.querySelectorAll('.seg-btn').forEach(b => b.addEventListener('click', () => {
    state.range = b.dataset.range; localStorage.setItem('st-range', state.range); renderOverview();
  }));
  $('#sortSel').addEventListener('change', e => { state.sort = e.target.value; renderList(); });
  $('#resortList').addEventListener('click', e => { const c = e.target.closest('.rcard'); if (c) openDetail(c.dataset.id); });
  $('#resortList').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const c = e.target.closest('.rcard'); if (c) { e.preventDefault(); openDetail(c.dataset.id); } } });
  $('#hero').addEventListener('click', () => { if ($('#hero').dataset.id) openDetail($('#hero').dataset.id); });
  $('#backBtn').addEventListener('click', () => closeDetail(false));
  $('#prevBtn').addEventListener('click', () => goTo(state.detailIndex - 1));
  $('#nextBtn').addEventListener('click', () => goTo(state.detailIndex + 1));
  $('#dots').addEventListener('click', e => { const b = e.target.closest('button'); if (b) goTo(+b.dataset.i); });
  let raf = 0;
  $('#pager').addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(updateDetailIndex); }, { passive: true });
  $('#refreshBtn').addEventListener('click', () => load(true));
  window.addEventListener('popstate', () => { if (!$('#detail').hidden) closeDetail(true); });
  window.addEventListener('keydown', e => {
    if ($('#detail').hidden) return;
    if (e.key === 'ArrowRight') goTo(state.detailIndex + 1);
    if (e.key === 'ArrowLeft') goTo(state.detailIndex - 1);
    if (e.key === 'Escape') closeDetail(false);
  });
}

makeFlakes();
bind();
load();

if ('serviceWorker' in navigator && !DEMO && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
