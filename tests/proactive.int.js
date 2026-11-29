// Proactive intelligence against the local stack: plan slip -> one nudge (ledgered) + a plan_adjust approval that
// only moves dates after approval; overload and missed-run findings; check-in due; account isolation; quiet hours.
// Run: SUPABASE_URL=http://127.0.0.1:3011 SUPABASE_SECRET_KEY=sb_secret_local node tests/proactive.int.js
const { runAs, ownerCtx, db } = require('../api/_db');
const P = require('../api/_proactive'), AU = require('../api/_authority');
const TESTER = process.env.TESTER_ID || 'b0000000-0000-4000-8000-0000000000aa';
const T = { uid: TESTER, owner: false, role: 'tester', name: 'Test Person', first: 'Test' };
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? ' :: ' + x : '')); } };
const RUN = Date.now().toString(36);
(async () => {
  const day = 864e5, now = new Date();
  const ids = await runAs(T, async () => {
    // clean slate for this account's proactive inputs
    await db('neuro_commitments?status=eq.open', { method: 'PATCH', body: { status: 'dropped' } });
    await db('neuro_futures?saved=eq.true', { method: 'PATCH', body: { status: 'achieved' } });
    const f = (await db('neuro_futures', { method: 'POST', prefer: 'return=representation', body: { question: 'Launch side business ' + RUN, result: { verdict: { route: 'Evenings + weekends' } }, chosen: 'Evenings + weekends', saved: true, status: 'tracking', next_checkin: new Date(+now - day).toISOString().slice(0, 10) } }))[0];
    const mk = (what, due, extra = {}) => db('neuro_commitments', { method: 'POST', prefer: 'return=representation', body: { what: what + ' ' + RUN, due_at: new Date(due).toISOString(), status: 'open', source: 'manual', source_ref: 'future:' + f.id, dedupe: what + RUN, ...extra } }).then(r => r[0]);
    const a = await mk('Register the company', +now - 3 * day), b = await mk('Build landing page', +now - 2 * day), c = await mk('Talk to 5 customers', +now + 5 * day);
    return { f: f.id, a: a.id, b: b.id, c: c.id };
  });
  const found = await runAs(T, () => P.scan(now));
  const slip = found.find(x => x.kind === 'plan_slip');
  ok(slip && slip.level === 'risk' && /2 of its steps are overdue/.test(slip.text), 'plan slip found with the real count', slip && slip.text);
  ok(slip && slip.action && slip.action.kind === 'plan_adjust' && slip.action.params.ids.split(',').length === 2, 'proposes moving only the 2 overdue steps');
  ok(found.some(x => x.kind === 'futures_checkin'), 'Futures check-in due is raised');
  ok(found[0].kind === 'plan_slip', 'most important first');
  const own = await runAs(ownerCtx(), () => P.scan(now));
  ok(!own.some(x => (x.text || '').includes(RUN)), 'owner never sees the tester\'s findings');
  // tick: quiet hours hold, daytime raises exactly one nudge + approval
  const claimed = new Set(), claim = async k => { if (claimed.has(k)) return false; claimed.add(k); return true; };
  const pushes = [], push = async m => { pushes.push(m); return 1; };
  const lon = (h, m = 0) => { const d = new Date(now); const s = d.toLocaleString('en-US', { timeZone: 'Europe/London' }); const off = d - new Date(s); const x = new Date(new Date(s).setHours(h, m, 0, 0)); return new Date(+x + off); };
  const q = await runAs(T, () => P.tick(claim, push, lon(7, 30)));
  ok(q.held === 'hours' && !pushes.length, 'nothing before 10:00', JSON.stringify(q));
  const r1 = await runAs(T, () => P.tick(claim, push, lon(11, 5)));
  ok(r1.raised === 'plan_slip' && r1.proposal && r1.pushed && pushes.length === 1, 'daytime: one nudge + proposal', JSON.stringify(r1));
  ok(/approve or decline on Home/.test(pushes[0].body) && pushes[0].priority === 'high', 'nudge tells him where to approve', pushes[0].body);
  const r2 = await runAs(T, () => P.tick(claim, push, lon(11, 30)));
  ok(r2.held === 'checked' && pushes.length === 1, 'no second scan in the same hour');
  const r3 = await runAs(T, () => P.tick(claim, push, lon(12, 5)));
  ok(r3.raised !== 'plan_slip' && pushes.length <= 2, 'the same finding is never raised twice', JSON.stringify(r3));
  // ledger + approval
  await runAs(T, async () => {
    const pend = await db("neuro_actions?select=*&kind=eq.plan_adjust&status=eq.pending&order=created_at.desc&limit=1");
    ok(pend.length && Date.parse(pend[0].expires_at) - Date.now() > 40 * 36e5, 'plan change waits for approval (48 h window)');
    const before = await db(`neuro_commitments?select=id,due_at&id=in.(${ids.a},${ids.b})`);
    ok(before.every(c => Date.parse(c.due_at) < Date.now()), 'nothing moved before approval');
    const nud = await db("neuro_actions?select=kind,status,why&kind=eq.nudge&why=like.*plan_slip*&order=created_at.desc&limit=1");
    ok(nud.length && nud[0].status === 'executed' && /plan_slip/.test(nud[0].why), 'nudge ledgered with its reason');
    const ap = await AU.approve(pend[0].id, pend[0].params_hash);
    ok(ap.ok && ap.result && ap.result.moved === 2, 'approved: 2 steps moved', JSON.stringify(ap));
    const after = await db(`neuro_commitments?select=id,due_at,status&id=in.(${ids.a},${ids.b},${ids.c})&order=id.asc`);
    ok(after.filter(c => c.id !== ids.c).every(c => Date.parse(c.due_at) > Date.now() + 6 * day && c.status === 'open'), 'moved a week ahead, open again');
    ok(Date.parse(after.find(c => c.id === ids.c).due_at) < Date.now() + 6 * day, 'the on-time step is untouched');
    const again = await AU.approve(pend[0].id, pend[0].params_hash);
    ok(!again.ok, 'approval cannot be replayed');
  });
  // owner cannot approve the tester's proposal
  const tp = await runAs(T, () => db("neuro_actions?select=id,params_hash&kind=eq.plan_adjust&order=created_at.desc&limit=1"));
  const cross = await runAs(ownerCtx(), () => AU.approve(tp[0].id, tp[0].params_hash).catch(e => ({ ok: false, error: e.message })));
  ok(!cross.ok, 'another account cannot approve it');
  // overload + missed run
  await runAs(T, async () => {
    for (let i = 0; i < 6; i++) await db('neuro_commitments', { method: 'POST', body: { what: 'Thing ' + i + ' ' + RUN, due_at: new Date(+now + (i + 2) * 36e5).toISOString(), status: 'open', source: 'manual', dedupe: 'ov' + i + RUN } });
    for (let i = 0; i < 3; i++) await db('neuro_commitments', { method: 'POST', body: { what: 'Missed ' + i + ' ' + RUN, due_at: new Date(+now - day).toISOString(), status: 'missed', source: 'manual', dedupe: 'ms' + i + RUN } });
    const f2 = await P.scan(now);
    ok(f2.some(x => x.kind === 'overload' && /\d+ commitments are due in the next 48 hours/.test(x.text)), 'overload found');
    ok(f2.some(x => x.kind === 'missed_run'), 'missed run found');
    const line = await P.contextLine();
    ok(/THINGS YOU HAVE NOTICED/.test(line), 'Freya gets it in her live context');
    await db(`neuro_commitments?dedupe=like.*${RUN}`, { method: 'PATCH', body: { status: 'dropped' } });
    await db(`neuro_futures?id=eq.${ids.f}`, { method: 'PATCH', body: { status: 'achieved' } });
  });
  console.log(`${pass}/${pass + fail} passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
