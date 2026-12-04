// FUTURES: shared Monte Carlo model, honesty enforcement, save/track/check-in, token mode. Run: node --test tests/
process.env.SUPABASE_SECRET_KEY = 'sb_secret_test'; process.env.GEMINI_API_KEY = 'test'; process.env.LUNCHFLOW_API_KEY = '';
const test = require('node:test'), assert = require('node:assert');
const { makeMock } = require('./pgmock');
const mock = makeMock(); global.fetch = mock;
const { als, ownerCtx } = require('../api/_db');
als.enterWith(ownerCtx());
const FM = require('../futures-model');
const F = require('../api/_futures');
const T = mock.tables;
const reset = () => { for (const k of Object.keys(T)) delete T[k]; T.profile = []; T.habits = []; T.habit_logs = []; };

const ROUTES = [
  { name: 'Freelance on the side', hours_per_week: 12, savings_per_month: 0, p_success: 0.55, success_value: 9000, fail_value: -500, volatility: 0.4, months_to_result: 9 },
  { name: 'Quit and go full time', hours_per_week: 45, savings_per_month: 800, p_success: 0.35, success_value: 30000, fail_value: -12000, volatility: 0.6, months_to_result: 12 },
  { name: 'Stay put', hours_per_week: 0, savings_per_month: 0, p_success: 0.9, success_value: 0, fail_value: -1000, volatility: 0.1, months_to_result: 1 }
];
const LV = { hours_per_week: 15, savings_per_month: 300, timeline_months: 12, risk_appetite: 50 };

test('model: deterministic for a seed, counts every run, ranks a winner', () => {
  const a = FM.simulate(ROUTES, LV, { runs: 2000, seed: 42 }), b = FM.simulate(ROUTES, LV, { runs: 2000, seed: 42 });
  assert.deepEqual(a, b);
  assert.equal(a.runs_total, 6000); assert.equal(a.runs_per_route, 2000);
  assert.equal(a.routes.reduce((s, r) => s + r.runs, 0), a.runs_total);
  assert.ok(a.routes.some(r => r.name === a.winner));
  for (const r of a.routes) { assert.ok(r.p10 <= r.p50 && r.p50 <= r.p90, r.name); assert.ok(r.p_success >= 0 && r.p_success <= 100); assert.equal(r.hist.reduce((s, x) => s + x, 0) > 0, true); }
});
test('model: levers move outcomes the right way', () => {
  const lo = FM.simulate(ROUTES, { ...LV, hours_per_week: 2 }, { runs: 3000, seed: 7 }), hi = FM.simulate(ROUTES, { ...LV, hours_per_week: 50 }, { runs: 3000, seed: 7 });
  const q = s => s.routes.find(r => r.name === 'Quit and go full time');
  assert.ok(q(hi).p_success > q(lo).p_success, 'more hours, better odds for the hours-hungry route');
  const short = FM.simulate(ROUTES, { ...LV, timeline_months: 3 }, { runs: 3000, seed: 7 });
  assert.ok(q(short).p_success < FM.simulate(ROUTES, { ...LV, timeline_months: 24 }, { runs: 3000, seed: 7 }).routes.find(r => r.name === 'Quit and go full time').p_success, 'too-short timeline lowers odds');
  const n = FM.normLevers({ hours_per_week: 999, savings_per_month: -5, timeline_months: 'x', risk_appetite: 50 }, { timeline_months: 9 });
  assert.equal(n.hours_per_week, 60); assert.equal(n.savings_per_month, 0); assert.equal(n.timeline_months, 9);
  const ex = FM.explain(lo, hi, '£'); assert.equal(typeof ex, 'string'); assert.ok(ex.length > 10);
  assert.equal(FM.fmt(-1463, '£'), '−£1,463');
});

const FAKE = facts => ({
  framing: 'Go freelance or stay?', metric: { label: 'Money position after 12 months', unit: '£' },
  scanned: [{ name: 'Freelance on the side', kept: true, reason: 'low risk' }, { name: 'Quit and go full time', kept: true, reason: 'big upside' }, { name: 'Stay put', kept: true, reason: 'baseline' }, { name: 'Crypto', kept: false, reason: 'gambling' }],
  routes: ROUTES.map((r, i) => ({ ...r, risk: 30 + i * 20, reward: 60, time_label: '6-9 months', demands: ['Evenings'], likely: 'ok', upside: 'up', downside: 'down', say: 'Spoken.', claims: [
    { text: 'He sleeps 6h', kind: 'fact', sources: [facts[0] || 'F99'], confidence: 'high', would_change: 'x' },
    { text: 'Clients will pay £400/day', kind: 'fact', sources: ['F404'], confidence: 'medium', would_change: 'a quote' },
    { text: 'I think this suits him', kind: 'opinion', sources: [], confidence: 'medium', would_change: 'y' }] })),
  defaults: { hours_per_week: 10, savings_per_month: 200, timeline_months: 12, risk_appetite: 40 },
  verdict: { route: 'Freelance on the side', why: 'Because.', steps: ['Ask two past colleagues for work', 'Set a day rate', 'Block Tuesday evenings'], would_change: 'Savings', confidence: 'medium' },
  missing: ['Client pipeline'], narration: { scan: 's', narrowing: 'n', comparison: 'c', evidence: 'e', levers: 'l', verdict: 'v' }
});

test('analyse: fake facts are downgraded, real ones carry evidence, runs are real, saved to his rows', async () => {
  reset(); T.neuro_facts = [];
  let prompt = '';
  F._setGen(async (parts, schema) => { prompt = parts[0].text; return schema.properties.routes ? FAKE((prompt.match(/\bF\d+\b/g) || [])) : { framing: 'x', questions: [{ q: 'How many hours a week?', why: 'x' }], known: [] }; });
  const r = await F.analyse({ question: 'Should I go freelance?', answers: [{ q: 'Hours?', a: '15 a week' }, { q: 'Saved?', a: '£3,000' }, { q: 'Day rate?', a: '£250' }] });
  assert.equal(r.ok, true); assert.equal(r.v, 2); assert.ok(r.id); assert.equal(r.qualitative, false);
  assert.match(prompt, /F\d+ \[Your answers just now\] Hours\? → 15 a week/);
  const claims = r.routes.flatMap(x => x.claims);
  const bogus = claims.filter(c => /£400\/day/.test(c.text));
  assert.ok(bogus.every(c => c.kind === 'assumption' && c.note), 'uncited fact becomes an assumption');
  const real = claims.filter(c => c.kind === 'fact'); assert.ok(real.length > 0);
  assert.ok(real.every(c => c.evidence.length && c.evidence.every(e => e.text && e.label)), 'every fact shows its evidence');
  assert.equal(r.simulated_futures, r.sim.runs_total + r.bank_runs); assert.equal(r.sim.runs_total, 2000 * 3);
  assert.ok(r.missing.includes('Client pipeline'));
  assert.equal(T.neuro_futures.length, 1); assert.ok(T.neuro_futures[0].levers);
  require('fs').writeFileSync('/tmp/futures-fixture.json', JSON.stringify(r));
  const L = await F.list(); assert.equal(L.lifetime_simulated, r.simulated_futures); assert.equal(L.items[0].v, 2);
  F._setGen(async () => ({ routes: [] }));
  const nq = T.neuro_futures.length; let qe = null; try { await F.analyse({ question: 'Should I go freelance?' }); } catch (e) { qe = e; }
  assert.ok(qe && qe.message === 'engine_timeout' && qe.permanent, 'empty engine -> an honest failure, never stand-in routes'); assert.equal(T.neuro_futures.length, nq, 'nothing saved');
});
test('thin data: qualitative result, no chances, no counted runs, no invented % claims', async () => {
  const n0 = (T.neuro_futures || []).length;
  F._setGen(async (parts, schema) => { if (!schema.properties.routes) return { framing: 'x', questions: [], known: [] }; const f = FAKE([]); f.routes[0].claims.push({ text: 'You have a 70% chance of landing clients', kind: 'opinion', sources: [], confidence: 'low', would_change: 'x' }); f.routes[0].p_basis = '55% because'; return f; });
  const r = await F.analyse({ question: 'Should I start a podcast?', answers: [] });
  assert.equal(r.ok, true); assert.equal(r.qualitative, true); assert.equal(r.evidence_level, 'early');
  assert.equal(r.simulated_futures, 0, 'qualitative futures add nothing to the lifetime counter');
  assert.deepEqual(r.key_variables, []);
  assert.match(r.disclaimer, /Qualitative/);
  const claims = r.routes.flatMap(x => x.claims);
  assert.ok(!claims.some(c => c.kind !== 'fact' && /\d+\s*%/.test(c.text)), 'no invented percentages');
  assert.ok(r.routes.every(x => !x.p_basis));
  assert.equal(T.neuro_futures.length, n0 + 1);
  const L = await F.list(); assert.equal(L.lifetime_simulated, T.neuro_futures.reduce((s, x) => s + ((x.result || {}).simulated_futures || 0), 0), 'counter = sum of genuinely stored runs');
});
test('REGRESSION prod loop: a failing engine never sends him back to questions and never invents generic routes', async () => {
  const n0 = T.neuro_futures.length; let calls = 0; const opts = [];
  F._setGen(async (parts, schema, o) => { calls++; opts.push(o); if (calls === 1) throw new Error('timeout'); return 'not json'; });
  let err = null; try { await F.analyse({ question: 'Should I learn piano?', answers: [{ q: 'Where are you with this right now?', a: 'Just an idea' }] }); } catch (e) { err = e; }
  assert.ok(err && err.message === 'engine_timeout', 'reported as a failure (the UI offers Try again; answers are kept)');
  assert.equal(calls, 2, 'full then brief'); assert.ok(opts[0].maxTokens >= 12000, 'room for the whole analysis');
  assert.equal(T.neuro_futures.length, n0, 'no stand-in result saved');
  // task phases: slim then brief hand over (retryable); only the third attempt gives up
  calls = 0; F._setGen(async () => { calls++; throw new Error('timeout'); });
  for (const [att, msg, perm] of [[0, 'full_model_timeout', undefined], [1, 'brief_model_timeout', undefined], [2, 'engine_timeout', true]]) {
    let e2 = null; try { await F.analyse({ question: 'Should I learn piano?' }, null, { attempts: att }); } catch (e) { e2 = e; }
    assert.equal(e2 && e2.message, msg); assert.equal(e2.permanent, perm);
  }
  calls = 0; F._setGen(async (parts, schema) => { calls++; return calls === 1 ? { routes: null, scanned: 5 } : FAKE([]); });
  const ok2 = await F.analyse({ question: 'Should I learn piano?', answers: [] }); assert.equal(ok2.ok, true, 'malformed first answer recovered on retry');
  F._setGen(async () => { throw new Error('down'); });
  const c = await F.clarify({ question: 'Should I learn piano?' });
  assert.equal(c.ok, true); assert.ok(c.questions.length >= 1, 'clarify falls back to sensible questions');
});
test('save + weekly check-in: prediction stored, actual compared to the range, schedule advances', async () => {
  const id = T.neuro_futures[0].id;
  const s = await F.save({ id, chosen: 'Freelance on the side', levers: LV });
  assert.equal(s.ok, true); assert.equal(s.prediction.route, 'Freelance on the side');
  assert.equal(s.commitments.length, 3, 'route becomes three tracked steps');
  const cm = (T.neuro_commitments || []).filter(c => c.source_ref === 'future:' + id); assert.equal(cm.length, 3); assert.ok(cm.every(c => c.due_at && c.status !== 'done')); assert.ok(s.prediction.p10 <= s.prediction.p90);
  const row = T.neuro_futures[0]; assert.equal(row.saved, true); assert.equal(row.status, 'tracking'); assert.ok(row.next_checkin > new Date().toISOString().slice(0, 10));
  row.next_checkin = '2020-01-01';
  assert.equal((await F.dueSummary()).length, 1);
  assert.equal((await F.list()).due, 1);
  assert.equal((await F.checkin({ id, status: 'great' })).ok, false);
  const c = await F.checkin({ id, status: 'behind', actual_value: s.prediction.p10 - 1, note: 'slow month' });
  assert.equal(c.ok, true); assert.equal(c.vs.position, 'below the range');
  assert.equal(T.neuro_future_checkins.length, 1); assert.equal(T.neuro_future_checkins[0].status, 'behind');
  assert.equal((await F.dueSummary()).length, 0, 'next check-in pushed a week out');
  const g = await F.get(id); assert.equal(g.checkins.length, 1); assert.equal(g.saved, true);
  await F.checkin({ id, status: 'achieved' }); assert.equal(T.neuro_futures[0].status, 'achieved'); assert.equal(T.neuro_futures[0].next_checkin, null);
  assert.equal((await F.save({ id: 'nope' })).ok, false); assert.equal((await F.get('1; drop')).ok, false);
});
test('token: futures mode has its own persona and tool set', () => {
  const tk = require('../api/token');
  const names = tk.FUTURES_TOOLS.map(t => t.name).sort();
  assert.deepEqual(names, ['futures_bank', 'futures_build', 'futures_checkin', 'futures_history', 'futures_lever', 'futures_prepare', 'futures_save', 'futures_slide']);
  const lever = tk.FUTURES_TOOLS.find(t => t.name === 'futures_lever');
  assert.deepEqual(lever.parameters.properties.lever.enum.slice().sort(), FM.LEVERS.map(l => l.key).sort());
  const p = tk.futuresPersona({ name: 'Param', futuresDue: [{ question: 'Freelance?', chosen: 'Side' }] }, 'Should I move?');
  assert.match(p, /futures_slide/); assert.match(p, /Should I move\?/); assert.match(p, /Freelance\?/);
});

test('opener: greets by the account name, no model call, thin flag, suggestions', async () => {
  reset(); T.neuro_facts = []; let called = false; F._setGen(async () => { called = true; return {}; });
  const o = await F.opener();
  assert.equal(o.ok, true); assert.equal(called, false); assert.equal(o.thin, true);
  assert.match(o.line, /^Hi /); assert.match(o.line, /decision/); assert.ok(o.suggestions.length >= 2);
});
