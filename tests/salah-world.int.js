// Worldwide Salah against the local stack: per-account location, method, Asr school and time zone; travel; DST;
// no location (nothing assumed); masjid timetable unreachable (never substituted); a real Mawaqit masjid keeps its
// own start and jama'ah times with the source shown; Islamic Mode off gives no Deen data.
// Run: NODE_PATH=... SUPABASE_URL=http://127.0.0.1:3011 SUPABASE_SECRET_KEY=sb_secret_local node tests/salah-world.int.js
const D = require('../api/_db'), P = require('../api/_prayer'), DN = require('../api/_deen');
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? ' :: ' + x : '')); } };
const A = { uid: 'a1500000-0000-4000-8000-0000000000a1', owner: false, role: 'tester', name: 'World A', first: 'A' };
const B = { uid: 'a1500000-0000-4000-8000-0000000000a0', owner: false, role: 'tester', name: 'World B', first: 'B' };
const KEYS = ['salah_location', 'travel_location', 'mosque_slug', 'mosque_name', 'salah_method', 'salah_asr', 'salah_highlat', 'salah_tz', 'neuro_islamic_mode'];
const reset = async () => { for (const k of KEYS) await D.setProfile(k, ''); await D.setProfile('neuro_islamic_mode', 'true'); }; // Islamic Mode on: prayer times exist only there
const OWNER_SLUG = 'mahmudsabir-al-furqan-masjid-birmingham-b11-3bz-united-kingdom';
(async () => {
  const keep = {};
  for (const U of [A, B]) await D.runAs(U, async () => { const p = await D.getProfile(); keep[U.uid] = Object.fromEntries(KEYS.map(k => [k, p[k] || ''])); await reset(); });
  try {
    // two accounts, two countries, two methods
    await D.runAs(A, async () => { await D.setProfile('salah_location', JSON.stringify({ lat: 40.7128, lng: -74.006, tz: 'America/New_York', label: 'New York' })); });
    await D.runAs(B, async () => { await D.setProfile('salah_location', JSON.stringify({ lat: -6.2088, lng: 106.8456, tz: 'Asia/Jakarta', label: 'Jakarta' })); await D.setProfile('salah_asr', 'standard'); });
    const sa = await D.runAs(A, () => P.getSchedule()), sb = await D.runAs(B, () => P.getSchedule());
    ok(sa.tz === 'America/New_York' && sa.prefs.method === 'ISNA' && sa.today.prayers.fajr.adhan, 'A (New York): own time zone and the regional default method (ISNA)', sa.tz + ' ' + sa.prefs.method);
    ok(sb.tz === 'Asia/Jakarta' && sb.prefs.method === 'SINGAPORE', 'B (Jakarta): own time zone and regional method', sb.tz + ' ' + sb.prefs.method);
    ok(sa.today.prayers.dhuhr.adhan !== sb.today.prayers.dhuhr.adhan && !JSON.stringify(sa).includes('Jakarta') && !JSON.stringify(sb).includes('New York'), "accounts never share a location or each other's times");
    ok(sa.today.prayers.fajr.iqamah === null && sa.source.kind === 'calculated' && /Calculated start times · Islamic Society of North America · Standard Asr/.test(sa.source.label), "calculated: source shown, no jama'ah invented", sa.source.label);
    // method + Asr school per user
    await D.runAs(A, async () => { await D.setProfile('salah_method', 'MWL'); await D.setProfile('salah_asr', 'hanafi'); });
    const sa2 = await D.runAs(A, () => P.getSchedule()), sb2 = await D.runAs(B, () => P.getSchedule());
    ok(P.toMin(sa2.today.prayers.asr.adhan) > P.toMin(sa.today.prayers.asr.adhan) + 20 && sa2.prefs.asr === 'hanafi' && /Hanafi Asr/.test(sa2.source.label), 'A switches to Hanafi Asr: later Asr, labelled', sa.today.prayers.asr.adhan + ' -> ' + sa2.today.prayers.asr.adhan);
    ok(sb2.today.prayers.asr.adhan === sb.today.prayers.asr.adhan && sb2.prefs.asr === 'standard', "A's settings never change B's");
    // high latitude
    const osloJune = P.calcTimes(2026, 6, 21, 59.9139, 10.7522, 'Europe/Oslo', { method: 'MWL', highlat: 'angle' });
    ok(Object.values(osloJune).every(v => /^\d\d:\d\d$/.test(v)), 'Oslo midsummer (high latitude): every time is a real clock time', JSON.stringify(osloJune));
    const sev = P.calcTimes(2026, 6, 21, 59.9139, 10.7522, 'Europe/Oslo', { method: 'MWL', highlat: 'seventh' });
    ok(sev.fajr !== osloJune.fajr, 'high-latitude rule is applied and selectable', sev.fajr + ' vs ' + osloJune.fajr);
    // DST: London clocks change on 29 March 2026
    const before = P.calcTimes(2026, 3, 28, 51.5074, -0.1278, 'Europe/London'), after = P.calcTimes(2026, 3, 30, 51.5074, -0.1278, 'Europe/London');
    ok(P.toMin(after.dhuhr) - P.toMin(before.dhuhr) >= 58 && P.toMin(after.dhuhr) - P.toMin(before.dhuhr) <= 60, 'DST: clock times move by an hour across the change', before.dhuhr + ' -> ' + after.dhuhr);
    // travel
    await D.runAs(A, async () => { await D.setProfile('travel_location', JSON.stringify({ lat: 21.4225, lng: 39.8262, tz: 'Asia/Riyadh', label: 'Makkah' })); });
    const st = await D.runAs(A, () => P.getSchedule());
    ok(st.travelling && st.tz === 'Asia/Riyadh' && st.today.mosque === 'Makkah', 'travel: times and clock follow where they are now', st.tz);
    await D.runAs(A, async () => { await D.setProfile('travel_location', ''); });
    ok((await D.runAs(A, () => P.getSchedule())).tz === 'America/New_York', 'travel off: back to the home location');
    // no location at all
    let code = null; await D.runAs(A, async () => { await reset(); try { await P.getSchedule(); } catch (e) { code = e.code; } });
    ok(code === 'no_location', 'no location: nothing assumed (no default city or masjid)', code);
    // masjid timetable unreachable, no location: never substituted
    code = null; await D.runAs(A, async () => { await D.setProfile('mosque_slug', 'no-such-masjid-' + Date.now()); try { await P.getSchedule(); } catch (e) { code = e.code; } });
    ok(code === 'masjid_unavailable', 'masjid unreachable and no location: no times are made up', code);
    await D.runAs(A, async () => { await D.setProfile('salah_location', JSON.stringify({ lat: 51.5074, lng: -0.1278, tz: 'Europe/London', label: 'London' })); });
    const fb = await D.runAs(A, () => P.getSchedule());
    ok(fb.source.kind === 'calculated' && fb.today.prayers.dhuhr.iqamah === null && fb.mosque === null, "masjid unreachable with a location: calculated start times, clearly labelled, no jama'ah", fb.source.label);
    // a real masjid on Mawaqit (public timetable): start and jama'ah from the masjid, source shown
    await D.runAs(A, async () => { await D.setProfile('salah_location', ''); await D.setProfile('mosque_slug', OWNER_SLUG); });
    let mw = null; try { mw = await D.runAs(A, () => P.getSchedule()); } catch (e) { console.log('mawaqit unreachable: ' + e.message); }
    if (mw) ok(mw.source.kind === 'mawaqit' && /Mawaqit/.test(mw.source.label) && mw.today.prayers.dhuhr.iqamah && mw.tz === 'Europe/London', "Mawaqit masjid: its own start and jama'ah times, source shown", mw.source.label);
    // Islamic Mode off: Deen gives nothing
    let st403 = null; await D.runAs(B, async () => { await D.setProfile('neuro_islamic_mode', 'false'); try { await DN.today(); } catch (e) { st403 = e.status; } });
    ok(st403 === 403, 'Islamic Mode off: Deen refuses (no prayer data)', st403);
  } finally {
    for (const U of [A, B]) await D.runAs(U, async () => { for (const [k, v] of Object.entries(keep[U.uid])) await D.setProfile(k, v); });
  }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
