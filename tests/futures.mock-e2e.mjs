// Futures mock e2e: mocked API + fake Gemini Live socket, against a static server of the repo (BASE, default :8099).
// Run: NODE_PATH=<dir with playwright-core> node tests/futures.mock-e2e.mjs   (W/H/DESK env for viewport)
// NEURO headless e2e (mocked API + fake Gemini Live socket). Runs against a local static server of the repo, or BASE env.
import { chromium } from 'playwright-core';
import fs from 'fs';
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
      if (u.searchParams.get('view') === 'due') return J({ due: store.saved ? 1 : 0, items: [] });
      if (u.searchParams.get('view') === 'get') return J(u.searchParams.get('id') === legacy.id ? { ok: true, id: legacy.id, question: legacy.question, created_at: legacy.created_at, routes: [{ name: 'Steady £200/month', summary: 'Auto-save', risk: 'low', reward: 'medium', likelihood: 'high', upside: 'u', downside: 'd', first_step: 'f', evidence: [], assumptions: [] }], recommended: 'Steady £200/month', why: 'fits', simulated_futures: 3000 } : { ...FX, saved: !!store.saved, ...(store.saved || {}), checkins: store.checkins });
      return J({ items: [item, legacy], due: item.due ? 1 : 0, lifetime_simulated: FX.simulated_futures + 3000 });
    }
    if (body.action === 'clarify') { await new Promise(x => setTimeout(x, 300)); return J({ ok: true, question: body.question, framing: 'Go freelance or stay employed?', questions: [{ q: 'How many hours a week could you give it?', why: 'Sets which routes are realistic' }, { q: 'How many months of costs have you saved?', why: 'Runway decides the risk' }], known: ['You sleep about 6.5h on weeknights (F2)'], facts: 6, missing: ['No bank data for this account'] }); }
    if (body.action === 'analyse') { await new Promise(x => setTimeout(x, 900)); return J({ ...FX, question: body.question }); }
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
  if (n === 'trainer') return J({ plan: { goal: 'Lean and strong', level: 'Beginner-intermediate', week: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => ({ day: d, focus: i % 2 ? 'Zone 2 walk' : 'Full body strength', minutes: 40, exercises: [{ name: 'Goblet squat', sets: '3', reps: '10', notes: 'Chest up' }] })), nutrition: ['Protein each meal'], recovery: ['7h sleep'], progression: 'Add 1 rep', caution: 'Stop if pain' }, log: [] });
  if (n === 'finance') return J({ connected: true, balance: 1450, this_month: { spent: 460, usual_spend_to_date: 400 }, usual: { monthly_net: 410 }, upcoming: [{ name: 'Phone', amount: 30, due: '2026-12-01' }], insights: [{ text: 'Takeaways up 40%' }], savers: { months: 6, levers: [{ action: 'Cut takeaways by 50%', monthly_saving: 60, over_period: 360, usual_monthly: 120 }], combined: { expected_savings: 400 } }, subscriptions: [{ name: 'Netflix', monthly: 10.99 }] });
  if (n === 'connect') return J({ last: null });
  if (n === 'salah_times') return J({ ok: true, date: '2026-11-28', tz: u.searchParams.get('tz'), times: { fajr: '05:20', sunrise: '06:40', dhuhr: '12:10', asr: '15:20', maghrib: '17:40', isha: '19:00' }, method: 'calculated' });
  if (n === 'trajectory') return J({ period: { now: 'a', before: 'b', now_from: '2026-11-22', now_to: '2026-11-28', before_from: '2026-11-15', before_to: '2026-11-21' }, stale: [{ label: 'Spending', reason: 'bank data stops at 2026-11-22' }], verdict: 'Improvement', score: 1, good: [{ label: 'Salah logged', now: 30, before: 24, unit: 'of 35', change: '25%', evidence: 'tracker' }], bad: [{ label: 'Screen time', now: 300, before: 250, unit: 'min/day', change: '20%', evidence: 'phone' }], steady: [], measured: 2, note: 'own records' });
  if (n === 'learned') return J({ observations: state.obs });
  if (n === 'sleep') return J({ sessions: [] });
  if (n === 'contacts') return J({ contacts: [{ name: 'Mum', phone: '+447700900000', relation: 'mother' }] });
  if (u.pathname === '/api/state' && body) {
    const a = body.action;
    if (a === 'neuro_futures') { await new Promise(x => setTimeout(x, 400)); return J(futures); }
    if (a === 'neuro_mode') { state.mode = { mode: body.mode, until: body.mode === 'available' ? null : new Date(Date.now() + 36e5).toISOString() }; return J({ ok: true, ...state.mode, contacts: body.mode === 'emergency' ? [{ name: 'Mum', phone: '+447700900000', relation: 'mother' }] : undefined }); }
    if (a === 'neuro_goal') { if (body.id) { const g = state.goals.find(x => x.id === body.id); if (body.remove) state.goals = state.goals.filter(x => x.id !== body.id); else if (g) g.done = body.done; } else state.goals.push({ id: 9, title: body.title, done: false }); return J({ ok: true }); }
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
ok('nav: Futures has the centre slot, Settings only via gear', JSON.stringify(navOrder) === JSON.stringify(['home', 'chat', 'futures', 'life', 'vault']) && await p.isVisible('#n-settings'), navOrder);
ok('home: Futures CTA shown', await p.isVisible('#nx-futures'));
await p.click('#n-nav [data-page="futures"]'); await p.waitForTimeout(400);
ok('entrance: fracture canvas drawing', await p.evaluate(() => { const c = document.getElementById('fx-canvas'); return !!c && c.width > 0; }));
await p.waitForTimeout(2200);
const cnt = await p.textContent('#fx-count'); ok('counter: real lifetime runs (9,000 from history)', /9,000/.test(cnt), cnt);
await shot('home');
ok('home: due banner hidden when nothing is due', !(await p.$('#fx-due')));
await p.fill('#fx-q', 'Should I go freelance or stay employed?');
await p.evaluate(() => document.getElementById('fx-form').requestSubmit());
await p.waitForSelector('#fx-cf', { timeout: 5000 });
const qs = await p.$$('#fx-cf [data-i]'); ok('clarify: 1-3 sharp questions', qs.length >= 1 && qs.length <= 3, qs.length);
await shot('clarify');
await qs[0].fill('15 a week'); await p.evaluate(() => document.getElementById('fx-cf').requestSubmit());
await p.waitForSelector('.fx-building', { timeout: 3000 }).catch(() => {}); ok('building: progress shown', await p.isVisible('.fx-building').catch(() => false));
await p.waitForSelector('#fx-track', { timeout: 8000 });
const an = posts.find(x => x.action === 'analyse'); ok('analyse: answers sent with the question', an && an.answers && an.answers[0].a === '15 a week', an);
const slides = await p.$$eval('#fx-track > .fx-slide', s => s.map(x => x.dataset.k || x.querySelector('h2').textContent.slice(0, 30)));
ok('deck: scan → narrowing → 3 routes → compare → evidence → levers → verdict', slides.length === 9, slides);
await shot('deck-0');
ok('deck: scan tree shows dropped routes', (await p.$$('.fx-tree li.drop')).length >= 1);
await p.click('#fx-next'); await p.waitForTimeout(600); ok('deck: next moves slide', /^2 \//.test(await p.textContent('#fx-pos')), await p.textContent('#fx-pos'));
await shot('deck-1');
await p.click('#fx-next'); await p.waitForTimeout(600); await shot('deck-route');
const rs = await p.$('#fx-s2');
ok('route: tiles risk/reward/time/chance', (await rs.$$('.fx-tiles > div')).length === 4);
ok('route: outcome range with uncertainty (p10-p90 band + histogram)', !!(await rs.$('.fx-range .band')) && !!(await rs.$('.fx-hist')));
const kinds = await rs.$$eval('.fx-claim', c => c.map(x => x.className.replace('fx-claim', '').trim()));
ok('claims: fact / assumption / opinion visually separate', ['fact', 'assumption', 'opinion'].every(k => kinds.includes(k)), kinds);
ok('claims: every fact shows sources', await rs.$$eval('.fx-claim.fact', c => c.every(x => x.querySelector('.fx-src span:not(.none)'))));
ok('claims: uncited "fact" downgraded with a note', await rs.$$eval('.fx-claim.assumption', c => c.some(x => /Not backed by your data/.test(x.textContent))));
ok('claims: confidence + what would change my mind', await rs.$$eval('.fx-claim', c => c.every(x => x.querySelector('.fx-conf') && /change/i.test(x.textContent))));
// swipe via scroll
const swipe = dx => p.evaluate(dx => { const t = document.getElementById('fx-track'); const r = t.getBoundingClientRect(); const mk = x => new Touch({ identifier: 1, target: t, clientX: x, clientY: r.top + 100 }); const x0 = r.left + r.width / 2; t.dispatchEvent(new TouchEvent('touchstart', { changedTouches: [mk(x0)], touches: [mk(x0)], bubbles: true })); t.dispatchEvent(new TouchEvent('touchend', { changedTouches: [mk(x0 + dx)], touches: [], bubbles: true })); }, dx);
await p.evaluate(() => document.querySelector('.fx-prog [data-go="5"]').click()); await p.waitForTimeout(400); await swipe(-140); await p.waitForTimeout(600);
ok('swipe: swiping left moves to the next slide', /^7 \//.test(await p.textContent('#fx-pos')), await p.textContent('#fx-pos'));
await swipe(140); await p.waitForTimeout(500); const back = await p.textContent('#fx-pos'); await swipe(-140); await p.waitForTimeout(500);
ok('swipe: swiping right goes back', /^6 \//.test(back), back);
ok('deck: only the active slide is rendered (no bleed-through)', await p.evaluate(() => [...document.querySelectorAll('.fx-slide')].filter(s => getComputedStyle(s).display !== 'none').length === 1));
await shot('deck-evidence');
await p.evaluate(() => document.querySelector('.fx-prog [data-go="7"]').click()); await p.waitForTimeout(700);
await shot('deck-levers');
const before = await p.textContent('#fx-count');
await p.evaluate(() => { const i = document.querySelector('[data-lv="hours_per_week"]'); i.value = 40; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); });
await p.waitForTimeout(1600);
const ex = await p.textContent('#fx-explain'); ok('levers: re-run explains the change', ex && ex.length > 15, ex);
const after = await p.textContent('#fx-count'); ok('levers: lifetime counter stays at logged runs (slider runs are not stored)', after === before, before + ' → ' + after);
await shot('deck-levers-moved');
await p.click('#fx-next'); await p.waitForTimeout(700); await shot('deck-verdict');
ok('verdict: winner, why, 3 steps', !!(await p.$('.fx-win')) && (await p.$$('.fx-steps li')).length === 3);
ok('verdict: reality check + key variables from the sensitivity runs', /Reality check/.test(await p.textContent('#fx-deck, body')) && (await p.$$('.fx-kv li')).length === 2);
ok('verdict: never says "chance" as a promise', /of simulated runs work out/.test(await p.textContent('.fx-win')));
await p.click('#fx-savebtn'); await p.waitForTimeout(700);
const sv = posts.find(x => x.action === 'save'); ok('save: route + live levers sent', sv && sv.chosen === 'Freelance on the side' && sv.levers.hours_per_week === 40, sv);
ok('save: tracking shown', await p.isVisible('.fx-tracking'));
// ---- voice: Freya presents, slides synced through tool calls ----
await p.click('#fx-narr'); await p.waitForTimeout(1500);
ok('voice: futures-mode token', tokens.some(t => /mode=futures/.test(t)), tokens);
const cue = await p.evaluate(() => (window.__sent.find(m => m.realtimeInput && /Futures mode started/.test(m.realtimeInput.text || '')) || {}).realtimeInput);
ok('voice: cue tells Freya to present the deck on screen', cue && /already on his screen/.test(cue.text), cue && cue.text.slice(0, 120));
ok('voice: voice bar visible with End', await p.isVisible('#fx-voice') && await p.isVisible('#fx-vend'));
const emit = o => p.evaluate(o => window.__socks[window.__socks.length - 1].emit(o), o);
const lastResp = id => p.evaluate(id => { const m = window.__sent.filter(x => x.toolResponse).map(x => x.toolResponse.functionResponses).flat().find(f => f.id === id); return m && m.response.result; }, id);
await emit({ toolCall: { functionCalls: [{ id: 't1', name: 'futures_slide', args: { index: 3 } }] } }); await p.waitForTimeout(900);
ok('voice: futures_slide moves the deck', /^4 \//.test(await p.textContent('#fx-pos')), await p.textContent('#fx-pos'));
ok('voice: slide tool answered', /Showing slide 3/.test(await lastResp('t1') || ''), await lastResp('t1'));
await emit({ toolCall: { functionCalls: [{ id: 't2', name: 'futures_lever', args: { lever: 'timeline_months', value: 24 } }] } }); await p.waitForTimeout(1200);
const lv = await p.$eval('[data-lv="timeline_months"]', i => +i.value); ok('voice: futures_lever moves the slider and re-runs', lv === 24, lv);
const r2 = JSON.parse(await lastResp('t2') || '{}'); ok('voice: lever result has real run count + explanation', r2.futures_simulated_now > 0 && r2.changed, r2);
await emit({ toolCall: { functionCalls: [{ id: 't3', name: 'futures_history', args: {} }] } }); await p.waitForTimeout(700);
ok('voice: history tool lists futures', /Freelance|freelance/.test(await lastResp('t3') || ''));
await p.click('#fx-vend'); await p.waitForTimeout(600); ok('voice: End closes voice bar', !(await p.isVisible('#fx-voice')));
// ---- home + due + check-in ----
await p.click('#n-nav [data-page="home"]'); await p.waitForTimeout(1200);
ok('home: due tag shows the check-in', /due|check/i.test(await p.textContent('#nx-futdue').catch(() => '')), await p.textContent('#nx-futdue').catch(() => 'none'));
await p.click('#nx-fut-open'); await p.waitForTimeout(1500);
ok('home CTA opens Futures', await p.evaluate(() => document.body.dataset.neuroPage) === 'futures');
ok('futures: returning resumes the open deck', await p.isVisible('#fx-track'));
await p.click('#fx-back').catch(() => {}); await p.waitForSelector('#fx-due', { timeout: 4000 }).catch(() => {}); await shot('home-due');
await p.click('#fx-due', { timeout: 5000 }).catch(e => errors.push('no due banner')); await p.waitForTimeout(1500);
await p.waitForSelector('.fx-sheet', { timeout: 3000 }).catch(() => {});
ok('check-in: sheet opens from due banner', await p.isVisible('.fx-sheet')); await shot('checkin');
await p.click('.fx-stbtns input[value="behind"] + span', { timeout: 5000 }).catch(() => {}); if (await p.isVisible('.fx-sheet')) {
await p.click('.fx-stbtns input[value="behind"] + span'); await p.fill('.fx-sheet input[name="v"]', '1200'); await p.fill('.fx-sheet input[name="n"]', 'slow month');
await p.click('.fx-sheet-in > button'); await p.waitForTimeout(800); }
const ck = posts.find(x => x.action === 'checkin'); ok('check-in: status + actual + note sent', ck && ck.status === 'behind' && ck.actual_value === '1200' && ck.note === 'slow month', ck);
// legacy run reopens
await p.click('#fx-back').catch(() => {}); await p.waitForTimeout(800);
const leg = await p.$('[data-fid="33333333-3333-3333-3333-333333333333"]'); if (leg) { await leg.click(); await p.waitForTimeout(1200); }
ok('history: v1 future still opens', !!leg && /Steady/.test(await p.textContent('#fx-body')));
await shot('legacy');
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
