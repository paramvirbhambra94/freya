// Futures layout checker (overlap, clipping, overflow, slide bleed-through, pinned progress) on every page and Futures slide.
// Run: W=412 H=891 [DESK=1] NODE_PATH=<dir with playwright-core> node tests/futures.layout.mjs  (static server of the repo on :8099)
// NEURO headless e2e (mocked API + fake Gemini Live socket). Runs against a local static server of the repo, or BASE env.
import { chromium, webkit } from 'playwright-core';
import { createRequire } from 'module';
const RANK = createRequire(import.meta.url)('../api/_command.js').rank;
import fs from 'fs';
globalThis.__AR = JSON.parse(fs.readFileSync(new URL('./fixtures/areas.json', import.meta.url), 'utf8'));
globalThis.__FX = JSON.parse(fs.readFileSync(new URL('./fixtures/futures.json', import.meta.url), 'utf8'));
// LONG=1: realistic long analysis (long route names, long claims, many claims, long unbroken tokens like URLs/figures)
if (process.env.LONG) { const FX = globalThis.__FX, L = ' This depends on keeping your outgoings at the level of the last three months, including the irregular annual insurance renewal and the car service, and on your hours at work not dropping below the contracted thirty-seven and a half per week.';
  FX.question = 'Should I leave my permanent role at the hospital trust to go freelance as a data consultant, or stay employed and build it on the side?';
  FX.framing = FX.question;
  FX.routes.forEach((r, i) => { r.name = r.name + (i === 0 ? ' while keeping the permanent contract and evenings' : ''); r.summary = (r.summary || '') + L; r.likely = (r.likely || '') + L; r.upside = (r.upside || '') + L; r.downside = (r.downside || '') + L;
    r.demands = [...(r.demands || []), 'Two evenings a week, every week, for at least nine months, without dropping the gym routine that keeps your sleep on track', 'A separate business account: https://www.gov.uk/set-up-sole-trader/register-for-self-assessment'];
    r.claims = [...(r.claims || []), ...[1, 2, 3, 4, 5].map(k => ({ kind: ['fact', 'assumption', 'opinion', 'general', 'fact'][k - 1], confidence: 'medium', text: 'Claim ' + k + ': ' + L.trim(), sources: ['Lunch Flow · Monzo current account (last 90 days)'], evidence: [{ label: 'Bank', text: 'Average monthly outgoings £2,184.37 across 90 days of transactions' }], would_change: 'A change of contract' }))]; });
  FX.verdict.why = (FX.verdict.why || '') + L + L; FX.verdict.steps = [...(FX.verdict.steps || []), 'Book the conversation with your line manager about compressed hours before the end of January'];
  FX.scanned = [...(FX.scanned || []), ...Array.from({ length: 9 }, (_, k) => ({ name: 'Alternative route number ' + (k + 1) + ' with a long descriptive name', kept: false, reason: 'Ruled out because it needs savings you do not have yet' }))];
}
const BASE = process.env.BASE || 'http://localhost:8099/';
const WK = process.env.BR === 'webkit';
const b = WK ? await createRequire(import.meta.url)('playwright').webkit.launch() : await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const errors = [], posts = [], tokens = [], gets = [];
const ctx = await b.newContext({ ...(WK ? { serviceWorkers: 'block' } : {}), viewport: { width: +(process.env.W||412), height: +(process.env.H||891) }, isMobile: !process.env.DESK, hasTouch: !process.env.DESK, deviceScaleFactor: 1, permissions: WK ? ['geolocation'] : ['microphone', 'camera', 'geolocation'], geolocation: { latitude: 21.4225, longitude: 39.8262 }, timezoneId: 'Asia/Riyadh' });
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
      if (u.searchParams.get('view') === 'task') { const t = (globalThis.__T || {})[u.searchParams.get('id')]; return J(t ? { ...t, updated_at: new Date().toISOString() } : { error: 'not_found' }); }
      if (u.searchParams.get('view') === 'session') return J({ ok: true, session: null });
      if (u.searchParams.get('view') === 'bank') return J({ ok: true, max: 3, free: 3, active: [], vault: [] });
      if (u.searchParams.get('view') === 'due') return J({ due: store.saved ? 1 : 0, items: [] });
      if (u.searchParams.get('view') === 'get') return J(u.searchParams.get('id') === legacy.id ? { ok: true, id: legacy.id, question: legacy.question, created_at: legacy.created_at, routes: [{ name: 'Steady £200/month', summary: 'Auto-save', risk: 'low', reward: 'medium', likelihood: 'high', upside: 'u', downside: 'd', first_step: 'f', evidence: [], assumptions: [] }], recommended: 'Steady £200/month', why: 'fits', simulated_futures: 3000 } : { ...FX, saved: !!store.saved, ...(store.saved || {}), checkins: store.checkins });
      return J({ items: [item, legacy], due: item.due ? 1 : 0, lifetime_simulated: FX.simulated_futures + 3000 });
    }
    if (body.action === 'clarify') { await new Promise(x => setTimeout(x, 300)); return J({ ok: true, question: body.question, framing: 'Go freelance or stay employed?', questions: [{ q: 'How many hours a week could you give it?', why: 'Sets which routes are realistic' }, { q: 'How many months of costs have you saved?', why: 'Runway decides the risk' }], known: ['You sleep about 6.5h on weeknights (F2)'], facts: 6, missing: ['No bank data for this account'] }); }
    if (body.action === 'analyse') { await new Promise(x => setTimeout(x, 900)); return J({ ...FX, question: body.question }); }
    if (body.action === 'session') return J({ ok: true, session: { question: body.question, stage: 'gathering', asked: [], answers: [] }, questions: body.questions || [] });
    if (body.action === 'analyse_start') { const T = globalThis.__T = globalThis.__T || {}; const id = 'task-' + Object.keys(T).length; T[id] = { id, status: 'queued', progress: { step: 'queued', pct: 0 }, q: body.question }; return J(T[id]); }
    if (body.action === 'task_run') { const t = globalThis.__T[body.id]; t.status = 'running'; t.progress = { step: 'Simulating 3 routes', pct: 80 }; await new Promise(x => setTimeout(x, 300)); t.result = { ...FX, question: t.q }; t.status = 'done'; return J({ ok: true }); }
    if (body.action === 'save') { store.saved = { chosen: body.chosen, next_checkin: '2026-12-05', prediction: { route: body.chosen, p_success: 61, p10: -400, p50: 4200, p90: 8800, unit: '£', metric: FX.metric.label, months: 12 } }; return J({ ok: true, saved: true, ...store.saved }); }
    if (body.action === 'checkin') { store.checkins.unshift({ status: body.status, actual_value: body.actual_value || null, note: body.note, created_at: new Date().toISOString() }); return J({ ok: true, status: body.status, weeks: 1, vs: body.actual_value ? { position: 'lower half of the range' } : null, next_checkin: '2026-12-12' }); }
    return J({ ok: true });
  }
  const n = u.searchParams.get('neuro');
  const LP = globalThis.__LP = globalThis.__LP || { id: '44444444-4444-4444-4444-444444444444', topic: 'Compound interest', profile: { level: 'beginner', minutes: 15, mode: 'teaching' }, status: 'active', progress: { done: ['m1l1'], scores: { m1l1: 67 } }, hub: { terms: [{ term: 'Principal', meaning: 'The original sum you save or borrow' }, { term: 'APR', meaning: 'Annual percentage rate' }], notes: [{ text: 'Set up a standing order on payday' }] },
    sources: [{ id: 'S1', type: 'encyclopedia', title: 'Compound interest', publisher: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Compound_interest', retrieved: '2026-12-03' }, { id: 'S2', type: 'scholarly', title: 'The Economic Importance of Financial Literacy: Theory and Evidence', authors: 'Lusardi, Mitchell', year: 2014, publisher: 'Journal of Economic Literature', url: 'https://doi.org/10.1257/jel.52.1.5' }],
    syllabus: { title: 'Money that grows: compound interest for your house deposit', summary: 'You will understand how compounding works and use it to plan your savings.', outcomes: ['Explain compounding in plain words', 'Estimate growth of a regular saving'], modules: [{ id: 'm1', title: 'Foundations', why: 'Everything else builds on this', lessons: [{ id: 'm1l1', title: 'What interest really is', objectives: ['Define interest and principal'], minutes: 15, sources: ['S1'], general: false, content: { sections: [{ heading: 'Interest, simply', text: 'Interest is what you pay to borrow money, or what you earn for lending it, for example to a bank through a savings account. It is usually a percentage of the original sum, the principal.', sources: ['S1'] }, { heading: 'Why it matters for you', text: 'Small differences in rate add up over years, which is why the account you choose for a deposit matters.', sources: ['S2'] }], example: 'You save £200 a month at 4% a year.', key_terms: [{ term: 'Principal', meaning: 'The original sum' }], exercise: 'Find the rate on your current savings account.', quiz: [{ q: 'Interest is best described as…', options: ['The cost of borrowing money', 'A tax on savings', 'A bank fee', 'Inflation'], sources: ['S1'] }, { q: 'The principal is…', options: ['The original sum', 'The interest', 'The rate', 'The fee'], sources: [] }] } }, { id: 'm1l2', title: 'Rates and APR', objectives: ['Read an APR'], minutes: 15, sources: [], general: true }] }, { id: 'm2', title: 'Compounding', why: 'The engine of growth', lessons: [{ id: 'm2l1', title: 'The snowball effect', objectives: ['Explain interest on interest'], minutes: 20, sources: ['S1', 'S2'], general: false }] }] } };
  const AYv = { ref: '94:5', surah: 'Ash-Sharh', arabic: 'فَإِنَّ مَعَ ٱلْعُسْرِ يُسْرًا', english: 'For indeed, with hardship [will be] ease.', link: 'https://quran.com/94/5' };
  if (n === 'deen') return J({ prayers: [['fajr', 'Fajr', '06:12', '06:45', 'verified', 'Verified by Freya · at the masjid'], ['dhuhr', 'Dhuhr', '12:05', '13:15', 'self', 'Self-reported'], ['asr', 'Asr', '14:01', '14:30', 'no_record', 'No record'], ['maghrib', 'Maghrib', '15:52', '15:57', 'now', 'Now · until 17:20'], ['isha', 'Isha', '17:20', '19:45', 'later', 'Later']].map(x => ({ prayer: x[0], name: x[1], start: x[2], jamaah: x[3], state: x[4], label: x[5], jumuah: null })),
    week: [...Array(7)].map((_, k) => ({ day: '2026-12-0' + (k + 1), prayers: ['verified', k % 2 ? 'self' : 'none', 'none', k % 3 ? 'verified' : 'none', 'none'] })), source: 'MahmudSabir (Al Furqan) Masjid', style: 'balanced', reading: { surah: 18, ayah: 10, name: 'Al-Kahf' }, verse: AYv, journey: [] });
  if (n === 'deen_quran' && u.searchParams.get('surah')) return J({ n: 112, name: 'Al-Ikhlaas', meaning: 'Sincerity', arabic_name: 'سُورَةُ الإِخۡلَاصِ', type: 'Meccan', bismillah: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ', source: { name: 'AlQuran.cloud', text: 'Tanzil Uthmani text', translation: 'Saheeh International', audio: 'Mishary Alafasy' }, ayahs: [['قُلْ هُوَ ٱللَّهُ أَحَدٌ', 'Say, "He is Allah, [who is] One,'], ['ٱللَّهُ ٱلصَّمَدُ', 'Allah, the Eternal Refuge.'], ['لَمْ يَلِدْ وَلَمْ يُولَدْ', 'He neither begets nor is born,'], ['وَلَمْ يَكُن لَّهُۥ كُفُوًا أَحَدٌۢ', 'Nor is there to Him any equivalent."']].map((a, i) => ({ n: i + 1, arabic: a[0], english: a[1], audio: 'https://cdn/x.mp3' })) });
  if (n === 'deen_quran') return J({ surahs: [[1, 'Al-Faatiha', 'The Opening', 'سُورَةُ ٱلْفَاتِحَةِ', 7], [2, 'Al-Baqara', 'The Cow', 'سُورَةُ البَقَرَةِ', 286], [18, 'Al-Kahf', 'The Cave', 'سُورَةُ الكَهۡفِ', 110], [112, 'Al-Ikhlaas', 'Sincerity', 'سُورَةُ الإِخۡلَاصِ', 4]].map(x => ({ n: x[0], name: x[1], meaning: x[2], arabic: x[3], ayahs: x[4], type: 'Meccan' })) });
  if (n === 'deen_duas') return J({ duas: [{ ...AYv, ref: '2:201', surah: 'Al-Baqara', title: 'Good in this life and the next', when: 'Any time; a complete dua', arabic: 'رَبَّنَآ ءَاتِنَا فِى ٱلدُّنْيَا حَسَنَةً وَفِى ٱلْءَاخِرَةِ حَسَنَةً وَقِنَا عَذَابَ ٱلنَّارِ', english: 'Our Lord, give us in this world [that which is] good and in the Hereafter [that which is] good and protect us from the punishment of the Fire.' }, { ...AYv, ref: '20:114', title: 'Increase me in knowledge', when: 'Before study or learning' }] });
  if (n === 'deen_dhikr') return J({ dhikr: [{ id: 'after_salah', title: 'After every prayer', steps: [{ phrase: 'SubhanAllah', meaning: 'Glory be to Allah', count: 33 }, { phrase: 'Alhamdulillah', meaning: 'Praise be to Allah', count: 33 }, { phrase: 'Allahu Akbar', meaning: 'Allah is the Greatest', count: 33 }], source: { collection: 'Sahih al-Bukhari', number: 843, link: 'https://sunnah.com/bukhari:843', text: 'Narrated Abu Huraira: … Say "Subhana l-lah", "Al hamdu li l-lah" and "Allahu Akbar" thirty three times each after every (compulsory) prayer.' } }, { id: 'two_words', title: 'Light on the tongue', steps: [{ phrase: 'SubhanAllahi wa bihamdihi, SubhanAllahil-Azim', meaning: 'Glory be to Allah and praise be to Him; glory be to Allah the Magnificent', count: null }], source: { collection: 'Sahih al-Bukhari', number: 6406, link: 'https://sunnah.com/bukhari:6406', text: null } }] });
  if (n === 'deen_support') return J({ ayat: [AYv, { ...AYv, ref: '13:28', surah: "Ar-Ra'd", english: 'Unquestionably, by the remembrance of Allah hearts are assured.' }], help: [{ name: 'Samaritans', detail: 'Free, 24/7, any reason', tel: '116123', label: '116 123' }, { name: 'Emergency', detail: 'If you or someone is in danger', tel: '999', label: '999' }] });
  if (n === 'deen_journey') return J({ items: [{ id: 3, kind: 'reflection', day: '2026-12-03', text: "Grateful for Fajr in jama'ah today; the walk there cleared my head.", by: 'freya' }, { id: 2, kind: 'quran', day: '2026-12-03', text: 'Read Surah Al-Kahf, up to ayah 10' }, { id: 1, kind: 'dhikr', day: '2026-12-02', text: 'After every prayer: 99 remembrances' }], learning: [{ id: LP.id, title: 'The Seerah: the life of the Prophet ﷺ', status: 'active' }] });
  if (n === 'vault_records') return J({ records: [{ area: 'Learning', at: '2026-12-03T10:00:00Z', text: 'Completed "What interest really is" · Compound interest', next: '2026-12-06' }, { area: 'Commitments', at: '2026-12-02T10:00:00Z', text: 'Kept: Send the board pack to Jay' }, { area: 'Deen', at: '2026-12-02', text: 'After every prayer: 99 remembrances' }] });
  if (n === 'las') return J({ programs: [{ id: LP.id, topic: LP.topic, title: LP.syllabus.title, status: 'active', mode: 'teaching', done: 1, total: 3 }, { id: '5', topic: 'Arabic', title: 'Conversational Arabic basics', status: 'building', done: 0, total: 0 }], due: [{ program_id: LP.id, topic: LP.topic, lesson_id: 'm1l1', lesson: 'What interest really is', last_score: 67, due: '2026-12-03' }] });
  if (n === 'las_program') return J({ ok: true, ...LP });
  if (n === 'life') return J({ areas: { physical: { line: 'Short night: today is a 25-minute recovery walk instead of legs.', items: [] }, work: { line: 'Two commitments due before Friday; the board pack is the one at risk.', items: [] }, mind: { line: 'Sleep has been under 6 hours three nights running.', items: [] } }, accountability: [{ id: 1, what: 'Send the board pack to Jay', due_label: 'Fri 4 Dec', overdue: false, from: 'Commitment' }, { id: 2, what: 'Open a savings pot', due_label: 'Tue 1 Dec', overdue: true, from: 'Futures: Save for a house deposit' }], reviews: [{ program_id: LP.id, lesson_id: 'm1l1', lesson: 'What interest really is', topic: 'Compound interest', last_score: 67 }], futures: [{ id: 'f', objective: 'Save for a house deposit by 2028', attention: 'One step has slipped' }], goals: state.goals,
    command: RANK({ acc: [{ id: 1, what: 'Send the board pack to Jay', due_at: new Date(Date.now() + 5 * 36e5).toISOString(), due_label: 'today 17:00', overdue: false, from: 'Commitment' }, { id: 2, what: 'Open a savings pot', due_at: new Date(Date.now() - 50 * 36e5).toISOString(), due_label: 'Tue 1 Dec', overdue: true, from: 'Futures: Save for a house deposit' }, { id: 3, what: 'Book the dentist for a check-up next week', due_at: new Date(Date.now() + 60 * 36e5).toISOString(), due_label: 'Sun 6 Dec', overdue: false, from: 'Commitment' }], reviews: [{ program_id: LP.id, lesson_id: 'm1l1', lesson: 'What interest really is', topic: 'Compound interest', last_score: 67 }], futures: [{ id: 'f', objective: 'Save for a house deposit by 2028', attention: 'One step has slipped', progress: { done: 1, total: 4 } }], brief: [{ domain: 'finance', text: '1 bill due within 3 days (Phone).', evidence: 'bank data', level: 'watch' }], goals: state.goals, traj: { good: [{ label: 'Daily steps', change: '12%', evidence: 'phone awareness' }] }, kept: 2 }) });
  if (n === 'memories') return J({ memories: Array.from({ length: 40 }, (_, i) => ({ id: 100 + i, category: ['work', 'family', 'health', 'deen'][i % 4], content: i === 3 ? 'Prefers to pray Maghrib at the local masjid with his brother when he can' : 'Memory number ' + i + ' about a very long detail that should be clamped to one line in the library list view', source: 'chat', created_at: new Date(Date.now() - i * 864e5).toISOString() })) });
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
// ---- Layout checker: overlap / clipping / horizontal overflow on every page and sheet ----
const OUT = process.env.OUT || '/workspace/neuro-work/shots';
const tag = process.env.TAG || 'm';
const p = await ctx.newPage();
p.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errors.push('console: ' + m.text()); });
if (process.env.MINI) { // Android pop-out Freya (floating panel WebView)
  await p.addInitScript(() => { window.FreyaAndroid = new Proxy({ isApp: () => true }, { get: (t, k) => t[k] || (() => '') }); });
  await p.setViewportSize({ width: 380, height: 150 }); await p.goto(BASE + '?mini=1', { waitUntil: 'load' }); await p.waitForTimeout(2000);
  console.log(await p.evaluate(() => [...document.querySelector('main').children].filter(e => getComputedStyle(e).display !== 'none').map(e => (e.id || e.className) + ':' + Math.round(e.getBoundingClientRect().top) + '/' + Math.round(e.getBoundingClientRect().height)).join(' ')));
  await p.screenshot({ path: '/workspace/neuro-work/shots/mini.png' }); await p.click('#mini-mic'); console.log('mini mute', await p.getAttribute('#mini-mic', 'aria-pressed'), await p.evaluate(() => window.freyaMic.muted())); await p.click('#mini-mic'); console.log('mini unmute', await p.getAttribute('#mini-mic', 'aria-pressed')); console.log('errors', JSON.stringify(errors)); await b.close(); process.exit(0);
}
// Android WebView follows the phone's system font size (textZoom). FONT=1.3 emulates that by scaling every font-size in the stylesheets.
if (process.env.FONT && +process.env.FONT !== 1) await p.addInitScript(k => { addEventListener('DOMContentLoaded', () => { const sc = v => v.replace(/(-?[\d.]+)px/g, (m, n) => (+n * k).toFixed(2) + 'px');
  const walk = rules => { for (const r of rules) { if (r.style && r.style.fontSize && /px/.test(r.style.fontSize)) r.style.fontSize = sc(r.style.fontSize); if (r.cssRules) walk(r.cssRules); } };
  setTimeout(() => { for (const s of document.styleSheets) { try { walk(s.cssRules); } catch (e) {} } document.documentElement.style.fontSize = (16 * k) + 'px'; }, 0); }); }, +process.env.FONT);
await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(1800);
await p.evaluate(() => { const s = document.getElementById('sbtn'); s.hidden = false; s.querySelector('b').textContent = '2/5'; s.classList.add('due'); document.getElementById('notify').hidden = false; document.getElementById('gchip').hidden = false; });
const probs = [];
async function audit(name) {
  await p.waitForTimeout(500);
  const r = await p.evaluate(() => {
    const out = []; const W = innerWidth, H = innerHeight;
    const vis = e => { if (!e) return false; const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
    const box = e => e.getBoundingClientRect();
    if (document.documentElement.scrollWidth > W + 1) out.push('page horizontal overflow ' + document.documentElement.scrollWidth);
    const sheetOpen = !document.getElementById('nx-sheet').hidden;
    const scope = sheetOpen ? document.getElementById('nx-sheet-body') : document.querySelector('main');
    // 1. elements wider than their scroll container / viewport
    scope.querySelectorAll('*').forEach(e => { if (!vis(e)) return; const b = box(e); if (e.closest('.fx-slide:not(.on)')) return; if (b.right > W + 1 || b.left < -1) out.push('off-screen x: ' + (e.id || e.className || e.tagName) + ' ' + Math.round(b.left) + '..' + Math.round(b.right)); });
    // 2. text clipped inside buttons/inputs (scrollWidth > clientWidth) or wrapped button labels
    scope.querySelectorAll('button, .nx-status, .nx-tag, label, a').forEach(e => { if (!vis(e)) return; if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible') out.push('clipped text: ' + (e.id || e.className || e.tagName) + ' "' + e.textContent.trim().slice(0, 30) + '"'); });
    scope.querySelectorAll('button').forEach(e => { if (!vis(e) || e.querySelector('small,strong,div')) return; const cs = getComputedStyle(e); if (!/grid/.test(cs.display) && cs.whiteSpace !== 'normal') { const rg = document.createRange(); rg.selectNodeContents(e); const tops = new Set([...rg.getClientRects()].filter(r => r.width > 1).map(r => Math.round(r.top / 4))); if (tops.size > 1) out.push('wrapped button: "' + e.textContent.trim().slice(0, 30) + '"'); } const b = box(e); if (b.height < 32 && !e.closest('.nx-scale')) out.push('small target: "' + e.textContent.trim().slice(0, 20) + '" ' + Math.round(b.height)); });
    scope.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), textarea, select').forEach(e => { if (!vis(e)) return; const b = box(e), pb = box(e.parentElement); if (b.width < 120) out.push('narrow input ' + (e.id || e.placeholder) + ' ' + Math.round(b.width)); });
    // 3. fixed chrome overlap
    const bar = document.getElementById('appbar'), nav = document.getElementById('n-nav');
    const fixed = [bar, nav, document.getElementById('textbar'), document.getElementById('nx-listen')].filter(vis);
    const known = ['captions', 'fx-sheet', 'appbar', 'n-nav', 'textbar', 'nx-listen', 'nx-guestbar', 'toast', 'nx-sheet', 'bg', 'splash', 'lock'];
    [...document.body.querySelectorAll('*')].forEach(e => { if (!vis(e)) return; const cs = getComputedStyle(e); if (cs.position !== 'fixed' || known.includes(e.id) || e.classList.contains('fx-sheet') || e.classList.contains('fx-ctl') || (e.classList.contains('ls-neural') && cs.pointerEvents === 'none' && e.getAttribute('aria-hidden') === 'true') || e.closest('.fx-ctl') || e.closest('.fx-sheet') || e.closest('#nx-sheet,#appbar,#n-nav,#textbar')) return; const b = box(e); if (b.width * b.height > 100) out.push('stray floating element: #' + (e.id || e.className || e.tagName)); });
    if (!sheetOpen) {
      const bb = box(bar); if (bb.top < 0) out.push('appbar above viewport');
      // children of app bar must not overlap each other
      const kids = [...bar.querySelectorAll('.nx-brand, .nx-actions > *')].filter(vis);
      for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) { const a = box(kids[i]), c = box(kids[j]); if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1 && !kids[i].contains(kids[j]) && !kids[j].contains(kids[i])) out.push('appbar overlap: ' + (kids[i].id || kids[i].className) + ' × ' + (kids[j].id || kids[j].className)); }
      [...bar.querySelectorAll('*')].filter(vis).forEach(e => { const b = box(e); if (b.bottom > bb.bottom + 1 || b.top < bb.top - 1) out.push('appbar child spills: ' + (e.id || e.className || e.tagName)); });
      // last content must be reachable above the nav: scroll to bottom, check
      const m = document.querySelector('main'); m.scrollTop = m.scrollHeight;
      const nb = vis(nav) ? box(nav).top : H; const tb = vis(document.getElementById('textbar')) ? box(document.getElementById('textbar')).top : nb;
      const lastEls = [...m.querySelectorAll('.nx-card, #nx-root > *, .nx-command, .nx-quick, #nx-prompts > *')].filter(vis);
      lastEls.forEach(e => { const b = box(e); if (b.bottom > Math.min(nb, tb) + 1 && b.top < H) out.push('content hidden behind nav/composer: ' + (e.id || e.className) + ' bottom=' + Math.round(b.bottom) + ' navTop=' + Math.round(Math.min(nb, tb))); });
      m.scrollTop = 0;
      // content under app bar at scroll 0
      const firstEls = [...m.children].filter(e => e !== bar && vis(e));
      firstEls.forEach(e => { const b = box(e); if (b.top < bb.bottom - 1 && b.bottom > bb.top && getComputedStyle(e).position !== 'fixed') out.push('under appbar: ' + (e.id || e.className || e.tagName)); });
    } else {
      const sh = document.querySelector('.nx-sheet-in'), hb = box(document.querySelector('.nx-sheet-head'));
      if (hb.top < 0) out.push('sheet head off top');
      const body = document.getElementById('nx-sheet-body'); if (body.scrollWidth > body.clientWidth + 1) out.push('sheet horizontal overflow');
    }
    return out;
  });
  const uniq = [...new Set(r)];
  uniq.forEach(x => probs.push(name + ': ' + x));
  await p.screenshot({ path: `${OUT}/${tag}-${name}.png` });
  console.log((uniq.length ? '✘ ' : '✔ ') + name + (uniq.length ? '\n   ' + uniq.slice(0, 12).join('\n   ') : ''));
}
const go = async pg => { await p.evaluate(pg => (pg === 'settings' ? document.getElementById('n-settings') : document.querySelector(`#n-nav [data-page=${pg}]`)).click(), pg); await p.waitForTimeout(700); };
// ---- Portrait presentation: every slide, every element, at this width ----
const require_diag = fs.readFileSync('/tmp/diag.js', 'utf8');
// ---- the presentation: every page, every element ----
const W0 = +(process.env.W || 412), FT = process.env.FONT || '1';
await p.evaluate(() => sessionStorage.setItem('fx-noauto', '1'));
await go('futures'); await p.waitForTimeout(1500);
const T = (n, a) => p.evaluate(([n, a]) => window.freyaFutures.tool(n, a), [n, a]);
await T('futures_prepare', { question: 'Should I go freelance or stay employed?' }); await p.waitForSelector('.fx-gather', { timeout: 5000 });
await T('futures_build', { question: 'Should I go freelance or stay employed?', answers: [] }); await p.waitForSelector('#pz', { timeout: 15000 });
if (process.env.LIVE) { await p.click('#fx-narr'); await p.waitForTimeout(2500); }
const nS = await p.evaluate(() => window.freyaFutures.state().slides.length);
for (let i = 0; i < nS; i++) {
  if (i) { await p.click('#fx-next'); await p.waitForTimeout(250); }
  const r = await p.evaluate(() => {
    const out = [], W = document.documentElement.clientWidth, H = innerHeight, pz = document.getElementById('pz'), m = pz.closest('main'), bar = document.getElementById('pz-bar'), nav = document.getElementById('n-nav');
    const vis = e => { if (e.closest && e.closest('details:not([open])') && !e.closest('summary') && e.tagName !== 'DETAILS') return false; const s = getComputedStyle(e); const b = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
    const nm = e => (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : '') + '<' + e.tagName.toLowerCase() + '>' + (e.textContent || '').trim().slice(0, 30);
    if (vis(nav)) out.push('main navigation still visible');
    if (!vis(bar)) out.push('control bar missing');
    if (document.documentElement.scrollWidth > W) out.push('document scrollWidth ' + document.documentElement.scrollWidth + ' > ' + W);
    if (m.scrollWidth > m.clientWidth) out.push('main scrollWidth ' + m.scrollWidth + ' > ' + m.clientWidth);
    const all = [...document.querySelectorAll('#pz, #pz *, #pz-bar, #pz-bar *, #appbar *')].filter(vis);
    for (const st of [0, 1]) { m.scrollTop = st ? m.scrollHeight : 0;
      all.forEach(e => { const b = e.getBoundingClientRect(), cs = getComputedStyle(e);
        if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && !/^(auto|scroll)$/.test(cs.overflowX)) out.push('clipped/overflowing ' + nm(e) + ' ' + e.scrollWidth + '>' + e.clientWidth);
        if (e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 0 && /hidden|clip/.test(cs.overflowY) && e.tagName !== 'DETAILS') out.push('clipped vertically ' + nm(e));
        if (b.right > W + 0.5 || b.left < -0.5) out.push('beyond viewport ' + nm(e) + ' ' + Math.round(b.left) + '..' + Math.round(b.right));
        if (e.matches('#pz-bar button') && (b.top < bar.getBoundingClientRect().top - 0.5 || b.bottom > H + 0.5)) out.push('control outside its bar ' + nm(e));
      });
    }
    // controls never over content: at the end of the page, all content sits above the bar (and above captions when live)
    m.scrollTop = m.scrollHeight; const bt = bar.getBoundingClientRect().top, cap = document.getElementById('captions'), live = document.body.classList.contains('fx-live');
    const capTop = live && cap && vis(cap) ? cap.getBoundingClientRect().top : bt;
    const last = [...pz.querySelectorAll('*')].filter(vis).reduce((a, e) => Math.max(a, e.getBoundingClientRect().bottom), 0);
    if (last > Math.min(bt, capTop) + 0.5) out.push('content under the controls/captions at the end (' + Math.round(last) + ' > ' + Math.round(Math.min(bt, capTop)) + ')');
    const ab = document.getElementById('appbar'), room = bt - (vis(ab) ? ab.getBoundingClientRect().bottom : 0);
    if (room < H * 0.45) out.push('only ' + Math.round(room) + 'px for content between app bar and controls');
    m.scrollTop = 0;
    return { out: [...new Set(out)].slice(0, 10), room: Math.round(room), bar: Math.round(bar.offsetHeight), title: document.getElementById('pz-title').textContent, pos: document.getElementById('fx-pos').textContent };
  });
  if (r.out.length) probs.push(`w${W0} f${FT} page ${i + 1}: ` + r.out.join('; '));
  console.log((r.out.length ? '✘ ' : '✔ ') + `${r.pos} "${r.title}" (content area ${r.room}px, bar ${r.bar}px)` + (r.out.length ? '\n   ' + r.out.join('\n   ') : ''));
  if (!process.env.NOSHOT) { await p.screenshot({ path: `${OUT}/${tag}-w${W0}-f${FT}-p${i + 1}.png` });
    await p.evaluate(() => { const m = document.querySelector('main'); m.scrollTop = m.scrollHeight; }); await p.waitForTimeout(100);
    await p.screenshot({ path: `${OUT}/${tag}-w${W0}-f${FT}-p${i + 1}-end.png` }); }
}
// functional: exit brings the nav back; Futures Bank list still opens
await p.click('#pz-exit'); await p.waitForTimeout(500);
const back = await p.evaluate(() => ({ nav: getComputedStyle(document.getElementById('n-nav')).display !== 'none', bar: !document.getElementById('pz-bar') || document.getElementById('pz-bar').hidden, present: document.body.classList.contains('fx-present') }));
if (!back.nav || !back.bar || back.present) probs.push('exit did not restore the navigation ' + JSON.stringify(back));
console.log((back.nav && back.bar && !back.present ? '✔' : '✘') + ' exit restores the main navigation');
if (errors.length) probs.push(...errors);
console.log(probs.length ? `\n${probs.length} PRESENT PROBLEMS (w${W0} f${FT})` : `\nPRESENT CLEAN (w${W0} f${FT}, ${nS} pages)`);
await b.close(); process.exit(probs.length ? 1 : 0);
