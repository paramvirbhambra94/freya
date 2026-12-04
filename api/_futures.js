// FUTURES: the decision engine. He states a decision; Freya gathers what his own data says (every fact
// numbered and tagged with where it came from), asks the sharp questions the data can't answer, scans the possible routes,
// narrows to the strongest 3-5, and runs a seeded Monte Carlo on each (futures-model.js, same maths as the live sliders).
// Honesty rules enforced here, not just asked for: a "fact" must cite a real fact id from his data or it is downgraded
// to an assumption; missing data is stated; every "futures simulated" number is a count of runs actually done.
const { db, clip, isOwner, london, setProfile } = require('./_db');
const FM = require('../futures-model');
let gen = (...a) => require('./_sections').gen(...a);
const _setGen = g => { gen = g; };
const S = d => ({ type: 'STRING', description: d });
const N = d => ({ type: 'NUMBER', description: d });
const ARR = (items, d) => ({ type: 'ARRAY', items, description: d });
const OBJ = (properties, required) => ({ type: 'OBJECT', properties, required: required || Object.keys(properties) });
const EN = (vals, d) => ({ type: 'STRING', enum: vals, description: d });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RUNS = 2000;

const SOURCES = {
  bank: 'Your bank data', calendar: 'Your calendar', habits: 'Your habits', told: 'What you told Freya', learned: 'What Freya learned',
  sections: 'Your Life sections', decisions: 'Your past decisions', commitments: 'Your commitments', sleep: 'Your Sleep Focus nights', chats: 'Your recent chats with Freya', phone: 'Your phone use', plan: 'Your life plan', answers: 'Your answers just now', model: 'Bank replay (Monte Carlo)', general: 'General knowledge'
};
const ukDay = t => new Date(t).toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' });

// ---------------- his data, as numbered facts ----------------
async function gather() {
  const F = [], missing = [], used = {};
  const add = (source, text) => { if (!text) return; used[source] = (used[source] || 0) + 1; F.push({ id: 'F' + (F.length + 1), source, text: clip(String(text).replace(/\s+/g, ' ').trim(), 360) }); };
  let money = null;
  try {
    const { lifeState } = require('./_life');
    const s = await lifeState();
    if (s.habits && s.habits.length) add('habits', 'Habits: ' + s.habits.slice(0, 10).map(h => `${h.name} streak ${h.streak} days, ${h.last7}/7 last week`).join('; '));
    if (s.profile && s.profile.life_plan) add('plan', String(s.profile.life_plan).slice(0, 360));
  } catch (e) {}
  try {
    const M = require('./_money');
    if (isOwner() && M.configured()) {
      const d = await M.load(); const a = M.analyse(d); money = d;
      add('bank', `Balance across accounts £${Math.round(a.balances.total).toLocaleString('en-GB')}`);
      add('bank', `Usual month: income £${Math.round(a.usual.monthly_income)}, spending £${Math.round(a.usual.monthly_spend)}, net £${Math.round(a.usual.monthly_net)}`);
      if (a.usual.by_category && a.usual.by_category.length) add('bank', 'Biggest spending categories: ' + a.usual.by_category.slice(0, 6).map(c => `${c.category} £${Math.round(c.monthly)}/mo`).join(', '));
      if ((a.upcoming || []).length) add('bank', 'Bills coming up: ' + a.upcoming.slice(0, 5).map(u => `${u.name} £${Math.round(u.amount)}`).join(', '));
      if (a.goal) add('bank', 'Savings goal: ' + a.goal.label);
      const last = d.txs.length ? d.txs[d.txs.length - 1].date : null;
      if (last && (Date.parse(london().date) - Date.parse(last)) > 3 * 864e5) missing.push(`Bank feed is stale (latest transaction ${last}), so money figures may be out of date`);
    } else missing.push(isOwner() ? 'No bank connection, so money routes use your answers and general knowledge only' : 'Bank data is not connected on this account');
  } catch (e) { missing.push('Bank data could not be read just now'); }
  try {
    const evs = await db(`calendar_events?select=summary,start_at&busy=eq.true&start_at=gte.${new Date().toISOString()}&start_at=lt.${new Date(Date.now() + 14 * 864e5).toISOString()}&order=start_at.asc&limit=40`);
    if (evs.length) add('calendar', `${evs.length} busy commitments in the next 14 days, e.g. ` + evs.slice(0, 6).map(e => `${ukDay(e.start_at)} ${e.summary}`).join('; '));
    else missing.push('No calendar data for the next two weeks');
  } catch (e) { missing.push('No calendar connected'); }
  try { const mems = await db('memories?select=category,content&order=created_at.desc&limit=24'); mems.forEach(m => add('told', `[${m.category}] ${m.content}`)); if (!mems.length) missing.push('Freya has no saved memories about you yet'); } catch (e) {}
  try { const obs = await db('neuro_observations?select=text,confidence&status=neq.dismissed&order=created_at.desc&limit=10'); obs.forEach(o => add('learned', `${o.text} (${o.confidence} confidence)`)); } catch (e) {}
  try {
    const secs = await db('sections?select=key,status,config&status=eq.ready');
    secs.forEach(s => { const c = s.config || {}; if (c.headline || (c.goals || []).length) add('sections', `${s.key}: ${c.headline || ''}${(c.goals || []).length ? ' Goals: ' + c.goals.slice(0, 3).map(g => g.title + (g.target ? ' (' + g.target + ')' : '')).join('; ') : ''}`); });
    const ins = await db('section_insights?select=section,text,created_at&order=created_at.desc&limit=8');
    ins.forEach(i => add('sections', `${i.section} insight (${ukDay(i.created_at)}): ${i.text}`));
  } catch (e) {}
  try {
    const past = await db('neuro_futures?select=id,question,result,chosen,outcome,created_at&order=created_at.desc&limit=8');
    past.forEach(p => { const v = p.result && (p.result.verdict ? p.result.verdict.route : p.result.recommended); add('decisions', `${ukDay(p.created_at)} weighed "${clip(p.question, 120)}"${v ? '; Freya backed ' + v : ''}${p.chosen ? '; you chose ' + p.chosen : ''}${p.outcome ? '; outcome: ' + clip(p.outcome, 120) : ''}`); });
    const ck = await db('neuro_future_checkins?select=status,note,created_at&order=created_at.desc&limit=8').catch(() => []);
    ck.forEach(c => add('decisions', `Check-in ${ukDay(c.created_at)}: ${c.status}${c.note ? ' — ' + clip(c.note, 120) : ''}`));
  } catch (e) {}
  // Connected life: commitments kept vs slipped, sleep, recent conversations, phone use (owner's Android only).
  try {
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const cm = await db(`neuro_commitments?select=status,what,due_at&created_at=gte.${since}&limit=200`);
    if (cm.length) { const n = k => cm.filter(c => c.status === k).length; add('commitments', `Last 30 days: ${cm.length} commitments, ${n('done')} done, ${n('missed')} missed, ${n('open')} still open`); }
  } catch (e) {}
  try { const sl = await require('./_neuro').sleepLine(); if (sl) add('sleep', 'Latest night: ' + sl); } catch (e) {}
  try {
    const cs = await db('convo_sessions?select=summary,last_at&summary=not.is.null&order=last_at.desc&limit=3');
    cs.forEach(c => add('chats', `${ukDay(c.last_at)}: ${clip(c.summary, 300)}`));
  } catch (e) {}
  try {
    const PH = require('./_phone'); const v = isOwner() ? await PH.view() : null;
    if (v && v.avg_min != null) add('phone', `Phone: about ${Math.round(v.avg_min)} min a day${v.late_min != null ? ', ' + v.late_min + ' min late at night' : ''}`);
  } catch (e) {}
  return { facts: F, missing, used, money };
}

// ---------------- Freya opens: what she already knows, and what she'd suggest exploring ----------------
// Deterministic (no model call), so it is instant and never fails. Names come from the signed-in account.
async function opener() {
  const { current } = require('./_db'); const c = current() || {}; const first = c.first || 'there';
  const g = await gather();
  const due = await dueSummary().catch(() => []);
  const u = g.used, sug = [];
  if (due.length) sug.push(`how "${clip(due[0].chosen || due[0].question, 60)}" is going`);
  if (u.bank) sug.push('a money decision');
  if (u.commitments || u.calendar) sug.push('fitting a new goal around your week');
  if (u.sleep || u.habits) sug.push('a health or routine change');
  if (u.sections) sug.push('your next Life goal');
  if (sug.length < 3) sug.push('a career or business move', 'a big personal decision');
  const known = Object.keys(u).filter(k => k !== 'model').map(k => (SOURCES[k] || k).replace(/^Your /, ''));
  const thin = g.facts.length < 3;
  const line = (due.length ? `Hi ${first}. Before anything new: "${clip(due[0].chosen || due[0].question, 70)}" is due a check-in. ` : `Hi ${first}. `) +
    (thin ? "I don't know much about you yet, so I'll ask a few quick questions as we go. " : `I've got your ${known.slice(0, 3).join(', ')} to work from. `) +
    `What's the decision on your mind? We could look at ${sug.slice(0, 2).join(', or ')}.`;
  return { ok: true, first, line, suggestions: sug.slice(0, 3), known, facts: g.facts.length, thin, due: due.length };
}

// ---------------- step 1: the sharp questions ----------------
const CLARIFY = OBJ({
  framing: S('the decision restated in one line'),
  questions: ARR(OBJ({ q: S('one sharp question, spoken style, under 20 words'), why: S('what it changes in the analysis, under 15 words') }), '1-3 questions the data below cannot answer, most decisive first'),
  known: ARR(S('a relevant thing his data already tells us, citing it like "F3"'), '0-4')
});
async function clarify(b) {
  const question = clip(String(b.question || ''), 600).trim();
  if (question.length < 6) return { ok: false, error: 'Tell Freya the decision you are weighing.' };
  const g = await gather();
  const thin = g.facts.length < 3;
  const fallbackQs = [{ q: 'Where are you with this right now?', why: 'Sets the starting point' }, { q: 'How much time could you realistically give it each week?', why: 'Sets the effort each route can use' }, { q: 'What would success look like, and by when?', why: 'Sets the outcome and timeline' }];
  let r = null;
  for (let i = 0; i < 2 && !(r && Array.isArray(r.questions)); i++) r = await gen([{ text: (thin ? `HIS DATA IS THIN, so ask 3 questions that give you a starting point, effort available and what success means. ` : '') + `You are Freya, a sharp strategist. Before modelling this decision, ask only what HIS DATA cannot answer and what would genuinely change the answer (money runway, hours available, timeline, what success means, what he can't lose). 1-3 questions, never more. Don't ask what the data already shows.\nDECISION: ${question}\nHIS DATA (numbered facts):\n${g.facts.map(f => `${f.id} [${f.source}] ${f.text}`).join('\n') || '(none)'}\nMISSING: ${g.missing.join('; ') || 'nothing notable'}` }], CLARIFY, { timeout: 20000, temperature: 0.4 }).catch(() => null);
  r = r && typeof r === 'object' ? r : {};
  let qs = (Array.isArray(r.questions) ? r.questions : []).filter(x => x && typeof x.q === 'string' && x.q.trim()).slice(0, 3).map(x => ({ q: clip(x.q, 200), why: clip(x.why, 120) }));
  if (!qs.length || (thin && qs.length < 2)) qs = qs.concat(fallbackQs.filter(f => !qs.some(x => x.q === f.q))).slice(0, 3);
  return { ok: true, question, framing: clip(r.framing, 300) || question, questions: qs, known: (Array.isArray(r.known) ? r.known : []).filter(k => typeof k === 'string').slice(0, 4), facts: g.facts.length, thin, missing: g.missing };
}

// ---------------- step 2: scan, narrow, model ----------------
const CLAIM = OBJ({
  text: S('one claim, plain English'),
  kind: EN(['fact', 'assumption', 'opinion', 'general'], 'fact = straight from HIS DATA (must cite ids); assumption = believed but not shown by his data; opinion = your judgement; general = general knowledge/research, not about him'),
  sources: ARR(S('fact id such as F3'), 'ids from HIS DATA backing it; empty unless kind is fact'),
  confidence: EN(['low', 'medium', 'high']),
  would_change: S('what evidence would change this, short')
});
const ANALYSIS = OBJ({
  framing: S('the decision in one line'),
  metric: OBJ({ label: S('ONE outcome every route is measured on over the timeline, e.g. "Money position after 12 months" or "Fitness score (0-100)"'), unit: EN(['£', 'pts', '%', 'kg', 'h', 'x'], 'unit of the metric') }),
  scanned: ARR(OBJ({ name: S('possible route'), kept: { type: 'BOOLEAN' }, reason: S('why kept or dropped, under 14 words') }), '8-12 possibilities considered, including the 3-5 kept routes and the do-nothing route'),
  routes: ARR(OBJ({
    name: S('short route name, matches a kept scanned item'), summary: S('what he would actually do, 1-2 sentences'),
    risk: N('0-100 downside risk'), reward: N('0-100 upside'), time_label: S('how long until it pays off, e.g. "6-9 months"'), months_to_result: N('months until the outcome lands'),
    demands: ARR(S('what it demands from him (time, money, nerve, skills)'), '2-4'),
    hours_per_week: N('hours a week it needs from him (0 if none)'), savings_per_month: N('£ a month it needs him to put in (0 if none)'),
    p_success: N('0-1 chance it works for HIM if he gives what it needs, honest'), p_basis: S('what that chance rests on: a typical base rate for people in his position, his own track record in the data (cite the fact id), or a plain assumption; under 25 words'), success_value: N('metric value if it works'), fail_value: N('metric value if it does not'), volatility: N('0-1 how noisy the outcome is'),
    likely: S('the likely outcome in one line'), upside: S('best realistic case'), downside: S('worst realistic case'),
    say: S('what Freya says aloud on this route slide, 2-3 spoken sentences, no numbers lists'),
    claims: ARR(CLAIM, '3-5 claims behind this route')
  }), '3-5 strongest routes, genuinely different, including doing nothing if it is a real contender'),
  defaults: OBJ({ hours_per_week: N('hours/week he can realistically give now'), savings_per_month: N('£/month he can realistically put aside now (0 if unknown)'), timeline_months: N('timeline he is thinking in, months'), risk_appetite: N('0-100 from what he said; 50 if unknown') }),
  verdict: OBJ({ route: S('the strongest route on the available evidence, exact name (never call it guaranteed)'), why: S('why, 2-3 sentences citing his evidence'), steps: ARR(S('first concrete step'), 'exactly 3, in order'), would_change: S('what would make another route win'), confidence: EN(['low', 'medium', 'high']) }),
  missing: ARR(S('data that would sharpen this but is not available'), '0-4'),
  reality_check: S('if what he hopes for looks unrealistic against HIS data (time, money, track record), say so plainly in one or two sentences with the numbers; otherwise an empty string'),
  narration: OBJ({ scan: S('spoken: what you scanned, 2 sentences'), narrowing: S('spoken: why these routes survived, 2 sentences'), comparison: S('spoken: how they compare, 2 sentences'), evidence: S('spoken: what is fact vs assumption, 2 sentences'), levers: S('spoken: which lever matters most, 1-2 sentences'), verdict: S('spoken verdict, 2-3 sentences') })
});
const n = (v, d, a, b) => { v = typeof v === 'number' && isFinite(v) ? v : isFinite(+v) && v !== '' && v != null ? +v : d; return Math.min(b, Math.max(a, v)); };
// Enforce the honesty rules on whatever the model returned.
function validate(r, facts) {
  const A = x => Array.isArray(x) ? x : []; r = r && typeof r === 'object' ? r : {};
  const byId = Object.fromEntries(facts.map(f => [f.id, f]));
  const routes = A(r.routes).filter(x => x && x.name).slice(0, 5).map(x => ({
    name: clip(x.name, 80), summary: clip(x.summary, 400), risk: Math.round(n(x.risk, 50, 0, 100)), reward: Math.round(n(x.reward, 50, 0, 100)),
    time_label: clip(x.time_label, 40), months_to_result: n(x.months_to_result, 6, 0.25, 120), demands: A(x.demands).slice(0, 4).map(d => clip(d, 160)),
    hours_per_week: n(x.hours_per_week, 0, 0, 80), savings_per_month: n(x.savings_per_month, 0, 0, 100000),
    p_success: n(x.p_success > 1 ? x.p_success / 100 : x.p_success, 0.5, 0.01, 0.99), success_value: n(x.success_value, 0, -1e9, 1e9), fail_value: n(x.fail_value, 0, -1e9, 1e9), volatility: n(x.volatility, 0.3, 0, 1),
    p_basis: clip(x.p_basis, 200), likely: clip(x.likely, 240), upside: clip(x.upside, 240), downside: clip(x.downside, 240), say: clip(x.say, 600),
    claims: A(x.claims).slice(0, 6).map(c => {
      const ids = [...new Set(A(c.sources).map(s => String(s).trim().toUpperCase()).filter(s => byId[s]))];
      let kind = ['fact', 'assumption', 'opinion', 'general'].includes(c.kind) ? c.kind : 'assumption', note = null;
      if (kind === 'fact' && !ids.length) { kind = 'assumption'; note = 'Not backed by your data, so shown as an assumption.'; }
      const ev = kind === 'fact' ? ids.map(id => ({ id, source: byId[id].source, label: SOURCES[byId[id].source] || byId[id].source, text: byId[id].text })) : [];
      return { text: clip(c.text, 300), kind, confidence: ['low', 'medium', 'high'].includes(c.confidence) ? c.confidence : 'medium', would_change: clip(c.would_change, 200), evidence: ev, sources: kind === 'general' ? [SOURCES.general] : [...new Set(ev.map(e => e.label))], note };
    })
  }));
  const names = routes.map(x => x.name);
  const scanned = A(r.scanned).slice(0, 14).map(s => ({ name: clip(s.name, 80), kept: names.includes(s.name) || !!s.kept && names.some(nm => nm.toLowerCase() === String(s.name).toLowerCase()), reason: clip(s.reason, 140) }));
  for (const nm of names) if (!scanned.some(s => s.name === nm)) scanned.push({ name: nm, kept: true, reason: 'One of the strongest routes' });
  const d = r.defaults || {};
  const defaults = FM.normLevers({ hours_per_week: n(d.hours_per_week, 10, 0, 60), savings_per_month: n(d.savings_per_month, 0, 0, 3000), timeline_months: n(d.timeline_months, 12, 1, 60), risk_appetite: n(d.risk_appetite, 50, 0, 100) });
  const v = r.verdict || {};
  const verdict = { route: names.includes(v.route) ? v.route : null, why: clip(v.why, 600), steps: A(v.steps).slice(0, 3).map(s => clip(s, 200)), would_change: clip(v.would_change, 300), confidence: ['low', 'medium', 'high'].includes(v.confidence) ? v.confidence : 'medium' };
  const metric = { label: clip((r.metric || {}).label || 'Outcome', 80), unit: ['£', 'pts', '%', 'kg', 'h', 'x'].includes((r.metric || {}).unit) ? r.metric.unit : 'pts' };
  const nar = r.narration || {};
  return { reality_check: clip(r.reality_check, 400), framing: clip(r.framing, 300), metric, scanned, routes, defaults, verdict, missing: A(r.missing).slice(0, 4).map(m => clip(m, 200)), narration: Object.fromEntries(['scan', 'narrowing', 'comparison', 'evidence', 'levers', 'verdict'].map(k => [k, clip(nar[k], 600)])) };
}
// Which of his levers actually move the strongest route? Re-run the same Monte Carlo with each lever pushed down
// and up (a quarter of its range) and rank by swing in the share of runs that succeed. Pure maths, no model.
function sensitivity(rt, levers, defaults, seedText) {
  if (!rt) return [];
  const runs = 600, seed = FM.hash(seedText + '|sens'), base = FM.simulate([rt], levers, { runs, defaults, seed }).routes[0];
  const out = FM.LEVERS.map(L => {
    const step = Math.round((L.max - L.min) / 4 / L.step) * L.step, lo = { ...levers, [L.key]: Math.max(L.min, levers[L.key] - step) }, hi = { ...levers, [L.key]: Math.min(L.max, levers[L.key] + step) };
    const a = FM.simulate([rt], FM.normLevers(lo, defaults), { runs, defaults, seed }).routes[0], b = FM.simulate([rt], FM.normLevers(hi, defaults), { runs, defaults, seed }).routes[0];
    return { key: L.key, label: L.label, unit: L.unit, from: lo[L.key], to: hi[L.key], p_low: a.p_success, p_high: b.p_success, p_base: base.p_success, swing: Math.round(Math.abs(b.p_success - a.p_success) * 10) / 10 };
  }).filter(x => x.swing >= 1).sort((x, y) => y.swing - x.swing);
  return out.slice(0, 3);
}
// Bank replay: can he actually afford what each route asks him to put in? (owner with bank data only)
function bankChecks(money, routes, timeline) {
  if (!money) return { runs: 0, checks: [] };
  const M = require('./_money'); let runs = 0; const checks = [];
  const months = [3, 6, 12, 24].reduce((a, m) => Math.abs(m - timeline) < Math.abs(a - timeline) ? m : a, 6);
  for (const rt of routes) {
    if (!(rt.savings_per_month > 0)) continue;
    const sim = M.simulate(money, { months, runs: 2000, monthly_change: -rt.savings_per_month, label: rt.name });
    if (sim.error) continue; runs += sim.runs;
    checks.push({ route: rt.name, runs: sim.runs, months, p_never_below_zero: sim.p_never_below_zero, end_median: sim.end_balance.median, text: `Replaying your real months ${sim.runs.toLocaleString('en-GB')} times: putting £${Math.round(rt.savings_per_month)}/month into this for ${months} months keeps you above £0 in ${sim.p_never_below_zero}% of futures (median end balance £${Math.round(sim.end_balance.median).toLocaleString('en-GB')}).` });
  }
  return { runs, checks };
}
const analysisPrompt = (question, facts, missing) => `You are Freya's FUTURES engine. Look across the possible futures for this decision, scan 8-12 possibilities, drop the weak ones with a reason, keep the 3-5 strongest and model each honestly. This is scenario modelling, not prediction.
RULES: Never present a simulated outcome as a prediction or guarantee; say "on the evidence" and give ranges, not false precision. If his expectations look unrealistic against his data, say so plainly. In "missing", name the information that would most change the answer, and in the verdict "why" name the 1-2 variables the outcome is most sensitive to. A claim of kind "fact" MUST cite the fact ids (F1, F2…) from HIS DATA that show it; if you can't cite one it is an assumption. Opinions are your judgement and must be labelled opinion. General knowledge/research is "general". Never invent numbers about him. Pick ONE outcome metric all routes share so they can be compared (prefer £ when money is central). p_success is the chance it works for HIM if he gives what the route needs; be realistic, not flattering. Include doing nothing when it is a real contender. Be direct if a route is a bad idea. No investment/trading advice or financial products; finance stays read-only.
DECISION: ${question}
HIS DATA (numbered facts):
${facts.map(f => `${f.id} [${SOURCES[f.source] || f.source}] ${f.text}`).join('\n') || '(none)'}
NOT AVAILABLE: ${missing.join('; ') || 'nothing notable'}`;
const BRIEF = '\nCOMPACT MODE (speed matters: he is waiting): Exactly 3 routes, 2 claims each, 4-5 scanned items. Every text field is ONE short plain sentence (at most 20 words); narration lines at most 25 words; lists at most 3 items. Same honesty rules; no padding.';
// Last resort when the engine is unreachable: three honest, qualitative routes built only from his own words. No numbers.
function quickRead(question, answers, facts) {
  const heard = answers.map(a => a.a).filter(Boolean).slice(0, 3), own = facts.filter(f => f.source !== 'general').slice(0, 3).map(f => f.id);
  const said = heard.length ? ` You told me: ${heard.map(h => '"' + clip(h, 90) + '"').join('; ')}.` : '';
  const claim = (text, kind) => ({ text, kind, confidence: 'low', would_change: 'More of your own numbers on time and money', sources: kind === 'fact' ? own.slice(0, 1) : [] });
  const R = (name, summary, risk, reward, time_label, likely, upside, downside, say) => ({ name, summary, risk, reward, time_label, months_to_result: 6, demands: ['Time each week', 'A clear first step'], likely, upside, downside, say, claims: [claim(own.length ? 'This uses what your data and answers already show.' : 'This rests on what you told me.', own.length ? 'fact' : 'assumption'), claim(summary, 'assumption')] });
  const routes = [
    R('Steady build', 'Take it slowly: set the groundwork first and commit once the basics are in place.', 25, 50, '9-18 months', 'Slower, but the least stress and the fewest surprises.', 'You arrive ready, with room to spare.', 'It can drift if you never set a date.', 'The steady route puts the groundwork first. Slower, but calm, and the fewest surprises.' + said),
    R('Balanced plan', 'Set a target date with checkpoints, and adjust at each one.', 45, 70, '6-12 months', 'Real progress with room to adjust as things change.', 'You hit the date with the essentials covered.', 'A slip at one checkpoint pushes the rest back.', 'The balanced route sets a date with checkpoints, so you move with purpose and still have room to adjust.'),
    R('Fast track', 'Commit now and move quickly, accepting more pressure along the way.', 70, 85, '3-6 months', 'Fastest, but it asks the most of you right now.', 'You get there soonest.', 'Pressure on money and time, with little slack.', 'The fast route commits now. Quickest, but it asks the most of you and leaves little slack.')
  ];
  return { framing: question, metric: { label: 'How ready you are', unit: 'pts' }, scanned: routes.map(r => ({ name: r.name, kept: true, reason: 'A genuinely different pace' })).concat([{ name: 'Do nothing for now', kept: false, reason: 'You said you want this, so standing still is not a real option' }]), routes, defaults: {},
    verdict: { route: 'Balanced plan', why: 'On what you have told me so far, a date with checkpoints gives you momentum without betting everything at once.' + said, steps: ['Pick a target date you would be happy with', 'Write down the three things that must be in place before it', 'Check in with Freya each month and adjust'], would_change: 'Firm numbers on your time and money could favour the steady or the fast route.', confidence: 'low' },
    missing: ['A fuller engine run with your numbers'], reality_check: '', narration: { scan: 'I looked at the main ways this could go, by pace.', narrowing: 'Three paces survived: steady, balanced and fast.', comparison: 'Steady is safest, fast is quickest, balanced sits between.', evidence: 'This is a quick read from what you told me, so it is qualitative.', levers: 'Your time and money each month matter most.', verdict: 'On what you have told me, the balanced plan is the strongest start.' } };
}
async function engine(question, g, answers, opt = {}) {
  const t0 = Date.now(), errs = [], budget = opt.budget || 110000, deadline = t0 + budget; // a 60s function must finish inside its budget
  const run = (extra, o) => gen([{ text: analysisPrompt(question, g.facts, g.missing) + extra }], ANALYSIS, { models: ['gemini-flash-latest', 'gemini-flash-lite-latest'], temperature: 0.4, deadline, ...o })
    .then(raw => { const v = validate(raw && typeof raw === 'object' ? raw : {}, g.facts); if (!v.routes.length) throw new Error('no_routes'); return v; })
    .catch(e => { errs.push(String(e.message || e).slice(0, 120)); return null; });
  // phase 'full' (first task attempt): the full model gets the whole budget; if it cannot finish, the task is re-queued
  // and phase 'brief' (next attempt, a fresh 60s function) runs the brief model; only then a quick read. Synchronous
  // callers (no phase) try both inside one budget.
  const phase = opt.phase || 'both';
  let v = null, quick = false;
  // 'slim' = the compact analysis as the first try (fits one 60s run: ~40s measured on production); full stays for 'both'
  if (phase === 'slim') v = await run(BRIEF, { timeout: Math.max(15000, Math.min(52000, budget - 2000)), reason: 'low', maxTokens: 8000 });
  else if (phase !== 'brief') v = await run('', { timeout: Math.max(15000, Math.min(52000, phase === 'full' ? budget - 2000 : budget - 13000)), reason: 'low', maxTokens: 16000 });
  if (!v && (phase === 'full' || phase === 'slim')) return { v: null, quick: false, errs, ms: Date.now() - t0 };
  const left = deadline - Date.now();
  // reserve: the first provider may not use the whole window, so the second (Gemini flash) still gets a real attempt
  if (!v && left > 12000) v = await run(BRIEF, { timeout: Math.min(phase === 'brief' ? 50000 : 30000, left - 2000), reason: 'low', maxTokens: 8000, reserve: left > 40000 ? 18000 : 0 });
  // No generic stand-in routes when the engine fails (4 Dec): the caller retries or reports the failure honestly.
  return { v, quick, errs, ms: Date.now() - t0 };
}
async function analyse(b, progress, task) {
  const T0 = Date.now(), step = async (s, pct) => progress ? progress({ step: s, pct }) : true;
  const question = clip(String(b.question || ''), 600).trim();
  if (question.length < 6) return { ok: false, error: 'Tell Freya the decision you are weighing.' };
  const answers = (Array.isArray(b.answers) ? b.answers : []).slice(0, 4).map(a => ({ q: clip(a && a.q, 200), a: clip(a && a.a, 400) })).filter(a => a.a.trim());
  if (await step('Reading what your own data says', 8) === false) return { ok: false, cancelled: true };
  const g = await gather();
  if (await step(`Found ${g.facts.length} facts from your data; modelling the routes`, 25) === false) return { ok: false, cancelled: true };
  answers.forEach(a => g.facts.push({ id: 'F' + (g.facts.length + 1), source: 'answers', text: clip(`${a.q} → ${a.a}`, 360) }));
  // The engine NEVER sends him back to questions (that was the loop): full analysis, then a brief one, then a quick read
  // built only from what he and his data said. Every path ends in a presentation.
  const phase = task ? ((task.attempts || 0) < 1 ? 'slim' : 'brief') : 'both'; // task row as claimed: attempts before this run
  const final = !task || (task.attempts || 0) >= 2; // the task runner allows 3 attempts: slim, brief, brief
  const { v, quick, errs } = await engine(question, g, answers, { budget: 54000 - (Date.now() - T0), phase });
  if (!v) { // full model ran out of time: hand over to the brief model in a fresh run (real, bounded retry)
    if (errs.length) console.warn('futures engine (full):', errs.join(' | '));
    await step('The analysis needed longer; trying once more', 55);
    if (final) { setProfile('futures_last_error', JSON.stringify({ at: new Date().toISOString(), errs, final: true })).catch(() => {}); throw Object.assign(new Error('engine_timeout'), { permanent: true }); }
    throw new Error(phase === 'slim' ? 'full_model_timeout' : 'brief_model_timeout');
  }
  if (await step(`Simulating ${v.routes.length} routes`, 80) === false) return { ok: false, cancelled: true };
  if (errs.length) { console.warn('futures engine:', errs.join(' | ')); setProfile('futures_last_error', JSON.stringify({ at: new Date().toISOString(), errs, quick })).catch(() => {}); }
  // Enough of HIS evidence for numbers? Facts from his own data (not general knowledge) plus his answers.
  const own = g.facts.filter(f => f.source !== 'general').length;
  const numeric = answers.filter(a => /\d/.test(a.a)).length;
  const qualitative = quick || own + numeric < 3;
  const levers = FM.normLevers(b.levers, v.defaults);
  const sim = FM.simulate(v.routes, levers, { runs: RUNS, defaults: v.defaults, seed: FM.hash(question) });
  const bank = bankChecks(g.money, v.routes, levers.timeline_months);
  for (const c of bank.checks) { const rt = v.routes.find(x => x.name === c.route); if (rt) rt.claims.unshift({ text: c.text, kind: 'fact', confidence: 'high', would_change: 'A change in your income or regular spending', evidence: [{ id: 'MC', source: 'model', label: SOURCES.model, text: `${c.runs} replays of your own bank history over ${c.months} months` }], sources: [SOURCES.bank, SOURCES.model], note: null }); }
  if (!v.verdict.route) v.verdict.route = sim.winner;
  const key_variables = qualitative ? [] : sensitivity(v.routes.find(x => x.name === v.verdict.route), levers, v.defaults, question);
  if (qualitative) v.routes.forEach(x => { x.p_basis = ''; x.claims = x.claims.filter(c => !/\d+(\.\d+)?\s*%/.test(c.text) || c.kind === 'fact'); });
  const result = {
    key_variables, qualitative, quick, evidence_level: qualitative ? 'early' : own + numeric < 7 ? 'solid' : 'deep',
    v: 2, question, ...v, answers, facts: g.facts.filter(f => usedIds(v).has(f.id)), facts_considered: g.facts.length, sources_used: Object.keys(g.used).map(k => SOURCES[k] || k), missing: [...new Set(v.missing.concat(g.missing))].slice(0, 6),
    sim: { runs_total: sim.runs_total, runs_per_route: sim.runs_per_route, winner: sim.winner, levers: sim.levers }, bank_runs: bank.runs,
    simulated_futures: qualitative ? 0 : sim.runs_total + bank.runs, scanned_count: v.scanned.length, model_agrees: sim.winner === v.verdict.route,
    disclaimer: quick ? 'Quick read built from what you told me and your data: the full engine did not answer in time, so no chances or figures are shown. Ask again later for the full simulation.' : qualitative ? 'Qualitative scenario analysis: there is not enough of your own data yet for reliable numbers, so no chances or figures are shown.' : 'Scenario modelling from your data and stated assumptions, not a prediction. Every count shown is runs actually simulated.'
  };
  const row = await db('neuro_futures', { method: 'POST', prefer: 'return=representation', body: { question, result, levers } }).catch(() => null);
  return { ok: true, id: row && row[0] && row[0].id, created_at: row && row[0] && row[0].created_at, ...result };
}
function usedIds(v) { const s = new Set(); v.routes.forEach(r => r.claims.forEach(c => c.evidence.forEach(e => s.add(e.id)))); return s; }

// ---------------- save, track, history ----------------
function predicted(result, levers, route) {
  const rts = (result.routes || []).filter(r => r.p_success != null);
  if (!rts.length) return null;
  const sim = FM.simulate(rts, levers || result.levers || (result.sim || {}).levers, { runs: RUNS, defaults: result.defaults, seed: FM.hash(result.question) });
  const r = sim.routes.find(x => x.name === route) || sim.routes.find(x => x.name === sim.winner);
  return r ? { route: r.name, p_success: r.p_success, p10: Math.round(r.p10), p50: Math.round(r.p50), p90: Math.round(r.p90), unit: (result.metric || {}).unit, metric: (result.metric || {}).label, months: sim.levers.timeline_months } : null;
}
const MAX_ACTIVE = 3;
const activeRows = () => db('neuro_futures?select=id,question,chosen,bank,result,created_at&saved=eq.true&status=eq.tracking&order=created_at.asc&limit=10');
const bankName = r => clip((r.bank && r.bank.objective) || r.question, 120);
// The Futures Bank record: what is being worked towards and how, kept alongside the analysis it came from.
function bankOf(row, route, pred, next) {
  const res = row.result || {}, rt = (res.routes || []).find(x => x.name === route) || {}, vd = res.verdict || {};
  const steps = route === vd.route ? (vd.steps || []) : [];
  return {
    objective: clip(row.question, 300), pathway: route, reasoning: clip(route === vd.route ? vd.why : rt.summary, 600),
    assumptions: (rt.claims || []).filter(c => c.kind === 'assumption').map(c => clip(c.text, 200)).slice(0, 5),
    milestones: steps.map((t, i) => ({ text: clip(t, 200), due_hint: ['in 3 days', 'next week', 'in 2 weeks'][i] })),
    commitments: [], risks: [rt.downside, ...(rt.demands || [])].filter(Boolean).map(x => clip(x, 200)).slice(0, 4),
    review_dates: [next], observations: [], changes: [{ at: new Date().toISOString(), what: `Added to the Futures Bank on the route "${route}"` }],
    progress: { done: 0, total: steps.length, missed: 0, overdue: 0, pct: 0 }, prediction: pred || null, conflicts: []
  };
}
const CONFLICT = OBJ({ conflicts: ARR(OBJ({ with: S('the exact objective of the OTHER future it clashes with'), issue: S('the concrete clash: shared money, time, location or a contradiction, max 30 words'), suggestion: S('one practical way to reconcile them, max 25 words') })) });
async function conflicts(newBank, others) {
  if (!others.length) return [];
  const txt = others.map((o, i) => `${i + 1}. ${bankName(o)} - route: ${o.chosen || ''}; needs: ${((o.bank && o.bank.risks) || []).join('; ')}`).join('\n');
  try {
    const r = await gen([{ text: `A person is working towards several futures at once. Find REAL clashes only (competing for the same money, the same hours, incompatible locations or timelines, or one undermining the other). If there is no real clash, return an empty list. Do not invent numbers.\n\nNEW: ${newBank.objective} - route: ${newBank.pathway}; demands: ${newBank.risks.join('; ')}\n\nALREADY ACTIVE:\n${txt}` }], CONFLICT, { timeout: 15000, maxTokens: 700, temperature: 0.2 });
    return ((r && r.conflicts) || []).filter(c => c && c.issue && others.some(o => bankName(o) === c.with || String(c.with).toLowerCase().includes(String(bankName(o)).toLowerCase().slice(0, 25)))).slice(0, 3).map(c => ({ with: clip(c.with, 120), issue: clip(c.issue, 240), suggestion: clip(c.suggestion, 200) }));
  } catch (e) { return []; }
}
async function save(b) {
  if (!UUID.test(String(b.id))) return { ok: false, error: 'Unknown future' };
  const row = (await db(`neuro_futures?select=id,question,result,levers,saved,status,chosen,bank&id=eq.${b.id}`))[0];
  if (!row) return { ok: false, error: 'Unknown future' };
  // Saving twice is harmless: no second copy, no duplicate commitments.
  if (row.saved && row.status === 'tracking') return { ok: true, saved: true, already: true, chosen: row.chosen, bank: row.bank, say: `That one is already in your Futures Bank.` };
  const active = (await activeRows()).filter(r => r.id !== row.id);
  if (active.length >= MAX_ACTIVE) return { ok: false, bank_full: true, max: MAX_ACTIVE, active: active.map(r => ({ id: r.id, objective: bankName(r), route: r.chosen })), say: `Your Futures Bank already holds ${MAX_ACTIVE} active futures. To add this one, one of them needs to be completed or archived to the Vault first. Which would you like to move?` };
  const levers = b.levers ? FM.normLevers(b.levers, row.result.defaults) : row.levers;
  const route = b.chosen ? clip(String(b.chosen), 120) : (row.result.verdict && row.result.verdict.route) || null;
  const pred = predicted(row.result, levers, route);
  const next = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const bank = bankOf(row, route, pred, next);
  try { await db(`neuro_futures?id=eq.${b.id}`, { method: 'PATCH', body: { saved: true, levers, chosen: route, status: 'tracking', next_checkin: next, prediction: pred, bank } }); }
  catch (e) { if (/futures_bank_full/.test(e.message)) return { ok: false, bank_full: true, max: MAX_ACTIVE, active: active.map(r => ({ id: r.id, objective: bankName(r), route: r.chosen })), say: `Your Futures Bank is full (${MAX_ACTIVE} active). Which one should move to the Vault?` }; throw e; }
  // Route -> execution: milestones become tracked commitments linked back to this future (never duplicated).
  const have = await db(`neuro_commitments?select=id,what&source_ref=eq.future:${b.id}`).catch(() => []);
  const made = [], ids = have.map(h => h.id);
  for (const m of bank.milestones) {
    if (have.some(h => h.what.toLowerCase() === m.text.toLowerCase())) continue;
    const open = await db(`neuro_commitments?select=id&status=eq.open&what=ilike.${encodeURIComponent(m.text.replace(/[*%,()]/g, ' '))}&limit=1`).catch(() => []);
    if (open[0]) { if (!ids.includes(open[0].id)) ids.push(open[0].id); continue; } // already committed elsewhere: link it
    const r = await require('./_commit').add({ what: m.text, when: m.due_hint, source: 'manual', source_ref: 'future:' + b.id, quote: `Futures: ${route}` }).catch(() => null);
    // an identical commitment that already exists (from another future or a chat) is linked, never duplicated
    if (r && r.ok && r.commitment) { if (!ids.includes(r.commitment.id)) ids.push(r.commitment.id); if (!r.duplicate) made.push(r.confirm || m.text); }
  }
  bank.commitments = ids; bank.progress.total = ids.length || bank.progress.total;
  bank.conflicts = await conflicts(bank, active);
  await db(`neuro_futures?id=eq.${b.id}`, { method: 'PATCH', body: { bank } }).catch(() => {});
  return { ok: true, saved: true, chosen: route, next_checkin: next, prediction: pred, commitments: made, slots_used: active.length + 1, max: MAX_ACTIVE, conflicts: bank.conflicts,
    say: `Okay, I've added that to your Futures Bank. We'll work towards this together.` };
}
// Completed, abandoned or replaced futures move to the Vault (kept, never deleted), freeing a slot.
const ARCHIVE = ['achieved', 'abandoned', 'archived'];
async function archive(b) {
  if (!UUID.test(String(b.id))) return { ok: false, error: 'Unknown future' };
  const row = (await db(`neuro_futures?select=id,bank,status,question&id=eq.${b.id}&saved=eq.true`))[0];
  if (!row) return { ok: false, error: 'Unknown future' };
  const status = ARCHIVE.includes(b.outcome) ? b.outcome : 'archived';
  const bank = row.bank || { objective: row.question, changes: [] };
  bank.changes = (bank.changes || []).concat({ at: new Date().toISOString(), what: `Moved to the Vault (${status})${b.note ? ': ' + clip(b.note, 200) : ''}` });
  await db(`neuro_futures?id=eq.${row.id}`, { method: 'PATCH', body: { status, next_checkin: null, bank, outcome: clip(`${status}${b.note ? ' - ' + b.note : ''}`, 300) } });
  await db(`neuro_commitments?source_ref=eq.future:${row.id}&status=eq.open`, { method: 'PATCH', body: { status: 'dropped', updated_at: new Date().toISOString() } }).catch(() => {});
  return { ok: true, archived: true, status, slots_used: (await activeRows()).length, max: MAX_ACTIVE };
}
// Your Futures: the active bank (max 3) with live progress, and what has moved to the Vault.
async function bankView() {
  const rows = await db('neuro_futures?select=id,question,chosen,status,bank,next_checkin,prediction,created_at,outcome&saved=eq.true&order=created_at.desc&limit=40');
  const ids = rows.map(r => r.id);
  const linked = [...new Set(rows.flatMap(r => (r.bank && r.bank.commitments) || []).filter(Number.isInteger))];
  const cs = ids.length ? await db(`neuro_commitments?select=id,what,status,due_at,source_ref&or=(source_ref.in.(${ids.map(i => 'future:' + i).join(',')})${linked.length ? ',id.in.(' + linked.join(',') + ')' : ''})`).catch(() => []) : [];
  const shape = r => { const ln = (r.bank && r.bank.commitments) || []; const mine = cs.filter(c => c.source_ref === 'future:' + r.id || ln.includes(c.id)); const bk = r.bank || { objective: r.question, pathway: r.chosen };
    return { id: r.id, status: r.status, objective: bk.objective || r.question, pathway: bk.pathway || r.chosen, reasoning: bk.reasoning || '', assumptions: bk.assumptions || [], milestones: bk.milestones || [], risks: bk.risks || [], review_dates: bk.review_dates || [], observations: (bk.observations || []).slice(-5), changes: (bk.changes || []).slice(-8), conflicts: bk.conflicts || [], attention: bk.attention || null,
      progress: bk.progress || null, next_checkin: r.next_checkin, prediction: r.prediction, created_at: r.created_at, outcome: r.outcome, commitments: mine.map(c => ({ id: c.id, what: c.what, status: c.status, due_at: c.due_at })) }; };
  const active = rows.filter(r => r.status === 'tracking').map(shape), vault = rows.filter(r => r.status !== 'tracking').map(shape);
  return { ok: true, max: MAX_ACTIVE, active, vault, free: Math.max(0, MAX_ACTIVE - active.length) };
}
// Ongoing pathway monitoring (cron, once a day per user): real progress from the linked commitments, an observation
// when something changes, and an "attention" flag Freya raises gently. No AI, no guessing.
async function monitor({ force } = {}) {
  const today = london().date, p = await require('./_db').getProfile();
  if (!force && p.futures_monitored_on === today) return { skipped: true };
  const rows = await activeRows(); let changed = 0;
  for (const r of rows) {
    const bk = r.bank || bankOf({ ...r, result: r.result || {} }, r.chosen, null, null);
    const ln = (bk.commitments || []).filter(Number.isInteger);
    const cs = await db(`neuro_commitments?select=status,due_at&or=(source_ref.eq.future:${r.id}${ln.length ? ',id.in.(' + ln.join(',') + ')' : ''})`).catch(() => []);
    const now = Date.now(), done = cs.filter(c => c.status === 'done').length, missed = cs.filter(c => c.status === 'missed').length;
    const overdue = cs.filter(c => c.status === 'open' && c.due_at && Date.parse(c.due_at) < now).length;
    const prog = { done, total: cs.length, missed, overdue, pct: cs.length ? Math.round(100 * done / cs.length) : 0 };
    const before = JSON.stringify(bk.progress || {});
    bk.progress = prog;
    bk.attention = missed + overdue >= 2 ? `${missed + overdue} of ${cs.length} steps missed or overdue` : missed + overdue === 1 ? 'One step has slipped' : null;
    if (before !== JSON.stringify(prog)) { bk.observations = (bk.observations || []).concat({ at: new Date().toISOString(), text: `${done} of ${cs.length} steps done${missed ? ', ' + missed + ' missed' : ''}${overdue ? ', ' + overdue + ' overdue' : ''}` }).slice(-20); changed++; }
    await db(`neuro_futures?id=eq.${r.id}`, { method: 'PATCH', body: { bank: bk } }).catch(() => {});
  }
  await setProfile('futures_monitored_on', today);
  return { ok: true, active: rows.length, changed };
}
async function bankLine() {
  const rows = await activeRows().catch(() => []);
  if (!rows.length) return '';
  return rows.map(r => { const b = r.bank || {}, pg = b.progress || {}; return `"${bankName(r)}" via ${r.chosen || '?'}: ${pg.total ? pg.done + '/' + pg.total + ' steps done' : 'just started'}${b.attention ? ' - ' + b.attention : ''}${(b.conflicts || []).length ? ' - possible clash with ' + b.conflicts[0].with : ''}`; }).join('; ') + ` (${rows.length}/${MAX_ACTIVE} slots)`;
}
const CK = ['ahead', 'on_track', 'behind', 'off_track', 'abandoned', 'achieved'];
async function checkin(b) {
  if (!UUID.test(String(b.id))) return { ok: false, error: 'Unknown future' };
  const status = String(b.status || '');
  if (!CK.includes(status)) return { ok: false, error: 'Say whether you are ahead, on track, behind, off track, achieved or abandoned.' };
  const row = (await db(`neuro_futures?select=id,result,prediction,created_at,chosen&id=eq.${b.id}`))[0];
  if (!row) return { ok: false, error: 'Unknown future' };
  const actual = b.actual_value === '' || b.actual_value == null || !isFinite(+b.actual_value) ? null : +b.actual_value;
  const pred = row.prediction || null;
  const weeks = Math.max(0, Math.round((Date.now() - Date.parse(row.created_at)) / (7 * 864e5)));
  // Predicted vs actual: where on the predicted range he is (only when he gives a number in the metric's unit).
  let vs = null;
  if (pred && actual != null) vs = { actual, p10: pred.p10, p50: pred.p50, p90: pred.p90, position: actual < pred.p10 ? 'below the range' : actual > pred.p90 ? 'above the range' : actual >= pred.p50 ? 'upper half of the range' : 'lower half of the range' };
  await db('neuro_future_checkins', { method: 'POST', body: { future_id: row.id, status, actual_value: actual, note: clip(b.note, 600) || null, predicted: pred, weeks } });
  const done = ['achieved', 'abandoned'].includes(status);
  try { const fr = (await db(`neuro_futures?select=bank&id=eq.${row.id}`))[0]; if (fr && fr.bank) { fr.bank.changes = (fr.bank.changes || []).concat({ at: new Date().toISOString(), what: `Check-in: ${status.replace('_', ' ')}${b.note ? ' - ' + clip(b.note, 160) : ''}` }).slice(-30); if (!done) fr.bank.review_dates = (fr.bank.review_dates || []).concat(new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)).slice(-12); await db(`neuro_futures?id=eq.${row.id}`, { method: 'PATCH', body: { bank: fr.bank } }); } } catch (e) {}
  await db(`neuro_futures?id=eq.${row.id}`, { method: 'PATCH', body: { status: done ? status : 'tracking', next_checkin: done ? null : new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), outcome: clip(`${status.replace('_', ' ')}${actual != null ? ' at ' + actual : ''}${b.note ? ': ' + b.note : ''}`, 600) } });
  return { ok: true, status, weeks, vs, next_checkin: done ? null : new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) };
}
async function list() {
  const rows = await db('neuro_futures?select=id,question,result,chosen,outcome,created_at,saved,status,next_checkin,prediction&order=created_at.desc&limit=30');
  const ck = await db('neuro_future_checkins?select=future_id,status,actual_value,note,created_at,weeks,predicted&order=created_at.desc&limit=200').catch(() => []);
  const today = london().date;
  const items = rows.map(r => ({ id: r.id, question: r.question, created_at: r.created_at, v: r.result && r.result.v || 1, verdict: r.result && (r.result.verdict ? r.result.verdict.route : r.result.recommended) || null, chosen: r.chosen, saved: !!r.saved, status: r.status || null, next_checkin: r.next_checkin, due: !!(r.saved && r.next_checkin && r.next_checkin <= today && r.status === 'tracking'), prediction: r.prediction || null, simulated: r.result && r.result.simulated_futures || 0, checkins: ck.filter(c => c.future_id === r.id).slice(0, 8) }));
  const lifetime = rows.reduce((s, r) => s + (+(r.result && r.result.simulated_futures) || 0), 0);
  return { items, due: items.filter(i => i.due).length, lifetime_simulated: lifetime };
}
async function get(id) {
  if (!UUID.test(String(id))) return { ok: false, error: 'Unknown future' };
  const r = (await db(`neuro_futures?select=id,question,result,chosen,outcome,created_at,saved,status,next_checkin,prediction,levers&id=eq.${id}`))[0];
  if (!r) return { ok: false, error: 'Unknown future' };
  const ck = await db(`neuro_future_checkins?select=status,actual_value,note,created_at,weeks,predicted&future_id=eq.${id}&order=created_at.desc`).catch(() => []);
  return { ok: true, id: r.id, created_at: r.created_at, chosen: r.chosen, saved: !!r.saved, status: r.status, next_checkin: r.next_checkin, prediction: r.prediction, levers: r.levers, checkins: ck, ...r.result };
}
async function remove(id) {
  if (!UUID.test(String(id))) return { ok: false };
  await db(`neuro_futures?id=eq.${id}`, { method: 'DELETE' }); return { ok: true };
}
// For Freya's context and the Home card: futures he is tracking whose check-in is due.
async function dueSummary() {
  const today = london().date;
  const rows = await db(`neuro_futures?select=id,question,chosen,next_checkin,prediction&saved=eq.true&status=eq.tracking&next_checkin=lte.${today}&order=next_checkin.asc&limit=5`).catch(() => []);
  return rows;
}
// Real-model probe (public health check, throttled): runs the exact analysis prompt + schema on a synthetic case
// (no user data, nothing saved) and reports what happened, so a failing engine is visible.
async function probe() {
  const T0 = Date.now(), g = await gather(); const facts0 = g.facts.length;
  const answers = [{ q: 'Where are you with this right now?', a: 'It is just an idea, nothing started yet' }, { q: 'How much can you put aside?', a: 'About 1,000 a month from December' }];
  answers.forEach(a => g.facts.push({ id: 'F' + (g.facts.length + 1), source: 'answers', text: `${a.q} → ${a.a}` }));
  // the same path a real background build takes: full model in one 60s run, then (if needed) the brief model in a fresh one
  const Q = 'Plan to marry my partner abroad around August 2027 while working full time';
  let r = await engine(Q, g, answers, { budget: 54000 - (Date.now() - T0), phase: 'slim' }), phases = [{ phase: 'slim', ok: !!r.v, ms: r.ms }];
  if (!r.v) { const r2 = await engine(Q, g, answers, { budget: 52000, phase: 'brief' }); phases.push({ phase: 'brief', ok: !r2.quick, ms: r2.ms }); r = { ...r2, errs: r.errs.concat(r2.errs), ms: r.ms + r2.ms }; }
  return { provider: require('./_ai').provider(), facts: facts0, phases, ok: r.v.routes.length > 0, routes: r.v.routes.length, quick: r.quick, ms: r.ms, errors: r.errs };
}
module.exports = { quickRead, probe, opener, sensitivity, gather, clarify, analyse, validate, save, checkin, list, get, remove, dueSummary, predicted, SOURCES, CK, _setGen, archive, bankView, monitor, bankLine, MAX_ACTIVE, conflicts };
require('./_seamless').register('futures', (args, progress, t) => analyse(args, progress, t));
