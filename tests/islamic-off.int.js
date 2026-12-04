// Islamic Mode OFF, server side, against the local stack: no prayer data, prompts, tools or reminders reach the
// account (prayer API, Life, Deen, Freya's instructions and tools, salah times), records are kept, and switching
// the mode off clears a running salah mode. Owner checked too (restored afterwards).
// Run: NODE_PATH=... SUPABASE_URL=http://127.0.0.1:3011 SUPABASE_SECRET_KEY=sb_secret_local node tests/islamic-off.int.js
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || 'sk-test'; const realFetch = global.fetch; const oa = [];
global.fetch = async (url, opts = {}) => { const u = String(url);
  if (u.startsWith('https://api.openai.com/v1/realtime/client_secrets')) { oa.push(JSON.parse(opts.body)); return new Response(JSON.stringify({ value: 'ek', expires_at: 0 }), { status: 200 }); }
  if (/mawaqit|aladhan|generativelanguage/.test(u)) throw new Error('blocked ' + u);
  return realFetch(url, opts); };
const D = require('../api/_db'), P = require('../api/_prayer'), LIFE = require('../api/_life'), DN = require('../api/_deen'), N = require('../api/_neuro');
const { sign } = require('../api/_auth'), token = require('../api/token.js'), prayers = require('../api/prayers.js'), state = require('../api/state.js');
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? ' :: ' + x : '')); } };
const B = { uid: 'a1500000-0000-4000-8000-0000000000a0', owner: false, role: 'tester', name: 'Off Tester', first: 'Off' };
const OWNER = 'e35a0000-0000-4000-8000-000000000001';
const DEEN = ['deen_open', 'salah_self_report', 'deen_reflection', 'deen_style', 'deen_today', 'get_prayer_times', 'log_prayer', 'start_salah_mode', 'salah_complete', 'find_mosques', 'set_mosque', 'set_travelling'];
const ISLAMIC_TEXT = /Prayer times today|Prayer comes first|jama'ah|salah_self_report|log_prayer|masjid|Deen screen/i;
async function call(h, claims, { method = 'GET', body, query = {} } = {}) { const cookie = 'freya_s=' + await sign({ ...claims, exp: Date.now() + 864e5 }); let status = 200, out = null; const hd = {};
  const res = { setHeader: (k, v) => { hd[k] = v; }, getHeader: k => hd[k], status(c) { status = c; return res; }, json(j) { out = j; return res; }, send(t) { out = t; return res; }, end() { return res; } };
  await h({ method, query, headers: { cookie }, body }, res); return { status, out }; }
(async () => {
  // B: Islamic Mode off, but with a location, a masjid name and old prayer records still on file
  let logsBefore = 0, hid = null;
  await D.runAs(B, async () => {
    await D.setProfile('neuro_islamic_mode', 'false'); await D.setProfile('salah_location', JSON.stringify({ lat: 40.71, lng: -74, tz: 'America/New_York', label: 'New York' }));
    let hs = await D.db('habits?select=id,name&kind=eq.prayer'); if (!hs.length) { await D.db('habits', { method: 'POST', body: ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map((name, i) => ({ name, kind: 'prayer', sort: i + 1 })) }); hs = await D.db('habits?select=id,name&kind=eq.prayer'); }
    hid = hs[0].id; await D.db('habit_logs?on_conflict=habit_id,day', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { habit_id: hid, day: '2026-11-30', status: 'prayed', evidence: 'camera', verified_at: new Date().toISOString() } });
    logsBefore = (await D.db(`habit_logs?select=day&habit_id=eq.${hid}`)).length;
    let code = null; try { await P.getSchedule(); } catch (e) { code = e.code; } ok(code === 'islamic_off', 'prayer schedule refused at the source', code);
    const L = await LIFE.lifeState(); ok(L.schedule === null && !L.habits.some(h => h.kind === 'prayer') && !L.private.auto, 'Life/Home: no schedule, no prayer habits, no automatic salah window');
    let st = null; try { await DN.today(); } catch (e) { st = e.status; } ok(st === 403, 'Deen refused', st);
    ok((await N.salahTimes({ lat: 40.7, lng: -74, tz: 'America/New_York' })).ok === false, 'worldwide salah times refused');
    const d = await N.daily(); ok(!JSON.stringify(d).match(/Next: (Fajr|Dhuhr|Asr|Maghrib|Isha)|prayers recorded/), 'Home daily cards: nothing Islamic');
  });
  const pr = await call(prayers, { sub: 'user', uid: B.uid }); ok(pr.status === 403, '/api/prayers GET refused', pr.status);
  const pp = await call(prayers, { sub: 'user', uid: B.uid }, { method: 'POST', body: { action: 'set_location', lat: 1, lng: 1, tz: 'UTC' } }); ok(pp.status === 403, '/api/prayers actions refused', pp.status);
  const tk = await call(token, { sub: 'user', uid: B.uid }, { method: 'POST', body: {} }); const sB = oa[oa.length - 1] && oa[oa.length - 1].session;
  ok(tk.status === 200 && sB && !ISLAMIC_TEXT.test(sB.instructions), "Freya's instructions carry no prayer data or Deen rules", sB && (sB.instructions.match(ISLAMIC_TEXT) || [''])[0]);
  ok(sB && !sB.tools.some(t => DEEN.includes(t.name)), 'Freya gets no prayer or Deen tools', sB && sB.tools.filter(t => DEEN.includes(t.name)).map(t => t.name).join(','));
  await D.runAs(B, async () => { ok((await D.db(`habit_logs?select=day&habit_id=eq.${hid}`)).length === logsBefore && logsBefore > 0, 'private prayer records are kept, not deleted', logsBefore); });
  // switching off clears a running salah mode
  await D.runAs(B, async () => { await D.setProfile('neuro_islamic_mode', 'true'); await D.setProfile('salah_mode_until', new Date(Date.now() + 6e5).toISOString()); });
  const off = await call(state, { sub: 'user', uid: B.uid }, { method: 'POST', body: { action: 'neuro_islamic_mode', enabled: false } });
  await D.runAs(B, async () => { const p = await D.getProfile(); ok(off.status === 200 && p.neuro_islamic_mode === 'false' && !p.salah_mode_until, 'turning it off stops a running salah mode'); });
  // owner too (no exceptions), then restored
  const OW = { uid: OWNER, owner: true, role: 'owner', name: 'Owner', first: 'O' }; let keep;
  await D.runAs(OW, async () => { keep = (await D.getProfile()).neuro_islamic_mode; await D.setProfile('neuro_islamic_mode', 'false'); });
  try {
    await call(token, { sub: 'owner' }, { method: 'POST', body: {} }); const sO = oa[oa.length - 1].session;
    ok(!sO.tools.some(t => DEEN.includes(t.name)) && !/Prayer comes first|Prayer times today/.test(sO.instructions), 'owner with Islamic Mode off: no prayer tools or rules either');
    const po = await call(prayers, { sub: 'owner' }); ok(po.status === 403, 'owner: /api/prayers refused while off');
  } finally { await D.runAs(OW, async () => { await D.setProfile('neuro_islamic_mode', keep == null ? 'true' : keep); }); }
  await call(token, { sub: 'owner' }, { method: 'POST', body: {} }); const sO2 = oa[oa.length - 1].session;
  ok(sO2.tools.some(t => t.name === 'deen_today'), 'owner back on: Deen tools return');
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
