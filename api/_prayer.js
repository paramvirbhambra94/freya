// Prayer times: Mawaqit mosque page (confData) with daily cache in Supabase; calculated (MWL) fallback.
const { db, getProfile } = require('./_db');
const NAMES = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const toMin = hm => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + m; };
const toHM = min => { min = ((Math.round(min) % 1440) + 1440) % 1440; return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0'); };

async function fetchConf(slug) {
  const r = await fetch(`https://mawaqit.net/en/${encodeURIComponent(slug)}`, { headers: { 'user-agent': UA, 'accept-language': 'en-GB' } });
  if (!r.ok) throw new Error('mawaqit_' + r.status);
  const html = await r.text();
  const m = html.match(/confData\s*=\s*(\{[\s\S]*?\});\s*\n/);
  if (!m) throw new Error('mawaqit_parse');
  const c = JSON.parse(m[1]);
  return { name: c.name, timezone: c.timezone, latitude: c.latitude, longitude: c.longitude, jumua: c.jumua, jumua2: c.jumua2, jumua3: c.jumua3, jumuaAsDuhr: c.jumuaAsDuhr, calendar: c.calendar, iqamaCalendar: c.iqamaCalendar, times: c.times, shuruq: c.shuruq };
}
async function getConf(slug) {
  const rows = await db(`prayer_cache?select=conf,fetched_at&slug=eq.${encodeURIComponent(slug)}`);
  const fresh = rows.length && (Date.now() - new Date(rows[0].fetched_at).getTime() < 20 * 3600e3);
  if (fresh) return rows[0].conf;
  try {
    const conf = await fetchConf(slug);
    await db('prayer_cache?on_conflict=slug', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { slug, conf, fetched_at: new Date().toISOString() } });
    return conf;
  } catch (e) { if (rows.length) return rows[0].conf; throw e; }
}

// ---- calculated times: worldwide, per-user method, Asr school, high-latitude rule and the location's own time zone ----
// Each method: Fajr angle, Isha angle (or minutes after Maghrib). Same parameters as the AlAdhan / praytimes.org methods.
const METHODS = {
  MWL: { name: 'Muslim World League', fajr: 18, isha: 17 }, ISNA: { name: 'Islamic Society of North America', fajr: 15, isha: 15 },
  EGYPT: { name: 'Egyptian General Authority of Survey', fajr: 19.5, isha: 17.5 }, KARACHI: { name: 'University of Islamic Sciences, Karachi', fajr: 18, isha: 18 },
  MAKKAH: { name: 'Umm al-Qura, Makkah', fajr: 18.5, ishaMin: 90 }, DUBAI: { name: 'Dubai', fajr: 18.2, isha: 18.2 }, SINGAPORE: { name: 'Singapore (MUIS)', fajr: 20, isha: 18 },
  TURKEY: { name: 'Diyanet, Turkey', fajr: 18, isha: 17, adj: { sunrise: -7, dhuhr: 5, asr: 4, maghrib: 7 } }, MOONSIGHTING: { name: 'Moonsighting Committee (angles 18/18)', fajr: 18, isha: 18 }
};
const HIGHLAT = { angle: 'Angle-based', middle: 'Middle of the night', seventh: 'One-seventh of the night' };
// Regional default when the user has not chosen (deterministic, by time-zone region)
function defaultMethod(tz = '') {
  if (/^America\/(?!Argentina|Sao_Paulo|Bogota|Lima|Santiago|Caracas)/.test(tz) || /^(US|Canada)\//.test(tz)) return 'ISNA';
  if (/Karachi|Kolkata|Calcutta|Dhaka|Kabul/.test(tz)) return 'KARACHI';
  if (/Riyadh|Aden|Qatar|Bahrain|Kuwait/.test(tz)) return 'MAKKAH';
  if (/Dubai|Muscat/.test(tz)) return 'DUBAI';
  if (/Cairo|Africa\/(Khartoum|Tripoli)|Damascus|Beirut|Amman|Baghdad/.test(tz)) return 'EGYPT';
  if (/Singapore|Kuala_Lumpur|Jakarta|Brunei/.test(tz)) return 'SINGAPORE';
  if (/Istanbul/.test(tz)) return 'TURKEY';
  return 'MWL';
}
const dtr = d => d * Math.PI / 180, rtd = r => r * 180 / Math.PI;
const fix = (a, b) => { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; };
function sunPos(jd) {
  const D = jd - 2451545.0, g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * Math.sin(dtr(g)) + 0.020 * Math.sin(dtr(2 * g)), 360), e = 23.439 - 0.00000036 * D;
  const RA = fix(rtd(Math.atan2(Math.cos(dtr(e)) * Math.sin(dtr(L)), Math.cos(dtr(L)))) / 15, 24);
  return { decl: rtd(Math.asin(Math.sin(dtr(e)) * Math.sin(dtr(L)))), eqt: q / 15 - RA };
}
function tzOffsetHours(y, m, d, tz) {
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  const s = dt.toLocaleString('en-US', { timeZone: tz, hourCycle: 'h23' });
  return Math.round((new Date(s + ' UTC') - dt) / 36e5 * 4) / 4;
}
function calcTimes(y, m, d, lat, lng, tz = 'Europe/London', opt = {}) {
  const M = METHODS[opt.method] || METHODS.MWL, shadow = opt.asr === 'standard' ? 1 : 2, hl = HIGHLAT[opt.highlat] ? opt.highlat : 'angle';
  const jd = 367 * y - Math.floor(7 * (y + Math.floor((m + 9) / 12)) / 4) + Math.floor(275 * m / 9) + d + 1721013.5 - lng / 360;
  const off = tzOffsetHours(y, m, d, tz);
  const mid = t => { const { eqt } = sunPos(jd + t); return fix(12 - eqt, 24); };
  const angleT = (angle, t, ccw) => {
    const { decl } = sunPos(jd + t);
    const v = (-Math.sin(dtr(angle)) - Math.sin(dtr(decl)) * Math.sin(dtr(lat))) / (Math.cos(dtr(decl)) * Math.cos(dtr(lat)));
    const a = rtd(Math.acos(Math.max(-1, Math.min(1, v)))) / 15;
    return mid(t) + (ccw ? -a : a);
  };
  const asrT = t => { const { decl } = sunPos(jd + t); const ang = -rtd(Math.atan(1 / (shadow + Math.tan(dtr(Math.abs(lat - decl)))))); return angleT(ang, t); };
  let fajr = angleT(M.fajr, 5 / 24, true), sunrise = angleT(0.833, 6 / 24, true), dhuhr = mid(12 / 24), asr = asrT(13 / 24), sunset = angleT(0.833, 18 / 24), isha = M.ishaMin ? null : angleT(M.isha, 18 / 24);
  const night = 24 - (sunset - sunrise), part = a => hl === 'middle' ? night / 2 : hl === 'seventh' ? night / 7 : a / 60 * night; // high-latitude safety limit
  if (!(sunrise - fajr <= part(M.fajr)) || isNaN(fajr)) fajr = sunrise - part(M.fajr);
  if (M.ishaMin) isha = sunset + M.ishaMin / 60; else if (!(isha - sunset <= part(M.isha)) || isNaN(isha)) isha = sunset + part(M.isha);
  const A = M.adj || {}, adj = (t, k, x = 0) => toHM((t + off - lng / 15) * 60 + x + (A[k] || 0) - ((k === 'dhuhr' || k === 'maghrib') && A[k] ? 1 : 0));
  return { fajr: adj(fajr, 'fajr'), sunrise: adj(sunrise, 'sunrise'), dhuhr: adj(dhuhr, 'dhuhr', 1), asr: adj(asr, 'asr'), maghrib: adj(sunset, 'maghrib', 1), isha: adj(isha, 'isha') };
}

// ---- day schedule ----
function dayFromConf(conf, y, m, d, weekday) {
  const cal = conf.calendar && conf.calendar[m - 1] && conf.calendar[m - 1][String(d)];
  const iq = conf.iqamaCalendar && conf.iqamaCalendar[m - 1] && conf.iqamaCalendar[m - 1][String(d)];
  if (!cal || cal.length < 6) return null;
  const adhan = { fajr: cal[0], dhuhr: cal[2], asr: cal[3], maghrib: cal[4], isha: cal[5] };
  const out = { source: 'mawaqit', mosque: conf.name, sunrise: cal[1], prayers: {} };
  NAMES.forEach((n, i) => {
    let q = iq && iq[i];
    if (q && /^\+\d+$/.test(q)) q = toHM(toMin(adhan[n]) + +q.slice(1));
    else if (!q || !/^\d\d:\d\d$/.test(q)) q = null;
    out.prayers[n] = { adhan: adhan[n], iqamah: q };
  });
  if (weekday === 'Fri') {
    out.jumuah = [conf.jumua, conf.jumua2, conf.jumua3].filter(Boolean);
    if (out.jumuah.length) out.prayers.dhuhr.iqamah = out.jumuah[0];
  }
  return out;
}
function dayCalc(lat, lng, y, m, d, weekday, label, tz, opt) {
  const t = calcTimes(y, m, d, lat, lng, tz, opt);
  const out = { source: 'calculated', mosque: label || null, sunrise: t.sunrise, prayers: {} };
  NAMES.forEach(n => { out.prayers[n] = { adhan: t[n], iqamah: null }; }); // calculated start times only: congregation times are never made up
  return out;
}
// "now" in any time zone, same shape as london()
function nowIn(tz) {
  const d = new Date(), p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(d).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute, weekday: p.weekday, tz };
}
const validTz = tz => { try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); return true; } catch (e) { return false; } };
const parseJ = v => { if (!v) return null; try { const o = JSON.parse(v); return o && typeof o.lat === 'number' && typeof o.lng === 'number' ? o : null; } catch (e) { return null; } };
// Salah alerts: off until the user switches them on in Deen settings. start = when each prayer time begins;
// advance = minutes before (0 = none); jamaah = before the masjid's congregation (only with a connected masjid).
const ADVANCE = [0, 5, 10, 15, 20, 30];
function alertPrefs(profile) {
  let a = {}; try { a = JSON.parse(profile.salah_alerts || '{}') || {}; } catch (e) {}
  return { set: !!profile.salah_alerts, start: a.start === true, advance: ADVANCE.includes(+a.advance) ? +a.advance : 0, jamaah: a.jamaah === true, jamaah_before: [5, 10, 15, 20].includes(+a.jamaah_before) ? +a.jamaah_before : 10, prayers: Array.isArray(a.prayers) ? a.prayers.filter(n => NAMES.includes(n)) : NAMES.slice() };
}
// Which salah alerts are due at minute `nowMin` of the day (cron runs every 5 minutes; each alert has a window wider
// than that and is deduped by key+date+prayer, so it fires exactly once). Pure: no clock, no I/O.
function salahAlertsDue(AL, today, nowMin, logged, mosque) {
  const out = [], L = n => n[0].toUpperCase() + n.slice(1);
  if (!AL || !AL.set || !today || !today.prayers) return out;
  for (const n of NAMES) {
    const p = today.prayers[n]; if (!AL.prayers.includes(n) || !p || !p.adhan || (logged && logged.has(n))) continue;
    const a = toMin(p.adhan), isJ = n === 'dhuhr' && today.jumuah && today.jumuah.length, tag = 'salah-' + n;
    if (AL.advance && nowMin >= a - AL.advance && nowMin < a) out.push({ key: 'sa-adv', prayer: n, msg: { title: `${isJ ? "Jumu'ah" : L(n)} in ${a - nowMin} min`, body: `${L(n)} begins at ${p.adhan}.`, priority: 'high', url: '/', tag } });
    if (AL.start && nowMin >= a && nowMin < a + 15) out.push({ key: 'sa-start', prayer: n, msg: { title: isJ ? "Jumu'ah" : L(n), body: isJ ? `Jumu'ah today at ${today.jumuah.join(' and ')}.` : `${L(n)} has begun (${p.adhan}).${AL.jamaah && p.iqamah ? ` Jama'ah at ${p.iqamah}.` : ''}`, priority: 'high', url: '/', tag } });
    if (AL.jamaah && p.iqamah && !isJ) { const q = toMin(p.iqamah); if (nowMin >= q - AL.jamaah_before && nowMin < q) out.push({ key: 'sa-jam', prayer: n, msg: { title: `Jama'ah in ${q - nowMin} min`, body: `${L(n)} jama'ah at ${p.iqamah}${mosque ? ' · ' + mosque : ''}.`, priority: 'high', url: '/', tag } }); }
  }
  return out;
}
function prefs(profile) {
  const loc = parseJ(profile.salah_location), tzGuess = (loc && loc.tz) || profile.salah_tz || 'UTC';
  return { method: METHODS[profile.salah_method] ? profile.salah_method : defaultMethod(tzGuess), asr: profile.salah_asr === 'standard' ? 'standard' : profile.salah_asr === 'hanafi' ? 'hanafi' : 'standard', highlat: HIGHLAT[profile.salah_highlat] ? profile.salah_highlat : 'angle', chosen: { method: !!METHODS[profile.salah_method], asr: !!profile.salah_asr }, alerts: alertPrefs(profile) };
}
function addDays(y, m, d, k) { const dt = new Date(Date.UTC(y, m - 1, d + k)); return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), weekday: dt.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) }; }

// Islamic Mode (same rule as _neuro.islamicOn; kept here so every prayer consumer is gated at the source)
function islamicOn(p) { p = p || {}; return p.neuro_islamic_mode != null && p.neuro_islamic_mode !== '' ? p.neuro_islamic_mode === 'true' : !!(p.mosque_slug || p.mosque_name); }
// Returns today + tomorrow schedules, next prayer and auto private-mode window, in the user's own location and time zone.
// Location, in order: travelling (temporary) > the masjid they chose (Mawaqit) > the location they set (device or city).
// No location at all: throws no_location. Nothing is assumed: there is no default city, masjid or owner fallback.
async function getSchedule(profile) {
  profile = profile || await getProfile();
  if (!islamicOn(profile)) throw Object.assign(new Error('islamic_off'), { code: 'islamic_off', status: 403 }); // Islamic Mode off: no prayer data anywhere
  const travel = parseJ(profile.travel_location), loc = parseJ(profile.salah_location), slug = profile.mosque_slug, P = prefs(profile);
  let sched = null, conf = null, tz = null, where = null;
  if (!travel && slug) { try { conf = await getConf(slug); tz = validTz(conf.timezone) ? conf.timezone : null; } catch (e) { conf = null; } }
  const base = travel || loc || (conf && conf.latitude != null ? { lat: +conf.latitude, lng: +conf.longitude, tz: conf.timezone, label: conf.name } : null);
  if (!base && slug && !conf) throw Object.assign(new Error('masjid_unavailable'), { code: 'masjid_unavailable', status: 503 }); // never substitute a made-up timetable
  if (!base) throw Object.assign(new Error('no_location'), { code: 'no_location', status: 409 });
  tz = travel && validTz(travel.tz) ? travel.tz : tz || (validTz(base.tz) ? base.tz : null) || (validTz(profile.salah_tz) ? profile.salah_tz : 'UTC');
  const now = nowIn(tz), days = [addDays(now.y, now.m, now.d, 0), addDays(now.y, now.m, now.d, 1)];
  if (!travel && conf) { sched = days.map(x => dayFromConf(conf, x.y, x.m, x.d, x.weekday)); if (sched.some(s => !s)) sched = null; }
  if (!sched) { where = travel ? (travel.label || 'where you are now') : base.label || null; sched = days.map(x => dayCalc(base.lat, base.lng, x.y, x.m, x.d, x.weekday, where, tz, P)); }
  const after = +(profile.private_after_iqamah_min || 15);
  let next = null, privateWindow = null;
  for (const [di, s] of sched.entries()) {
    for (const n of NAMES) {
      const p = s.prayers[n], wrap = n === 'isha' && toMin(p.adhan) < toMin(s.prayers.maghrib.adhan) ? 1440 : 0, a = toMin(p.adhan) + wrap + di * 1440, q = p.iqamah ? toMin(p.iqamah) + wrap + di * 1440 : a + 10;
      const endJ = (n === 'dhuhr' && s.jumuah && s.jumuah.length) ? toMin(s.jumuah[s.jumuah.length - 1]) + di * 1440 + 30 : q + after;
      if (!privateWindow && now.min >= a && now.min < endJ) privateWindow = { prayer: n, until: toHM(endJ) };
      if (!next && (p.iqamah ? q : a) > now.min) next = { prayer: n, adhan: p.adhan, iqamah: p.iqamah, day: di === 0 ? 'today' : 'tomorrow', inMin: (p.iqamah ? q : a) - now.min, adhanInMin: a - now.min };
    }
  }
  const calc = sched[0].source === 'calculated';
  const source = calc ? { kind: 'calculated', label: `Calculated start times · ${METHODS[P.method].name} · ${P.asr === 'hanafi' ? 'Hanafi' : 'Standard'} Asr${HIGHLAT[P.highlat] && Math.abs(base.lat) >= 48 ? ' · ' + HIGHLAT[P.highlat] + ' (high latitude)' : ''}`, location: where || base.label || 'your location', note: "No jama'ah times: connect a masjid to see its congregation times." }
    : { kind: 'mawaqit', label: `${conf.name} on Mawaqit (published by the masjid)`, location: conf.name };
  return { now, tz, today: sched[0], tomorrow: sched[1], next, privateWindow, travelling: !!travel, mosque: conf ? (profile.mosque_name || conf.name) : null, slug: conf ? slug : null, source, prefs: P };
}
// Mosque search via Mawaqit's public country map (name/city search and nearest-first by coordinates)
async function searchMosques({ q, lat, lng, country = 'GB' }) {
  const r = await fetch(`https://mawaqit.net/api/2.0/mosque/map/${encodeURIComponent(String(country).toUpperCase())}`, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error('mawaqit_search_' + r.status);
  let list = await r.json();
  if (q) { const w = String(q).toLowerCase().split(/\s+/).filter(Boolean); list = list.filter(x => w.every(t => `${x.name} ${x.city} ${x.address} ${x.zipcode}`.toLowerCase().includes(t))); }
  if (lat != null && lng != null) {
    const hav = (a, b, c, d) => { const R = 6371, x = dtr(c - a), y = dtr(d - b); const h = Math.sin(x / 2) ** 2 + Math.cos(dtr(a)) * Math.cos(dtr(c)) * Math.sin(y / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
    list.forEach(x => { x.km = Math.round(hav(lat, lng, x.lat, x.lng) * 10) / 10; });
    list.sort((a, b) => a.km - b.km);
  }
  return list.slice(0, 8).map(x => ({ slug: x.slug, name: x.name, address: [x.address, x.city, x.zipcode].filter(Boolean).join(', '), km: x.km }));
}

module.exports = { islamicOn, getSchedule, searchMosques, calcTimes, fetchConf, toMin, toHM, NAMES, METHODS, HIGHLAT, defaultMethod, nowIn, validTz, prefs, alertPrefs, ADVANCE, salahAlertsDue };
