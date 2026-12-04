// Prayer schedule and mosque management (search, switch, travelling).
const { readBody, setProfile, db } = require('./_db');
const { requireAuth, withUser } = require('./_auth');
const { getSchedule, searchMosques, fetchConf, METHODS, HIGHLAT, validTz } = require('./_prayer');
const num = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi;

module.exports = withUser(async (req, res) => {
  if (!(await requireAuth(req, res))) return;
  try {
    if (!require('./_prayer').islamicOn(await require('./_db').getProfile())) return res.status(403).json({ ok: false, error: 'Prayer times are part of Islamic Mode (Settings).' });
    if (req.method === 'GET') { try { return res.status(200).json(await getSchedule()); } catch (e) { if (e.code === 'no_location') return res.status(200).json({ ok: false, needsLocation: true, error: 'No location set yet' }); if (e.code === 'masjid_unavailable') return res.status(200).json({ ok: false, unavailable: true, error: "Your masjid's Mawaqit timetable can't be reached right now. Set a location so calculated start times can be shown instead." }); throw e; } }
    const b = await readBody(req);
    switch (b.action) {
      case 'search': return res.status(200).json({ results: await searchMosques({ q: b.q, lat: b.lat, lng: b.lng, country: b.country || 'GB' }) });
      case 'set_mosque': {
        const conf = await fetchConf(String(b.slug || ''));
        await db('prayer_cache?on_conflict=slug', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { slug: b.slug, conf, fetched_at: new Date().toISOString() } });
        await setProfile('mosque_slug', b.slug); await setProfile('mosque_name', conf.name); await setProfile('travel_location', '');
        return res.status(200).json({ ok: true, mosque: conf.name });
      }
      // the user's own location for calculated start times: from the device (once, with permission) or a city they choose
      case 'set_location': {
        if (!num(b.lat, -90, 90) || !num(b.lng, -180, 180)) return res.status(400).json({ error: 'Location needed' });
        const tz = validTz(b.tz) ? b.tz : null; if (!tz) return res.status(400).json({ error: 'Time zone needed' });
        await setProfile('salah_location', JSON.stringify({ lat: Math.round(b.lat * 1e3) / 1e3, lng: Math.round(b.lng * 1e3) / 1e3, tz, label: String(b.label || 'your location').slice(0, 80), source: b.source === 'city' ? 'city' : 'device', at: new Date().toISOString() }));
        await setProfile('salah_tz', tz);
        return res.status(200).json({ ok: true, schedule: await getSchedule() });
      }
      case 'clear_location': await setProfile('salah_location', ''); return res.status(200).json({ ok: true });
      case 'disconnect_mosque': await setProfile('mosque_slug', ''); await setProfile('mosque_name', ''); return res.status(200).json({ ok: true });
      case 'alerts': {
        const { alertPrefs, ADVANCE, NAMES } = require('./_prayer');
        if (b.advance != null && !ADVANCE.includes(+b.advance)) return res.status(400).json({ error: 'Choose 0, 5, 10, 15, 20 or 30 minutes' });
        const cur = alertPrefs(await require('./_db').getProfile()), nx = { start: b.start != null ? b.start === true : cur.start, advance: b.advance != null ? +b.advance : cur.advance, jamaah: b.jamaah != null ? b.jamaah === true : cur.jamaah, jamaah_before: [5, 10, 15, 20].includes(+b.jamaah_before) ? +b.jamaah_before : cur.jamaah_before, prayers: Array.isArray(b.prayers) ? b.prayers.filter(n => NAMES.includes(n)) : cur.prayers };
        await setProfile('salah_alerts', JSON.stringify(nx));
        return res.status(200).json({ ok: true, alerts: alertPrefs({ salah_alerts: JSON.stringify(nx) }) });
      }
      case 'prefs': {
        if (b.method != null && !METHODS[b.method]) return res.status(400).json({ error: 'Unknown method' });
        if (b.asr != null && !['standard', 'hanafi'].includes(b.asr)) return res.status(400).json({ error: 'Unknown Asr school' });
        if (b.highlat != null && !HIGHLAT[b.highlat]) return res.status(400).json({ error: 'Unknown rule' });
        if (b.method) await setProfile('salah_method', b.method); if (b.asr) await setProfile('salah_asr', b.asr); if (b.highlat) await setProfile('salah_highlat', b.highlat);
        let schedule = null; try { schedule = await getSchedule(); } catch (e) {}
        return res.status(200).json({ ok: true, schedule, methods: Object.fromEntries(Object.entries(METHODS).map(([k, v]) => [k, v.name])) });
      }
      // city search for manual selection (Open-Meteo geocoding: free, no key; returns the city's time zone)
      case 'city': {
        const q = String(b.q || '').trim().slice(0, 80); if (q.length < 2) return res.status(200).json({ results: [] });
        const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`, { signal: AbortSignal.timeout(6000) });
        const j = r.ok ? await r.json() : {};
        return res.status(200).json({ results: (j.results || []).filter(x => validTz(x.timezone)).map(x => ({ label: [x.name, x.admin1, x.country].filter(Boolean).join(', '), lat: x.latitude, lng: x.longitude, tz: x.timezone })) });
      }
      case 'travel': {
        if (typeof b.lat !== 'number' || typeof b.lng !== 'number') return res.status(400).json({ error: 'Location needed' });
        await setProfile('travel_location', JSON.stringify({ lat: b.lat, lng: b.lng, tz: validTz(b.tz) ? b.tz : null, label: String(b.label || 'your current location').slice(0, 80) }));
        return res.status(200).json({ ok: true });
      }
      case 'home': await setProfile('travel_location', ''); return res.status(200).json({ ok: true });
      default: return res.status(400).json({ error: 'Unknown action' });
    }
  } catch (e) { return res.status(502).json({ error: 'Prayer times unavailable right now' }); }
});
