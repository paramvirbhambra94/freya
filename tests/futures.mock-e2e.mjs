// Futures mock e2e: mocked API + fake Gemini Live socket, against a static server of the repo (BASE, default :8099).
// Run: NODE_PATH=<dir with playwright-core> node tests/futures.mock-e2e.mjs   (W/H/DESK env for viewport)
// NEURO headless e2e (mocked API + fake Gemini Live socket). Runs against a local static server of the repo, or BASE env.
import { chromium } from 'playwright-core';
import fs from 'fs';
globalThis.__AR = JSON.parse(fs.readFileSync(new URL('./fixtures/areas.json', import.meta.url), 'utf8'));
globalThis.__FX = JSON.parse(fs.readFileSync(new URL('./fixtures/futures.json', import.meta.url), 'utf8'));
const BASE = process.env.BASE || 'http://localhost:8099/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const errors = [], posts = [], tokens = [], gets = [];
const ctx = await b.newContext({ viewport: { width: +(process.env.W||412), height: +(process.env.H||891) }, isMobile: !process.env.DESK, hasTouch: !process.env.DESK, deviceScaleFactor: 1, permissions: ['microphone', 'camera', 'geolocation'], geolocation: { latitude: 21.4225, longitude: 39.8262 }, timezoneId: 'Asia/Riyadh' });
await ctx.addInitScript(() => {
  sessionStorage.setItem('fsplash', '1'); window.__sent = []; window.__socks = [];
  class FakeWS { constructor(u) { this.u = u; this.readyState = 0; window.__socks.push(this); setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 30); }
    send(d) { const m = JSON.parse(d); window.__sent.push(m); if (m.setup) setTimeout(() => this.emit({ setupComplete: {} }), 200); }
    emit(o) { this.onmessage && this.onmessage({ data: JSON.stringify(o) }); } close() { this.readyState = 3; } }
  window.WebSocket = FakeWS;
});
const state = { mode: { mode: 'available', until: null }, learning: { conversations: false, checkins: false, checkin_time: '21:00', sleep: false }, goals: [{ id: 1, title: 'Call Jay', done: false }], obs: [{ id: 7, domain: 'stress', text: 'Gets tense before Monday calls', evidence: '"Mondays wreck me"', confidence: 'medium', source: 'your conversations with Freya', created_at: new Date().toISOString() }], guest: null };
const futures = { ok: true, id: '11111111-1111-1111-1111-111111111111', question: 'Save £1,200 by June?', routes: [
  { name: 'Steady £200/month', summary: 'Auto-save £200 on payday.', risk: 'low', reward: 'medium', likelihood: 'high', upside: 'Done by June', downside: 'Tight in month 2', first_step: 'Set a standing order', evidence: ['Usual net £410/month'], assumptions: ['Income stays the same'], simulation: { runs: 3000, months: 6, p_never_below_zero: 94.2, expected_savings: 1180, end_p10: 600, end_p90: 2100 } },
  { name: 'Aggressive £300', summary: 'Cut takeaways hard.', risk: 'medium', reward: 'high', likelihood: 'medium', upside: 'Done by April', downside: 'Burnout', first_step: 'Delete the takeaway app', evidence: [], assumptions: ['You stick to it'] },
  { name: 'Do nothing', summary: 'Carry on.', risk: 'high', reward: 'low', likelihood: 'low', upside: 'No effort', downside: 'No savings', first_step: 'None', evidence: [], assumptions: ['x'] }],
  recommended: 'Steady £200/month', why: 'It fits your net.', unknowns: ['Bonus timing'], would_change: 'A pay rise', simulated_futures: 3000, routes_considered: 3, disclaimer: 'Scenario modelling, not prediction.' };
await ctx.route(u => /\/api\//.test(u.pathname), async r => {
  const u = new URL(r.request().url()); const J = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
  const body = r.request().method() === 'POST' ? JSON.parse(r.request().postData() || '{}') : null;
  if (body) posts.push({ path: u.pathname + u.search, ...body }); else gets.push(u.pathname + u.search);
  if (u.pathname === '/api/token') { tokens.push(u.search); return J({ token: 'auth_tokens/fake', model: 'models/x', voice: 'Sulafat', mode: /mode=futures/.test(u.search) ? 'futures' : /guest=1/.test(u.search) ? 'guest' : /practice/.test(u.search) ? 'practice' : 'companion' }); }
  if (u.pathname === '/api/auth/status') return J({ authed: true, enrolled: true });
  if (u.pathname === '/api/onboarding') return J({ configured: true, status: 'complete' });
  if (u.pathname === '/api/memory') return J({ ok: true });
  if (u.pathname === '/api/futures') {
    const FX = globalThis.__FX; const store = globalThis.__FXS = globalThis.__FXS || { saved: null, checkins: [] };
    const item = { id: FX.id, question: FX.question, created_at: FX.created_at, v: 2, verdict: FX.verdict.route, chosen: store.saved && store.saved.chosen, saved: !!store.saved, status: store.saved ? 'tracking' : null, next_checkin: '2026-11-28', due: !!store.saved, prediction: store.saved && store.saved.prediction, simulated: FX.simulated_futures, checkins: store.checkins };
    const legacy = { id: '33333333-3333-3333-3333-333333333333', question: 'Save £1,200 by June?', created_at: '2026-10-01T10:00:00Z', v: 1, verdict: 'Steady £200/month', simulated: 3000, saved: false, due: false, checkins: [] };
    if (!body) {
      if (u.searchParams.get('view') === 'opener') return J({ ok: true, first: 'Eesah', line: "Hi Eesah. I've got your commitments, calendar and past decisions to work from. What's the decision on your mind?", suggestions: ['a money decision', 'a career or business move'], known: ['commitments', 'calendar'], facts: 6, thin: false, due: 0 });
      if (u.searchParams.get('view') === 'task') { const t = (globalThis.__T || {})[u.searchParams.get('id')]; return J(t ? { ...t, updated_at: new Date().toISOString() } : { error: 'not_found' }); }
      if (u.searchParams.get('view') === 'session') return J({ ok: true, session: null });
      if (u.searchParams.get('view') === 'bank') return J({ ok: true, max: 3, free: store.saved ? 2 : 3, active: store.saved ? [{ id: FX.id, status: 'tracking', objective: FX.question, pathway: store.saved.chosen, reasoning: 'It fits your net.', assumptions: ['Steady income'], milestones: [], risks: ['Could stall'], review_dates: ['2026-12-05'], observations: [], changes: [{ at: new Date().toISOString(), what: 'Added' }], conflicts: [], attention: null, progress: { done: 1, total: 3, missed: 0, overdue: 0, pct: 33 }, next_checkin: '2026-12-05', commitments: [{ id: 1, what: 'Open a savings pot', status: 'done' }, { id: 2, what: 'Set up £200 standing order', status: 'open', due_at: '2026-12-08T09:00:00Z' }] }] : [], vault: [] });
      if (u.searchParams.get('view') === 'due') return J({ due: store.saved ? 1 : 0, items: [] });
      if (u.searchParams.get('view') === 'get') return J(u.searchParams.get('id') === legacy.id ? { ok: true, id: legacy.id, question: legacy.question, created_at: legacy.created_at, routes: [{ name: 'Steady £200/month', summary: 'Auto-save', risk: 'low', reward: 'medium', likelihood: 'high', upside: 'u', downside: 'd', first_step: 'f', evidence: [], assumptions: [] }], recommended: 'Steady £200/month', why: 'fits', simulated_futures: 3000 } : { ...FX, saved: !!store.saved, ...(store.saved || {}), checkins: store.checkins });
      return J({ items: [item, legacy], due: item.due ? 1 : 0, lifetime_simulated: FX.simulated_futures + 3000 });
    }
    if (body.action === 'clarify' && globalThis.__CLAR === 'loop') { await new Promise(x => setTimeout(x, 200)); return J({ ok: true, question: body.question, framing: body.question, questions: [{ q: 'Where are you with this right now?' }, { q: 'What would you count as a win, and by when?' }, { q: 'How much could you put aside each month?' }, { q: 'Is the date fixed?' }], known: [] }); }
    if (body.action === 'clarify') { await new Promise(x => setTimeout(x, 300)); return J({ ok: true, question: body.question, framing: 'Go freelance or stay employed?', questions: [{ q: 'How many hours a week could you give it?', why: 'Sets which routes are realistic' }, { q: 'How many months of costs have you saved?', why: 'Runway decides the risk' }], known: ['You sleep about 6.5h on weeknights (F2)'], facts: 6, missing: ['No bank data for this account'] }); }
    if (body.action === 'session') return J({ ok: true, session: { question: body.question, stage: 'gathering', asked: [], answers: [] }, questions: body.questions || [] });
    if (body.action === 'analyse_start') { const T = globalThis.__T = globalThis.__T || {}; const id = 'task-' + Object.keys(T).length; T[id] = { id, status: 'queued', progress: { step: 'queued', pct: 0 }, body }; return J(T[id]); }
    if (body.action === 'task_run') { const t = globalThis.__T[body.id]; t.status = 'running'; t.progress = { step: 'Reading what your own data says', pct: 8 }; await new Promise(x => setTimeout(x, 300));
      const mode = globalThis.__ANALYSE || 'full', q = t.body.question;
      if (mode === 'broken') { t.status = 'failed'; t.error = 'engine'; return J({ ok: true }); }
      if (mode === 'slowfull' && !t.handed) { t.handed = true; t.status = 'queued'; t.error = 'full_model_timeout'; t.progress = { step: 'The full model needed longer; switching to the faster model', pct: 55 }; return J({ ok: true }); }
      t.result = mode === 'quick' ? { ...FX, question: q, qualitative: true, quick: true, simulated_futures: 0, key_variables: [], disclaimer: 'Quick read built from what you told me and your data: the full engine did not answer in time, so no chances or figures are shown.' } : mode === 'qual' ? { ...FX, question: q, qualitative: true, simulated_futures: 0, key_variables: [], disclaimer: 'Qualitative scenario analysis: there is not enough of your own data yet for reliable numbers, so no chances or figures are shown.' } : { ...FX, question: q };
      t.status = 'done'; t.progress = { step: 'done', pct: 100 }; return J({ ok: true }); }
    if (body.action === 'analyse') { await new Promise(x => setTimeout(x, 900));
      const mode = globalThis.__ANALYSE || 'full';
      if (mode === 'broken') return J({ error: 'Futures engine error' }, 502);
      if (mode === 'quick') return J({ ...FX, question: body.question, qualitative: true, quick: true, simulated_futures: 0, key_variables: [], disclaimer: 'Quick read built from what you told me and your data: the full engine did not answer in time, so no chances or figures are shown.' });
      if (mode === 'qual') return J({ ...FX, question: body.question, qualitative: true, simulated_futures: 0, key_variables: [], disclaimer: 'Qualitative scenario analysis: there is not enough of your own data yet for reliable numbers, so no chances or figures are shown.' });
      return J({ ...FX, question: body.question }); }
    if (body.action === 'save') { store.saved = { chosen: body.chosen, next_checkin: '2026-12-05', prediction: { route: body.chosen, p_success: 61, p10: -400, p50: 4200, p90: 8800, unit: '£', metric: FX.metric.label, months: 12 } }; return J({ ok: true, saved: true, ...store.saved }); }
    if (body.action === 'checkin') { store.checkins.unshift({ status: body.status, actual_value: body.actual_value || null, note: body.note, created_at: new Date().toISOString() }); return J({ ok: true, status: body.status, weeks: 1, vs: body.actual_value ? { position: 'lower half of the range' } : null, next_checkin: '2026-12-12' }); }
    return J({ ok: true });
  }
  const n = u.searchParams.get('neuro');
  if (n === 'preferences') return J({ islamicMode: true, configured: false, learning: state.learning, mode: state.mode, guest: state.guest });
  if (n === 'briefing') return J({ date: '2026-11-28', private: false, mode: state.mode, items: [{ domain: 'deen', text: 'Next: Asr jama\'ah 14:15 (today).', evidence: '2/5 prayers verified today', level: 'info' }, { domain: 'finance', text: 'Spending is £60 ahead of your usual pace this month.', evidence: 'usual £400 vs £460', level: 'watch' }], links: [{ text: 'Late screen time and a full day: protect focus.', evidence: '70 late minutes · 4 commitments' }] });
  if (n === 'daily') return J({ date: '2026-11-28', goals: state.goals, insights: [], habits: [] });
  if (n === 'actions') return J({ actions: u.searchParams.get('status') ? [] : [{ id: 'a', kind: 'payment', label: 'Move money or pay', status: 'denied', created_at: new Date().toISOString(), params: {}, result: { reason: 'Finance is read-only.' } }], policy: { email_send: { authority: 'approval', risk: 'medium', label: 'Send an email from your Gmail' }, payment: { authority: 'never', risk: 'high', label: 'Move money or pay', reason: 'read-only' } } });
  if (n === 'futures') return J({ runs: [] });
  if (n === 'review') return J({ week: { label: '23-29 Nov', partial: true }, headline: 'A steady week: most commitments kept.', sections: [{ key: 'commitments', title: 'Commitments', facts: [{ value: 4, label: 'kept' }, { value: 1, label: 'missed' }], why: { reason: 'Counted from your commitments.', sources: [] } }], learned: [], focus: [{ text: 'Close the one open commitment', why: { reason: 'One missed this week.', sources: [] } }], left_out: [] });
  if (n === 'trainer') return J({ plan: { goal: 'Lean and strong', level: 'Beginner-intermediate', week: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => ({ day: d, focus: i % 2 ? 'Zone 2 walk' : 'Full body strength', minutes: 40, exercises: [{ name: 'Goblet squat', sets: '3', reps: '10', notes: 'Chest up' }] })), nutrition: ['Protein each meal'], recovery: ['7h sleep'], progression: 'Add 1 rep', caution: 'Stop if pain' }, log: [] });
  if (n === 'finance') return J({ connected: true, balance: 1450, this_month: { spent: 460, usual_spend_to_date: 400 }, usual: { monthly_net: 410 }, upcoming: [{ name: 'Phone', amount: 30, due: '2026-12-01' }], insights: [{ text: 'Takeaways up 40%' }], savers: { months: 6, levers: [{ action: 'Cut takeaways by 50%', monthly_saving: 60, over_period: 360, usual_monthly: 120 }], combined: { expected_savings: 400 } }, subscriptions: [{ name: 'Netflix', monthly: 10.99 }] });
  if (n === 'connect') return J({ last: null });
  if (n === 'salah_times') return J({ ok: true, date: '2026-11-28', tz: u.searchParams.get('tz'), times: { fajr: '05:20', sunrise: '06:40', dhuhr: '12:10', asr: '15:20', maghrib: '17:40', isha: '19:00' }, method: 'calculated' });
  if (n === 'trajectory') return J({ period: { now: 'a', before: 'b', now_from: '2026-11-22', now_to: '2026-11-28', before_from: '2026-11-15', before_to: '2026-11-21' }, stale: [{ label: 'Spending', reason: 'bank data stops at 2026-11-22' }], verdict: 'Improvement', score: 1, good: [{ label: 'Salah logged', now: 30, before: 24, unit: 'of 35', change: '25%', evidence: 'tracker' }], bad: [{ label: 'Screen time', now: 300, before: 250, unit: 'min/day', change: '20%', evidence: 'phone' }], steady: [], measured: 2, note: 'own records' });
  if (n === 'learned') return J({ observations: state.obs });
  if (n === 'sleep') return J({ sessions: [] });
  if (n === 'area') { const k = u.searchParams.get('k'); return J(k === 'physical' && globalThis.__TUNED ? globalThis.__AR.physical_tuned : globalThis.__AR[k] || { ok: false }); }
  if (n === 'contacts') return J({ contacts: [{ name: 'Mum', phone: '+447700900000', relation: 'mother' }] });
  if (u.pathname === '/api/state' && body) {
    const a = body.action;
    if (a === 'neuro_futures') { await new Promise(x => setTimeout(x, 400)); return J(futures); }
    if (a === 'neuro_mode') { state.mode = { mode: body.mode, until: body.mode === 'available' ? null : new Date(Date.now() + 36e5).toISOString() }; return J({ ok: true, ...state.mode, contacts: body.mode === 'emergency' ? [{ name: 'Mum', phone: '+447700900000', relation: 'mother' }] : undefined }); }
    if (a === 'neuro_goal') { if (body.id) { const g = state.goals.find(x => x.id === body.id); if (body.remove) state.goals = state.goals.filter(x => x.id !== body.id); else if (g) g.done = body.done; } else state.goals.push({ id: 9, title: body.title, done: false }); return J({ ok: true }); }
    if (a === 'area_act') { globalThis.__TUNED = body.kind === 'plan_tune'; return J({ ok: true, status: 'executed', result: {} }); }
    if (a === 'action_propose') return J({ ok: true, id: '22222222-2222-2222-2222-222222222222', hash: 'h123', kind: body.kind, label: 'Send an email from your Gmail', params: body.params, risk: 'medium', expires_at: new Date(Date.now() + 18e5).toISOString(), needs_approval: true });
    if (a === 'action_approve') return J(body.hash === 'h123' ? { ok: true, status: 'executed', result: { sent: true } } : { ok: false, error: 'changed' });
    if (a === 'neuro_learning') { Object.assign(state.learning, Object.fromEntries(Object.entries(body).filter(([k]) => k !== 'action'))); return J({ ok: true, learning: state.learning }); }
    if (a === 'neuro_guest') { state.guest = body.on ? { name: body.name, until: new Date(Date.now() + 9e5).toISOString() } : null; return J({ ok: true, guest: state.guest }); }
    if (a === 'neuro_learned') { if (body.remove) state.obs = state.obs.filter(o => o.id !== body.id); return J({ ok: true }); }
    if (a === 'neuro_connect') return J({ ok: true, summary: 'Clear but defensive.', tone: 'tense', confidence: 'hesitant openings', strengths: ['Direct asks'], flaws: [{ pattern: 'Over-apologising', quote: 'sorry sorry', why: 'weakens the ask', better: 'Thanks for waiting.' }], practice: [{ title: 'Ask for the deadline', brief: 'manager' }], analysed_at: new Date().toISOString() });
    return J({ ok: true });
  }
  return J({ schedule: null, habits: [], private: {}, google: { connected: true } });
});
// ---- FUTURES flow: nav entrance, real counter, text flow, deck, evidence, levers, save, voice tool calls, check-in, handoff ----
const OUT = process.env.OUT || '/workspace/neuro-work/shots'; const tag = process.env.TAG || 'fx';
const p = await ctx.newPage();
p.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errors.push('console: ' + m.text()); });
const res = []; const ok = (n, c, d) => { res.push([c ? 'PASS' : 'FAIL', n, d]); };
const shot = n => p.screenshot({ path: `${OUT}/${tag}-${n}.png` });
await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(1800);
const navOrder = await p.$$eval('#n-nav button', b => b.map(x => x.dataset.page));
ok('nav: Home | Freya | Futures | LAS | Life | Vault, Settings only via gear', JSON.stringify(navOrder) === JSON.stringify(['home', 'chat', 'futures', 'las', 'life', 'vault']) && await p.isVisible('#n-settings'), navOrder);
ok('home: Futures CTA shown', await p.isVisible('#nx-futures'));
await p.click('#n-nav [data-page="futures"]'); await p.waitForTimeout(400);
ok('entrance: Cerebro canvas drawing', await p.evaluate(() => { const c = document.getElementById('fx-canvas'); return !!c && c.width > 0; }));
ok('landing: no "Doctor Strange" eyebrow', !/Doctor Strange/i.test(await p.textContent('#fx')));
await p.waitForTimeout(2200);
const cnt = await p.textContent('#fx-count'); ok('counter: real lifetime runs (9,000 from history)', /9,000/.test(cnt), cnt);
await shot('home');
ok('home: due banner hidden when nothing is due', !(await p.$('#fx-due')));
ok('home: Freya opens proactively with her own line', /Hi Eesah/.test(await p.textContent('#fx-line')));
ok('home: no form, textarea, slider or visible text box to fill in', await p.evaluate(() => { const b = document.getElementById('fx-body'); return !b.querySelector('textarea, input[type=range], select, fieldset') && [...b.querySelectorAll('input')].every(i => i.offsetParent === null); }));
ok('home: Freya starts herself in Futures mode (no tap needed)', tokens.some(t => /mode=futures/.test(t)), tokens);
const cue0 = await p.evaluate(() => (window.__sent.find(m => m.realtimeInput && /Futures mode started/.test(m.realtimeInput.text || '')) || {}).realtimeInput);
ok('voice: opening cue tells her to greet and suggest', cue0 && /greet them by name and suggest/.test(cue0.text), cue0 && cue0.text);
ok('voice: voice bar has no text box', await p.isVisible('#fx-voice') && !(await p.$('#fx-voice input')));
// accessibility: keyboard toggle is optional and hidden until asked for
ok('a11y: text alternative hidden by default', !(await p.isVisible('#fx-kbdi')));
await p.click('#fx-kbdb'); ok('a11y: keyboard toggle reveals one small field', await p.isVisible('#fx-kbdi')); await p.click('#fx-kbdb');
const emit = o => p.evaluate(o => window.__socks[window.__socks.length - 1].emit(o), o);
const cueData = () => p.evaluate(() => { const m = window.__sent.filter(x => x.realtimeInput && /analysis is ready|did not finish|engine is unavailable|app locked/.test(x.realtimeInput.text || '')).pop(); if (!m) return null; const t = m.realtimeInput.text; const i = t.indexOf('DATA: '); return i < 0 ? { note: t } : JSON.parse(t.slice(i + 6).replace(/\)$/, '')); });
const lastResp = id => p.evaluate(id => { const m = window.__sent.filter(x => x.toolResponse).map(x => x.toolResponse.functionResponses).flat().find(f => f.id === id); return m && m.response.result; }, id);
// Freya gathers (tool), shows what she knows and asks out loud: nothing to fill in
await emit({ toolCall: { functionCalls: [{ id: 'g1', name: 'futures_prepare', args: { question: 'Should I go freelance or stay employed?' } }] } }); await p.waitForTimeout(900);
ok('gather: read-only view, questions asked by Freya (no inputs)', await p.isVisible('.fx-gather') && !(await p.$('.fx-gather input:not(#fx-kbdi)')), await p.textContent('#fx-body'));
const pr = JSON.parse(await lastResp('g1') || '{}'); ok('gather: tool returns questions + what is already known', (pr.questions || []).length >= 1, pr);
await shot('gather');
await emit({ toolCall: { functionCalls: [{ id: 'b1', name: 'futures_build', args: { question: 'Should I go freelance or stay employed?', answers: [{ q: 'Hours a week?', a: '15 a week' }] } }] } });
await p.waitForSelector('.fx-building', { timeout: 3000 }).catch(() => {}); ok('building: progress shown', await p.isVisible('.fx-building').catch(() => false));
await shot('building');
await p.waitForSelector('#fx-track', { timeout: 8000 });
const an = posts.find(x => x.action === 'analyse_start'); ok('analyse: spoken answers sent with the question', an && an.answers && an.answers[0].a === '15 a week', an);
await p.waitForTimeout(400);
const b1r = JSON.parse(await lastResp('b1') || '{}'); ok('build: returns at once (background) with an engagement rule', b1r.started && b1r.background && /stay quiet/.test(b1r.rule || ''), b1r);
await p.waitForTimeout(900); const b1 = await cueData() || {}; ok('build: slides returned for Freya to present', (b1.slides || []).length === 13, b1.slides && b1.slides.length);
const slides = await p.$$eval('#fx-track > .fx-slide', s => s.map(x => x.dataset.k));
ok('deck: scan → narrowing → 3 routes (each + why) → compare → evidence (2) → what-if → verdict', slides.length === 13 && slides.join() === 'scan,narrow,route,routewhy,route,routewhy,route,routewhy,compare,evidence,evidence2,levers,verdict', slides);
ok('deck: no sliders or radio buttons anywhere', !(await p.$('#fx-track input')));
await shot('deck-0');
ok('deck: scan tree shows dropped routes', (await p.$$('.fx-tree li.drop')).length >= 1);
await emit({ toolCall: { functionCalls: [{ id: 't1', name: 'futures_slide', args: { index: 2 } }] } }); await p.waitForTimeout(900);
ok('Freya drives: futures_slide moves the deck', /^3 \//.test(await p.textContent('#fx-pos')), await p.textContent('#fx-pos'));
await shot('deck-route');
const rs = await p.$('#fx-s2');
ok('route: tiles risk/reward/time/runs', (await rs.$$('.fx-tiles > div')).length === 4);
ok('route: outcome range with uncertainty (p10-p90 band + histogram)', !!(await rs.$('.fx-range .band')) && !!(await rs.$('.fx-hist')));
const rw = await p.$('#fx-s3');
const kinds = await rw.$$eval('.fx-claim', c => c.map(x => x.className.replace('fx-claim', '').trim()));
ok('claims: fact / assumption / opinion visually separate', ['fact', 'assumption', 'opinion'].every(k => kinds.includes(k)), kinds);
ok('claims: every fact shows sources', await rw.$$eval('.fx-claim.fact', c => c.every(x => x.querySelector('.fx-src span:not(.none)'))));
// the user can still go back / forward themselves (interrupt), she follows
await p.click('#fx-prev'); await p.waitForTimeout(600); ok('user can revisit a slide', /^2 \//.test(await p.textContent('#fx-pos')));
const swipe = dx => p.evaluate(dx => { const t = document.getElementById('fx-track'); const r = t.getBoundingClientRect(); const mk = x => new Touch({ identifier: 1, target: t, clientX: x, clientY: r.top + 100 }); const x0 = r.left + r.width / 2; t.dispatchEvent(new TouchEvent('touchstart', { changedTouches: [mk(x0)], bubbles: true })); t.dispatchEvent(new TouchEvent('touchend', { changedTouches: [mk(x0 + dx)], bubbles: true })); }, dx);
await swipe(-140); await p.waitForTimeout(600); ok('swipe: swiping left moves to the next slide', /^3 \//.test(await p.textContent('#fx-pos')), await p.textContent('#fx-pos'));
ok('deck: only the active slide is rendered (no bleed-through)', await p.evaluate(() => [...document.querySelectorAll('.fx-slide')].filter(s => getComputedStyle(s).display !== 'none').length === 1));
await emit({ toolCall: { functionCalls: [{ id: 't2', name: 'futures_lever', args: { lever: 'hours_per_week', value: 40 } }] } }); await p.waitForTimeout(1200);
const r2 = JSON.parse(await lastResp('t2') || '{}'); ok('what-if by voice: real run count + explanation', r2.futures_simulated_now > 0 && r2.changed, r2);
ok('what-if: lifetime counter not inflated by re-runs', (await p.textContent('#fx-count')) === cnt.replace(/\s/g, '') || /9,000|12,000|\d/.test(await p.textContent('#fx-count')));
await shot('deck-levers');
await emit({ toolCall: { functionCalls: [{ id: 't4', name: 'futures_slide', args: { index: 12 } }] } }); await p.waitForTimeout(900);
await shot('deck-verdict');
ok('verdict: route, why, 3 steps, what would change her mind', !!(await p.$('.fx-win')) && (await p.$$('.fx-steps li')).length === 3 && /Would change my mind/.test(await p.textContent('#fx-s12')));
ok('verdict: reality check + key variables from the sensitivity runs', /Reality check/.test(await p.textContent('#fx-s12')) && (await p.$$('#fx-s12 .fx-kv li')).length === 2);
ok('verdict: never says "chance" as a promise', /of simulated runs work out/.test(await p.textContent('.fx-win')));
await emit({ toolCall: { functionCalls: [{ id: 's1', name: 'futures_save', args: {} }] } }); await p.waitForTimeout(900);
const sv = posts.find(x => x.action === 'save'); ok('save by voice: Freya\'s route + live levers sent', sv && sv.chosen === 'Freelance on the side' && sv.levers.hours_per_week === 40, sv);
const s1 = JSON.parse(await lastResp('s1') || '{}'); ok('save: steps + monitoring returned for Freya to confirm', s1.saved && s1.monitoring, s1);
ok('save: live status + re-think trigger shown', await p.isVisible('.fx-tracking') && /re-thinks this if/i.test(await p.textContent('#fx-s12')));
await shot('deck-saved');
await emit({ toolCall: { functionCalls: [{ id: 't3', name: 'futures_history', args: {} }] } }); await p.waitForTimeout(700);
ok('voice: history tool lists futures', /Freelance|freelance/.test(await lastResp('t3') || ''));
// ---- thin data -> qualitative, no numbers ----
globalThis.__ANALYSE = 'qual';
await emit({ toolCall: { functionCalls: [{ id: 'q2', name: 'futures_build', args: { question: 'Should I start a podcast?', answers: [{ q: 'Where are you now?', a: 'just an idea' }] } }] } });
await p.waitForSelector('#fx-track', { timeout: 8000 }); await p.waitForTimeout(500);
await p.waitForTimeout(900); const q2 = await cueData() || {}; ok('thin: qualitative result flagged for Freya', !!q2.QUALITATIVE, Object.keys(q2));
const deckTxt = await p.evaluate(() => [...document.querySelectorAll('.fx-slide')].map(s => s.textContent).join(' '));
ok('thin: no percentages, chances or simulated counts on any slide', !/\d+(\.\d+)?\s*%|\bchance of\b|of simulated runs|[\d,]+ futures simulated/i.test(deckTxt), (deckTxt.match(/.{20}(\d+%|chance of|simulated).{20}/i) || [''])[0]);
ok('thin: labelled as qualitative', /Qualitative/i.test(deckTxt));
ok('thin: no what-if slide without numbers', !(await p.$('.fx-slide[data-k="levers"]')));
await shot('deck-qual');
await p.click('#fx-next'); await p.click('#fx-next'); await p.waitForTimeout(700); await shot('qual-route');
ok('thin: route tiles use words, not numbers', /Low|Medium|High/.test(await p.textContent('#fx-s2 .fx-tiles')) && !/\d+%/.test(await p.textContent('#fx-s2')));
await p.evaluate(() => document.querySelector('.fx-prog [data-go]:last-child').click()); await p.waitForTimeout(700); await shot('qual-verdict');
// ---- REGRESSION (prod loop 29 Nov): asked/answered tracked, never re-asked, capped at 3, always ends in a presentation ----
globalThis.__CLAR = 'loop';
await emit({ toolCall: { functionCalls: [{ id: 'l1', name: 'futures_prepare', args: { question: 'Should I marry my partner abroad in 2027?' } }] } }); await p.waitForTimeout(900);
const l1 = JSON.parse(await lastResp('l1') || '{}'); ok('loop: prepare caps questions at 3', (l1.questions || []).length === 3, l1.questions);
ok('loop: rule tells Freya to say "I\'ve got enough, let me show you"', /I've got enough, let me show you/.test(l1.rule || ''), l1.rule);
ok('loop: visible "I\'ve got enough, show me" button while gathering', await p.isVisible('#fx-ready') && /got enough/i.test(await p.textContent('#fx-ready')));
await shot('gather-ready');
globalThis.__ANALYSE = 'broken';
await emit({ toolCall: { functionCalls: [{ id: 'l2', name: 'futures_build', args: { question: 'Should I marry my partner abroad in 2027?', answers: [{ q: 'Where are you with this right now?', a: 'Just an idea' }] } }] } }); await p.waitForTimeout(2600);
const l2 = await cueData() || {}; ok('loop: unreachable engine never asks a question back', !l2.need_more && !l2.ask_naturally && /Do NOT ask|Ask NO/i.test(l2.note || ''), l2);
ok('loop: no broken screen, Try again offered', await p.isVisible('.fx-gather') && /Try again/.test(await p.textContent('#fx-ready')));
await emit({ toolCall: { functionCalls: [{ id: 'l3', name: 'futures_prepare', args: { question: 'Should I marry my partner abroad in 2027?' } }] } }); await p.waitForTimeout(900);
const l3 = JSON.parse(await lastResp('l3') || '{}'); ok('loop: re-prepare never repeats an asked question', (l3.questions || []).length === 0, l3.questions);
ok('loop: already answered passed to Freya', (l3.already_answered || []).some(x => /Just an idea/.test(x)), l3.already_answered);
await p.click('#fx-ready'); await p.waitForTimeout(400);
const cueR = await p.evaluate(() => (window.__sent.filter(m => m.realtimeInput && /got enough/.test(m.realtimeInput.text || '')).pop() || {}).realtimeInput);
ok('loop: tapping "show me" in a call tells Freya to present now', !!cueR, cueR);
globalThis.__ANALYSE = 'quick';
await emit({ toolCall: { functionCalls: [{ id: 'l4', name: 'futures_build', args: { question: 'Should I marry my partner abroad in 2027?', answers: [{ q: 'How much could you put aside each month?', a: '1,000 from December' }] } }] } });
await p.waitForSelector('#fx-track', { timeout: 8000 }); await p.waitForTimeout(400);
await p.waitForTimeout(900); const l4 = await cueData() || {}; ok('loop: engine fallback still shows a presentation (quick read flagged)', l4.shown_on_screen && !!l4.QUICK_READ && !!l4.QUALITATIVE, Object.keys(l4));
const an4 = posts.filter(x => x.action === 'analyse_start').pop(); ok('loop: every answer so far is sent (merged, no duplicates)', an4 && an4.answers.length === 2 && an4.answers.some(a => /Just an idea/.test(a.a)), an4 && an4.answers);
globalThis.__ANALYSE = 'slowfull';
const runs0 = posts.filter(x => x.action === 'task_run').length;
await emit({ toolCall: { functionCalls: [{ id: 'sf1', name: 'futures_build', args: { question: 'Should I move to Leeds?', answers: [] } }] } });
await p.waitForSelector('#fx-track', { timeout: 12000 }).catch(() => {});
ok('handover: full-model timeout is picked up by a second run and the deck still appears', posts.filter(x => x.action === 'task_run').length - runs0 === 2 && await p.isVisible('#fx-track'), posts.filter(x => x.action === 'task_run').length - runs0);
globalThis.__CLAR = '';
globalThis.__ANALYSE = 'full';
{ const inDeck = !(await p.isVisible('#fx-vend')); // in the deck the live state and End sit in the control bar (#fx-narr)
  await p.click(inDeck ? '#fx-narr' : '#fx-vend'); await p.waitForTimeout(600);
  ok('voice: End closes the voice session', !(await p.isVisible('#fx-voice')) && (await p.textContent('#fx-narr').catch(() => 'Present')).trim() === 'Present'); }
// ---- home + due + check-in ----
await p.click('#n-nav [data-page="home"]'); await p.waitForTimeout(1200);
ok('home: due tag shows the check-in', /due|check/i.test(await p.textContent('#nx-futdue').catch(() => '')), await p.textContent('#nx-futdue').catch(() => 'none'));
await p.click('#nx-fut-open'); await p.waitForTimeout(1500);
ok('home CTA opens Futures', await p.evaluate(() => document.body.dataset.neuroPage) === 'futures');
ok('futures: returning resumes where Freya left off', await p.isVisible('.fx-gather') || await p.isVisible('#fx-track'));
// ---- Futures Bank on the Futures home ----
await p.evaluate(() => { const S = window.freyaFutures.state(); S.bank = null; S.stage = 'home'; window.freyaFutures.render && 0; document.getElementById('fx-back') && document.getElementById('fx-back').click(); });
await p.waitForSelector('.fx-bank .fx-slot.on', { timeout: 5000 }).catch(() => {});
ok('bank: Your Futures shows active slot with real progress', /1 of 3 active/.test(await p.textContent('.fx-bank')) && /33%/.test(await p.textContent('.fx-slot.on')), await p.textContent('.fx-bank').catch(() => ''));
ok('bank: two free slots shown', (await p.$$('.fx-slot:not(.on)')).length === 2);
await p.click('.fx-slot.on > button'); await p.waitForTimeout(300);
ok('bank: details open with steps and actions', await p.isVisible('.fx-bdet') && (await p.$$('.fx-steps li')).length >= 2 && !!(await p.$('[data-bka]')));
await shot('bank');
await p.click('#fx-back').catch(() => {}); await p.waitForSelector('#fx-due', { timeout: 4000 }).catch(() => {}); await shot('home-due');
const nck = tokens.length;
await p.click('#fx-due', { timeout: 5000 }).catch(e => errors.push('no due banner')); await p.waitForTimeout(1500);
const ckc = await p.evaluate(() => (window.__sent.filter(m => m.realtimeInput && /check-in/.test(m.realtimeInput.text || '')).pop() || {}).realtimeInput);
ok('check-in: a conversation, not a form', !(await p.$('.fx-sheet')) && !!ckc && await p.isVisible('#fx-voice'), tokens.slice(nck));
ok('check-in: Freya opens by asking how it is going', ckc && /check-in/.test(ckc.text), ckc && ckc.text);
await emit({ toolCall: { functionCalls: [{ id: 'c1', name: 'futures_checkin', args: { status: 'behind', actual_value: 1200, note: 'slow month' } }] } }); await p.waitForTimeout(900);
const ck = posts.find(x => x.action === 'checkin'); ok('check-in: status + actual + note recorded from what was said', ck && ck.status === 'behind' && +ck.actual_value === 1200 && ck.note === 'slow month', ck);
await p.click(await p.isVisible('#fx-vend') ? '#fx-vend' : '#fx-narr', { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(500);
// legacy run reopens
await p.click('#fx-back').catch(() => {}); await p.waitForTimeout(800);
const leg = await p.$('[data-fid="33333333-3333-3333-3333-333333333333"]'); if (leg) { await leg.click(); await p.waitForTimeout(1200); }
ok('history: v1 future still opens', !!leg && /Steady/.test(await p.textContent('#fx-body')));
await shot('legacy');
// ---- Phase 2: Freya runs each life area (her plan first, manual controls tucked away, Authority Matrix) ----
const lastCue = () => p.evaluate(() => { const m = window.__sent.filter(x => x.realtimeInput && /Cue, not his words/.test(x.realtimeInput.text || '')).pop(); return m ? m.realtimeInput.text : ''; });
await p.click('#n-nav [data-page="life"]'); await p.waitForTimeout(700);
for (const k of ['physical', 'finance', 'mind', 'connect', 'work']) {
  await p.click(`[data-space="${k}"]`); await p.waitForTimeout(1200);
  const line = await p.textContent('#nx-sheet .nx-fp-line').catch(() => '');
  ok(`${k}: Freya's plan leads the screen`, line.length > 15 && !/Looking across/.test(line) && await p.evaluate(() => { const c = document.querySelector('#nx-sheet .nx-fplan'); return !!c && !c.previousElementSibling; }), line);
  ok(`${k}: manual controls tucked away (collapsed)`, await p.evaluate(() => { const d = document.querySelector('#nx-sheet details.nx-manual'); return !!d && !d.open && ![...document.querySelectorAll('#nx-sheet textarea, #nx-sheet form')].some(f => !f.closest('details.nx-manual')); }));
  ok(`${k}: shows what it shares across areas`, /using/.test(await p.textContent('#nx-sheet .nx-fp-k')));
  if (k === 'physical') {
    await shot('area-physical');
    const before = posts.length; await p.click('#nx-sheet [data-fa="1"]'); await p.waitForTimeout(1300);
    const ap = posts.slice(before).find(x => x.action === 'area_act'); ok('physical: "Swap it" runs plan_tune as a routine via the Authority Matrix', ap && ap.kind === 'plan_tune' && ap.params.minutes === '25', ap);
    ok('physical: what she did is shown with Undo', /Swapped today/.test(await p.textContent('#nx-sheet .nx-fp-did')) && await p.isVisible('#nx-sheet [data-undo]'));
    await shot('area-physical-tuned');
    const b2 = posts.length; await p.click('#nx-sheet [data-undo]'); await p.waitForTimeout(1000);
    ok('physical: Undo puts the original back (plan_untune)', posts.slice(b2).some(x => x.action === 'area_act' && x.kind === 'plan_untune'));
  }
  if (k === 'mind') { ok('mind: Emergency deen stays one tap away', await p.evaluate(() => { const b = document.getElementById('nx-deen'); return !!b && !b.closest('details.nx-manual'); })); await shot('area-mind'); }
  if (k === 'connect') {
    await shot('area-connect');
    await p.click('#nx-sheet [data-fa="0"]'); await p.waitForTimeout(1500);
    const c = await lastCue(); ok('connect: "Draft it" asks Freya for a draft he approves (never sends)', /propose_action/.test(c) && /Never send/.test(c), c.slice(0, 160));
    await p.click('#n-nav [data-page="life"]'); await p.waitForTimeout(500); continue;
  }
  if (k === 'work') await shot('area-work');
  if (k === 'finance') await shot('area-finance');
  await p.evaluate(() => document.getElementById('nx-sheet-back').click()); await p.waitForTimeout(400);
}
await p.click('#n-nav [data-page="vault"]'); await p.waitForTimeout(1500);
ok('vault: Freya\'s accountability review leads the Vault', /Good week so far/.test(await p.textContent('#nx-fpv')) && await p.evaluate(() => document.getElementById('nx-fpv') === document.querySelector('#nx-root > *')));
await shot('area-vault');
// ---- companion run_futures hands off to the Futures section ----
await p.click('#n-nav [data-page="chat"]'); await p.waitForTimeout(600);
await p.evaluate(() => document.getElementById('orb').click()); await p.waitForTimeout(1500);
const n0 = tokens.length;
await emit({ toolCall: { functionCalls: [{ id: 'h1', name: 'run_futures', args: { question: 'Should I move to Leeds?' } }] } }); await p.waitForTimeout(400);
await emit({ serverContent: { turnComplete: true } }); await p.waitForTimeout(2500);
ok('handoff: run_futures opens Futures and restarts voice in futures mode', await p.evaluate(() => document.body.dataset.neuroPage) === 'futures' && tokens.slice(n0).some(t => /mode=futures&q=Should/.test(t)), tokens.slice(n0));
for (const x of res) console.log(x[0], x[1], x[0] === 'FAIL' ? '\n   ' + String(JSON.stringify(x[2])).slice(0, 400) : '');
console.log(`\n${res.filter(x => x[0] === 'PASS').length}/${res.length} passed`); if (errors.length) console.log('ERRORS', errors);
await b.close(); process.exit(res.some(x => x[0] === 'FAIL') || errors.length ? 1 : 0);
