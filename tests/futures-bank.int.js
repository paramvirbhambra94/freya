// Stage B against the local stack: Futures as an async task with real progress, the persistent session controller
// (dedupe, max 3 questions, loop detection, bounded retries, resume at slide), the Futures Bank (3 active enforced
// server-side + DB backstop, persisted-before-confirm, bank fields, no duplicate commitments, conflicts, archive frees
// a slot, exploring takes no slot), pathway monitoring, and Continuous Personal Intelligence consolidation. Isolation too.
const D = require('../api/_db'), SX = require('../api/_seamless'), F = require('../api/_futures'), FS = require('../api/_fsession'), C = require('../api/_consolidate');
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? ' :: ' + x : '')); } };
const A = { uid: 'a1500000-0000-4000-8000-0000000000a1', owner: false, role: 'tester', name: 'Isl on Tester', first: 'Isl' };
const B = { uid: 'a1500000-0000-4000-8000-0000000000a0', owner: false, role: 'tester', name: 'Isl off Tester', first: 'Isl' };
const route = (n, extra = {}) => ({ name: n, summary: n + ' summary', risk: 40, reward: 60, time_label: '6 months', months_to_result: 6, demands: ['10 hours a week'], hours_per_week: 10, savings_per_month: 200, p_success: 0.6, success_value: 100, fail_value: 10, volatility: 0.3, p_basis: 'basis', likely: 'l', upside: 'u', downside: n + ' could stall', say: 's', claims: [{ text: 'Assumes steady income', kind: 'assumption', confidence: 'medium', would_change: 'x', sources: [] }], ...extra });
let gens = 0, stepN = 0; const RUN = Date.now().toString(36);
F._setGen(async (parts, schema) => { gens++; const t = parts[0].text || ''; if (globalThis.__SLOWFULL && globalThis.__SLOWFULL-- > 0) throw new Error('timeout');
  if (/REAL clashes/.test(t)) return { conflicts: /Save for a house/.test(t) && /Travel/.test(t) ? [{ with: 'Save for a house deposit by 2028', issue: 'Both need the same £200 a month', suggestion: 'Split savings or stagger them' }] : [] };
  return { routes: [route('Route A'), route('Route B')], verdict: { route: 'Route A', why: 'Strongest on your data', steps: ['First step ' + RUN + ' ' + (++stepN), 'Second step ' + RUN + ' ' + stepN, 'Third step ' + RUN + ' ' + stepN], confidence: 'medium' }, defaults: { hours_per_week: 10, savings_per_month: 200, timeline_months: 12, risk_appetite: 50 }, metric: { label: 'Progress', unit: 'pts' }, scanned: [], narration: {}, missing: [] }; });
(async () => {
  const run = Date.now().toString(36);
  await D.runAs(A, async () => {
    // clean slate for this tester's Futures (test data only)
    await D.db('neuro_futures?saved=eq.true', { method: 'PATCH', body: { status: 'archived' } }).catch(() => {});
    await D.setProfile('futures_session', '');
    // ---- session controller
    let s = await FS.op({ op: 'begin', question: 'Should I retrain as a nurse ' + run });
    ok(s.session && !s.resumed, 'session begins');
    let a = await FS.op({ op: 'ask', questions: [{ q: 'How many hours a week can you give it?' }, { q: 'How many hours per week can you give it?' }, { q: 'What is your budget?' }] });
    ok(a.questions.length === 2, 'reworded duplicate question removed', JSON.stringify(a.questions));
    await FS.op({ op: 'answer', answers: [{ q: 'How many hours a week can you give it?', a: 'About 10' }] });
    a = await FS.op({ op: 'ask', questions: [{ q: 'how many hours a week could you give it' }, { q: 'Where do you live?' }, { q: 'Any savings?' }] });
    ok(a.questions.length === 1 && a.questions[0].q === 'Where do you live?', 'never re-asks; total capped at 3', JSON.stringify(a.questions));
    a = await FS.op({ op: 'ask', questions: [{ q: 'Anything else?' }] });
    ok(a.questions.length === 0 && a.build_now && a.loop_detected, 'cap reached -> build now, loop detected');
    const r1 = await FS.op({ op: 'begin', question: 'should i retrain as a nurse ' + run });
    ok(r1.resumed && r1.session.answers.length === 1, 'same decision resumes with answers kept');
    let f1 = await FS.op({ op: 'failed' }); let f2 = await FS.op({ op: 'failed' });
    ok(f1.retry === true && f2.retry === false && f2.session.stage === 'stalled', 'retries are bounded (2)');
    // ---- async build task with real progress
    const t = await SX.start({ kind: 'futures', args: { question: 'Should I retrain as a nurse ' + run, answers: [{ q: 'hours', a: '10' }] }, dedupe: 'fut-' + run });
    const t2 = await SX.start({ kind: 'futures', args: { question: 'x' }, dedupe: 'fut-' + run });
    ok(t2.id === t.id && t2.deduped, 'duplicate build request returns the same task');
    // full model times out -> the task hands over to the brief model in a fresh run (bounded), never fails outright
    globalThis.__SLOWFULL = 1;
    const tb = await SX.start({ kind: 'futures', args: { question: 'Should I move to Leeds ' + run }, dedupe: 'futb-' + run });
    const h1 = await SX.runTask(tb.id);
    ok(h1.status === 'queued' && /full_model_timeout/.test(h1.error || '') && /trying once more/.test((h1.progress || {}).step || ''), 'full-model timeout re-queues with real progress note', JSON.stringify([h1.status, h1.error, h1.progress]));
    const h2 = await SX.runTask(tb.id);
    ok(h2.status === 'done' && h2.result.routes.length === 2 && !h2.result.quick, 'second run uses the brief model and completes', h2.status);
    globalThis.__SLOWFULL = 0;
    const sw = await D.db(`neuro_tasks?select=id&kind=eq.futures&status=eq.queued`); 

    const done = await SX.runTask(t.id);
    ok(done.status === 'done' && done.result && done.result.ok && done.result.routes.length === 2 && done.result.id, 'futures task completes with a stored analysis', done.status + ' ' + (done.error || ''));
    const row = (await D.db(`neuro_tasks?select=progress&id=eq.${t.id}`))[0];
    ok(row.progress.pct === 100, 'progress finished at 100');
    await FS.op({ op: 'presenting', future_id: done.result.id, slides: 8 }); await FS.op({ op: 'slide', index: 4 });
    const g = await FS.op({ op: 'get' }); ok(g.session.stage === 'presenting' && g.session.slide === 4, 'resume point stored (slide 4)');
    const line = await FS.contextLine(); ok(/slide 4/.test(line), 'Freya context carries the resume point', line);
    // ---- Futures Bank
    const ids = [];
    for (const q of ['Save for a house deposit by 2028', 'Travel for six months next year', 'Learn Arabic properly', 'Start a side business']) {
      const r = await F.analyse({ question: q }); ids.push(r.id);
    }
    const bv0 = await F.bankView(); ok(bv0.active.length === 0 && bv0.free === 3, 'exploring (analyses) takes no slot');
    const s1 = await F.save({ id: ids[0] });
    ok(s1.ok && s1.saved && /added that to your Futures Bank/.test(s1.say), 'confirmation only after persistence', s1.say);
    const rec = (await D.db(`neuro_futures?select=bank,status,saved&id=eq.${ids[0]}`))[0];
    const bk = rec.bank || {};
    ok(rec.saved && rec.status === 'tracking' && ['objective', 'pathway', 'reasoning', 'assumptions', 'milestones', 'commitments', 'progress', 'risks', 'review_dates', 'observations', 'changes'].every(k => k in bk), 'bank record has every field');
    ok(bk.commitments.length === 3, '3 milestones became tracked commitments', JSON.stringify(bk.commitments));
    const again = await F.save({ id: ids[0] });
    const cs = await D.db(`neuro_commitments?select=id&source_ref=eq.future:${ids[0]}`);
    ok(again.already && cs.length === 3, 'saving twice: no duplicate, no duplicate commitments', cs.length);
    const s2 = await F.save({ id: ids[1] });
    ok(s2.ok && s2.conflicts.length === 1 && /£200/.test(s2.conflicts[0].issue), 'cross-future conflict detected', JSON.stringify(s2.conflicts));
    const s3 = await F.save({ id: ids[2] }); ok(s3.ok && s3.slots_used === 3, 'third future fills the bank');
    const s4 = await F.save({ id: ids[3] });
    ok(s4.ok === false && s4.bank_full && s4.active.length === 3 && /3 active/.test(s4.say), 'fourth refused server-side, with the choice to make', JSON.stringify(s4).slice(0, 160));
    let trig = false; try { await D.db(`neuro_futures?id=eq.${ids[3]}`, { method: 'PATCH', body: { saved: true, status: 'tracking' } }); } catch (e) { trig = /futures_bank_full/.test(e.message); }
    ok(trig, 'database backstop refuses a 4th active row');
    const ar = await F.archive({ id: ids[2], outcome: 'archived', note: 'Later' });
    const dropped = await D.db(`neuro_commitments?select=status&source_ref=eq.future:${ids[2]}`);
    ok(ar.ok && ar.slots_used === 2 && dropped.every(c => c.status === 'dropped'), 'archive to Vault frees a slot and drops its open steps');
    const st0 = (await D.db(`neuro_futures?select=result&id=eq.${ids[3]}`))[0].result.verdict.steps[0];
    const pre = await require('../api/_commit').add({ what: st0, source: 'voice' });
    const s5 = await F.save({ id: ids[3] }); ok(s5.ok && s5.saved, 'freed slot can be used');
    const same = await D.db(`neuro_commitments?select=id&what=eq.${encodeURIComponent(st0)}`);
    const b5 = (await D.db(`neuro_futures?select=bank&id=eq.${ids[3]}`))[0].bank;
    ok(same.length === 1 && b5.commitments.includes(pre.commitment.id), 'an identical existing commitment is linked, not duplicated', same.length + ' ' + JSON.stringify(b5.commitments));
    const bv = await F.bankView(); ok(bv.active.length === 3 && bv.vault.some(v => v.id === ids[2] && v.status === 'archived'), 'archived future kept in the Vault');
    // ---- monitoring
    const one = (await D.db(`neuro_commitments?select=id&source_ref=eq.future:${ids[0]}&order=id.asc`));
    await D.db(`neuro_commitments?id=eq.${one[0].id}`, { method: 'PATCH', body: { status: 'done' } });
    await D.db(`neuro_commitments?id=eq.${one[1].id}`, { method: 'PATCH', body: { status: 'missed' } });
    await D.db(`neuro_commitments?id=eq.${one[2].id}`, { method: 'PATCH', body: { due_at: new Date(Date.now() - 864e5).toISOString() } });
    const m = await F.monitor({ force: true });
    const mb = (await D.db(`neuro_futures?select=bank&id=eq.${ids[0]}`))[0].bank;
    ok(m.ok && mb.progress.done === 1 && mb.progress.missed === 1 && mb.progress.overdue === 1 && /2 of 3/.test(mb.attention || '') && mb.observations.length >= 1, 'monitoring: real progress, attention flag, observation', JSON.stringify(mb.progress) + ' ' + mb.attention);
    const bl = await F.bankLine(); ok(/1\/3 steps done/.test(bl) && /3\/3 slots/.test(bl), 'bank line for Freya', bl);
    // ---- consolidation
    for (const c of (await D.db(`neuro_commitments?select=id&source_ref=eq.future:${ids[1]}&order=id.asc&limit=2`))) await D.db(`neuro_commitments?id=eq.${c.id}`, { method: 'PATCH', body: { status: 'done', done_at: new Date().toISOString() } });
    await D.db('neuro_observations?source=eq.test-consolidate', { method: 'DELETE' }).catch(() => {});
    await D.db(`neuro_observations?text=like.${encodeURIComponent('Works best early in the morning *')}`, { method: 'DELETE' }).catch(() => {}); // leftovers from earlier runs
    for (let i = 0; i < 2; i++) await D.db('neuro_observations', { method: 'POST', body: { domain: 'routine', text: 'Works best early in the morning ' + run, confidence: i ? 'medium' : 'low', source: 'your conversations with Freya' } });
    const cr = await C.run({ force: true });
    const ob = await D.db(`neuro_observations?select=id,kind,seen,confidence&text=eq.${encodeURIComponent('Works best early in the morning ' + run)}`);
    ok(cr.ok && ob.length === 1 && ob[0].seen === 2 && ob[0].kind === 'statement' && ob[0].confidence === 'medium', 'duplicates merged with seen count, typed as their statement', JSON.stringify(ob));
    const pat = await D.db(`neuro_observations?select=text,evidence,kind&evidence=like.${encodeURIComponent('[followthrough]*')}`);
    ok(pat.length === 1 && pat[0].kind === 'pattern' && /\d+ kept, \d+ missed/.test(pat[0].evidence), 'follow-through pattern derived with evidence', JSON.stringify(pat));
    await C.run({ force: true });
    const pat2 = await D.db(`neuro_observations?select=id&evidence=like.${encodeURIComponent('[followthrough]*')}`);
    ok(pat2.length === 1, 'patterns update, never duplicate');
    const kl = await C.contextLine(); ok(/\[they said, medium, seen 2x/.test(kl) && /pattern \(inferred, tentative\)/.test(kl), 'typed knowledge for Freya', kl.slice(0, 200));
    const skip = await C.run(); ok(skip.skipped === 'done_today', 'scheduled run is once a day');
    globalThis.__ids = ids;
  });
  await D.runAs(B, async () => {
    const bv = await F.bankView(); ok(!bv.active.some(f => globalThis.__ids.includes(f.id)) && !bv.vault.some(f => globalThis.__ids.includes(f.id)), 'another user cannot see this Futures Bank');
    const sv = await F.save({ id: globalThis.__ids[0] }); ok(sv.ok === false, "another user cannot save someone else's future");
    const ss = await FS.op({ op: 'get' }); ok(!ss.session || !/nurse/.test(ss.session.question), 'sessions are per user');
  });
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
