// PHASE 2: Freya runs each life area (shared intelligence), new proactive actions gated by the Authority Matrix,
// re-think nudges, isolation. Run: node --test tests/
process.env.SUPABASE_SECRET_KEY = 'sb_secret_test'; process.env.GEMINI_API_KEY = 'test'; process.env.LUNCHFLOW_API_KEY = '';
const test = require('node:test'), assert = require('node:assert');
const { makeMock } = require('./pgmock');
const mock = makeMock(); global.fetch = mock;
const DB = require('../api/_db'); const { als, ownerCtx, london } = DB;
als.enterWith(ownerCtx());
const A = require('../api/_areas'), AU = require('../api/_authority'), P = require('../api/_proactive');
const T = mock.tables;
const reset = () => { for (const k of Object.keys(T)) delete T[k]; T.profile = []; T.habits = []; T.habit_logs = []; };
const wd = new Date(london().date + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }).slice(0, 3);
const H = 36e5, now = Date.now();
const plan = focus => ({ goal: 'Lean', level: 'x', created_at: new Date().toISOString(), week: [{ day: wd, focus, minutes: 45 }], nutrition: ['140g protein a day'], recovery: ['Sleep 7.5h'] });
const sleep = (min, quiet = 80) => ({ id: require('crypto').randomUUID(), started_at: new Date(now - 8 * H).toISOString(), ended_at: new Date(now - 2 * H).toISOString(), summary: { minutes: min, quiet_pct: quiet }, tiredness: null });
const digits = s => /\d/.test(s);

test('physical: a short night adapts a hard session (shared from Sleep); tune is a ledgered routine with undo', async () => {
  reset(); T.profile.push({ key: 'neuro_trainer_plan', value: JSON.stringify(plan('Full body strength')) }); T.neuro_sleep = [sleep(310)];
  const b = await A.brief('physical');
  assert.equal(b.ok, true); assert.match(b.line, /5\.2h/); assert.ok(b.shared_from.includes('Sleep'));
  const sw = b.items.find(i => i.act && i.act.kind === 'plan_tune'); assert.ok(sw, 'proposes the swap'); assert.equal(sw.act.type, 'routine');
  assert.ok(sw.why.sources.some(s => /Sleep Focus: 5\.2h/.test(s.label)), 'evidence cites the real sleep record');
  assert.equal(AU.POLICY.plan_tune.authority, 'routine'); assert.equal(AU.POLICY.plan_tune.risk, 'low');
  const r = await AU.routine('plan_tune', sw.act.params, 'test');
  assert.equal(r.ok, true); const led = T.neuro_actions.find(a => a.kind === 'plan_tune'); assert.equal(led.status, 'executed'); assert.equal(led.authority, 'routine');
  const b2 = await A.brief('physical'); assert.match(b2.did[0].text, /Recovery walk/); assert.equal(b2.did[0].undo, 'plan_untune');
  assert.ok(!b2.items.some(i => i.act && i.act.kind === 'plan_tune'), 'not proposed twice');
  await AU.routine('plan_untune', {}, 'test'); const b3 = await A.brief('physical'); assert.equal(b3.did.length, 0);
  T.neuro_sleep = [sleep(470)]; const b4 = await A.brief('physical'); assert.ok(!b4.items.some(i => i.act && i.act.kind === 'plan_tune'), 'good sleep: no swap');
});

test('no data: every area speaks in words, invents no numbers', async () => {
  reset();
  for (const k of ['physical', 'work', 'connect', 'mind', 'vault']) {
    const b = await A.brief(k); assert.equal(b.ok, true, k);
    assert.ok(!digits(b.line), k + ' line has no invented numbers: ' + b.line);
    for (const i of b.items) assert.ok(!digits(i.text), k + ' item: ' + i.text);
  }
  assert.equal((await A.brief('nope')).ok, false);
});

test('work: overdue first, then due soon; Mind and Work share signals', async () => {
  reset(); T.neuro_sleep = [sleep(300)];
  T.neuro_commitments = [
    { id: 1, what: 'Call Jay', status: 'open', due_at: new Date(now + 20 * H).toISOString(), tz: 'Europe/London' },
    { id: 2, what: 'Send the board pack', status: 'open', due_at: new Date(now - 30 * H).toISOString(), tz: 'Europe/London' },
    { id: 3, what: 'Ring Mum about Sunday', who: 'Mum', status: 'open', due_at: new Date(now - 5 * H).toISOString(), tz: 'Europe/London' }];
  const w = await A.brief('work');
  assert.match(w.items[0].text, /^1\. (Send the board pack|Ring Mum)/); assert.equal(w.items[0].level, 'risk');
  assert.ok(w.items.some(i => /short night/.test(i.text)), 'sleep shared into Work');
  const c = await A.brief('connect');
  const d = c.items.find(i => /Mum/.test(i.text)); assert.ok(d && d.act.type === 'cue' && /propose_action/.test(d.act.cue) && /Never send/.test(d.act.cue), 'Connect drafts only');
  const m = await A.brief('mind'); assert.ok(m.shared_from.includes('Sleep') && m.shared_from.includes('Commitments'));
});

test('vault: accountability counts and the weekday pattern come from real rows', async () => {
  reset();
  const sat = d => { const x = new Date(now - d * 864e5); return x.toISOString(); };
  T.neuro_commitments = [1, 2, 3].map(i => ({ id: i, what: 'm' + i, status: 'missed', due_at: sat(7 * i), updated_at: new Date(now - i * 864e5).toISOString() }))
    .concat([{ id: 9, what: 'k', status: 'done', due_at: sat(1), updated_at: new Date(now - H).toISOString() }]);
  const v = await A.brief('vault');
  assert.ok(v.items.some(i => /This week: 1 commitment kept, \d missed/.test(i.text)));
  assert.ok(v.items.some(i => /Pattern: 3 of your 3 missed/.test(i.text)), JSON.stringify(v.items));
});

test('proactive: re-think after two behind check-ins; recovery day runs itself as a routine; reconnect is only an approval', async () => {
  reset();
  T.profile.push({ key: 'neuro_trainer_plan', value: JSON.stringify(plan('HIIT intervals')) }); T.neuro_sleep = [sleep(320)];
  const fid = require('crypto').randomUUID();
  T.neuro_futures = [{ id: fid, question: 'Go freelance?', chosen: 'Freelance on the side', saved: true, status: 'tracking', next_checkin: '2099-01-01' }];
  T.neuro_future_checkins = [{ future_id: fid, status: 'behind', created_at: new Date(now - 1 * 864e5).toISOString() }, { future_id: fid, status: 'off_track', created_at: new Date(now - 8 * 864e5).toISOString() }];
  T.neuro_commitments = [{ id: 5, what: 'Ring Mum about Sunday', who: 'Mum', status: 'open', due_at: new Date(now - 30 * H).toISOString(), tz: 'Europe/London' }];
  const f = await P.scan();
  const rt = f.find(x => x.kind === 'rethink'); assert.ok(rt, 'rethink raised'); assert.match(rt.text, /behind for two check-ins/); assert.match(rt.ask, /Re-run my futures/);
  const rd = f.find(x => x.kind === 'recovery_day'); assert.ok(rd && rd.auto.kind === 'plan_tune');
  const rc = f.find(x => x.kind === 'reconnect'); assert.ok(rc && rc.action.kind === 'message');
  // one ahead / one behind: no rethink
  T.neuro_future_checkins[1].status = 'ahead'; assert.ok(!(await P.scan()).some(x => x.kind === 'rethink')); T.neuro_future_checkins[1].status = 'off_track';
  // tick: daytime, claims once each, pushes; routine executes itself, outward action waits for approval
  const seen = new Set(), claim = async k => seen.has(k) ? false : (seen.add(k), true), pushes = [];
  const noon = new Date(); noon.setUTCHours(12, 0, 0, 0);
  const sendPush = async m => { pushes.push(m); return 1; };
  const outs = [];
  for (let h = 0; h < 6; h++) outs.push(await P.tick(claim, sendPush, new Date(+noon + h * H)));
  const kinds = outs.map(o => o.raised).filter(Boolean);
  assert.ok(kinds.includes('rethink') && kinds.includes('recovery_day') && kinds.includes('reconnect'), JSON.stringify(outs));
  const tune = T.neuro_actions.find(a => a.kind === 'plan_tune'); assert.equal(tune.status, 'executed', 'routine: done by Freya, ledgered');
  assert.ok(JSON.parse(T.profile.find(p => p.key === 'neuro_trainer_today').value).focus);
  const msg = T.neuro_actions.find(a => a.kind === 'message'); assert.equal(msg.status, 'pending', 'message: needs his approval'); assert.equal(msg.authority, 'approval');
  assert.ok(!T.neuro_actions.some(a => a.kind === 'message' && a.status === 'executed'), 'nothing sent');
  assert.ok(pushes.some(p => /Approve or cancel/.test(p.body)) && pushes.some(p => /re-run the futures/.test(p.body)));
  assert.ok(pushes.find(p => /re-run the futures/.test(p.body)).url.includes('Re-run'));
  // each finding is raised once
  const again = await P.tick(claim, sendPush, new Date(+noon + 7 * H)); assert.ok(!['rethink', 'recovery_day', 'reconnect'].includes(again.raised));
});

test('authority: outward or unknown actions can never run as routines from an area tap', async () => {
  reset();
  const r = await AU.routine('message', { channel: 'whatsapp', text: 'hi' }, 'x');
  assert.equal(r.needs_approval, true, 'routine() on an approval kind only proposes');
  assert.equal(T.neuro_actions[0].status, 'pending');
  const pay = await AU.routine('payment', { amount: 5 }, 'x'); assert.equal(pay.ok, false); assert.equal(pay.status, 'denied');
});

test('isolation: a tester gets their own areas, no Finance, no owner rows', async () => {
  reset();
  T.neuro_commitments = [{ id: 1, user_id: DB.OWNER_ID, what: 'OWNER secret task', status: 'open', due_at: new Date(now - H).toISOString() }];
  const tester = '7e57e700-0000-4000-8000-000000000001';
  const r = await DB.runAs({ uid: tester, owner: false, role: 'tester', name: 'Rome Gilkes', first: 'Rome' }, async () => ({ fin: await A.brief('finance'), work: await A.brief('work'), ctx: await A.contextLine() }));
  assert.equal(r.fin.ok, false);
  assert.ok(!/OWNER/.test(JSON.stringify(r.work)), 'owner commitments invisible');
  assert.ok(!/finance:/.test(r.ctx), 'no finance line for testers');
});
