// Shared async task engine against the local stack: dedupe, real progress, completion, cancel, bounded retries,
// stale-lease recovery, and per-user isolation.
// Run: SUPABASE_URL=http://127.0.0.1:3011 SUPABASE_SECRET_KEY=sb_secret_local node tests/tasks.int.js
const D = require('../api/_db'), SX = require('../api/_seamless');
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? ' :: ' + x : '')); } };
const A = { uid: 'a1500000-0000-4000-8000-0000000000a1', owner: false, role: 'tester', name: 'Isl on Tester', first: 'Isl' };
const B = { uid: 'a1500000-0000-4000-8000-0000000000a0', owner: false, role: 'tester', name: 'Isl off Tester', first: 'Isl' };
(async () => {
  let calls = 0, flaky = 0;
  SX.register('research', async (args, progress) => { calls++; if (args.flaky && flaky++ < 1) throw new Error('transient'); if (args.boom) { const e = new Error('nope'); throw e; }
    await progress({ step: 'reading', pct: 40 }); if (args.slow) await new Promise(r => setTimeout(r, 600)); const go = await progress({ step: 'writing', pct: 80 }); if (!go) return null; return { answer: 'ok:' + args.q }; });
  const run = Date.now().toString(36);
  await D.runAs(A, async () => {
    const t1 = await SX.start({ kind: 'research', args: { q: 'x' }, dedupe: 'r1-' + run });
    const t2 = await SX.start({ kind: 'research', args: { q: 'x' }, dedupe: 'r1-' + run });
    ok(t1.id && t1.status === 'queued', 'start returns a persistent id immediately', JSON.stringify(t1));
    ok(t2.id === t1.id && t2.deduped, 'same request while running is deduped to the same task');
    const d = await SX.runTask(t1.id);
    ok(d.status === 'done' && d.result.answer === 'ok:x' && d.progress.pct === 100, 'runs to done with result', JSON.stringify(d.progress));
    const t3 = await SX.start({ kind: 'research', args: { q: 'y' }, dedupe: 'r1-' + run });
    ok(t3.id !== t1.id, 'a finished task does not block a new one');
    await SX.cancel(t3.id); const c = await SX.get(t3.id); ok(c.status === 'cancelled', 'cancel works');
    const r = await SX.runTask(t3.id); ok(r.status === 'cancelled', 'a cancelled task never runs');
    // mid-run cancel: progress() reports false, handler stops, status stays cancelled
    const t4 = await SX.start({ kind: 'research', args: { q: 'z', slow: true } });
    const pr = SX.runTask(t4.id); await new Promise(r => setTimeout(r, 250)); await SX.cancel(t4.id); const r4 = await pr;
    ok(r4.status === 'cancelled', 'cancel during a run is honoured', r4.status);
    // transient failure -> re-queued -> sweep completes it
    const t5 = await SX.start({ kind: 'research', args: { q: 'f', flaky: true } });
    const f1 = await SX.runTask(t5.id); ok(f1.status === 'queued' && f1.error === 'transient', 'transient failure is re-queued (bounded retry)', JSON.stringify(f1 && f1.status));
    await SX.sweep(5); const f2 = await SX.get(t5.id); ok(f2.status === 'done', 'cron sweep recovers it', f2.status);
    // permanent failure: gives up after 3 attempts
    const t6 = await SX.start({ kind: 'research', args: { boom: true } });
    for (let i = 0; i < 4; i++) await SX.runTask(t6.id);
    const g = await SX.get(t6.id); ok(g.status === 'failed', 'gives up after bounded attempts', g.status + ' ' + g.error);
    // stale lease (a run that died) is picked up again
    const t7 = await SX.start({ kind: 'research', args: { q: 's' } });
    await D.db(`neuro_tasks?id=eq.${t7.id}`, { method: 'PATCH', body: { status: 'running', attempts: 1, lease_until: new Date(Date.now() - 1000).toISOString() } });
    await SX.sweep(5); ok((await SX.get(t7.id)).status === 'done', 'a run that died mid-way is resumed by the sweep');
    globalThis.__tid = t1.id;
  });
  await D.runAs(B, async () => {
    const g = await SX.get(globalThis.__tid); ok(g.error === 'not_found', "another account cannot see someone else's task");
    const l = await SX.list({}); ok(!l.tasks.some(t => t.id === globalThis.__tid), "...or list it");
    const c = await SX.cancel(globalThis.__tid); ok(c.error === 'not_found', '...or cancel it');
  });
  await D.runAs(A, async () => { const m = await SX.voiceMetric([{ kind: 'turn', ms: 900 }, { kind: 'turn', ms: 1500 }, { kind: 'after_tool', ms: 2100, tool_ms: 700 }]); const s = await SX.voiceStats(); ok(m.n === 3 && s.device.turn.n >= 2, 'voice latency samples stored and summarised', JSON.stringify(s.device)); });
  await D.runAs(B, async () => { const s = await SX.voiceStats(); ok(!s.device.turn, 'voice metrics are per account'); });
  console.log(`${pass}/${pass + fail} passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
