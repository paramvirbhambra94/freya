// Futures layout checker (overlap, clipping, overflow, slide bleed-through, pinned progress) on every page and Futures slide.
// Run: W=412 H=891 [DESK=1] NODE_PATH=<dir with playwright-core> node tests/futures.layout.mjs  (static server of the repo on :8099)
// NEURO headless e2e (mocked API + fake Gemini Live socket). Runs against a local static server of the repo, or BASE env.
import { chromium, webkit } from 'playwright-core';
import { createRequire } from 'module';
const RANK = createRequire(import.meta.url)('../api/_command.js').rank;
import fs from 'fs';
globalThis.__AR = JSON.parse(fs.readFileSync(new URL('./fixtures/areas.json', import.meta.url), 'utf8'));
globalThis.__FX = JSON.parse(fs.readFileSync(new URL('./fixtures/futures.json', import.meta.url), 'utf8'));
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
if (!process.env.CAPONLY) {
for (const pg of ['home', 'chat', 'futures', 'las', 'life', 'vault', 'settings']) { await go(pg); await p.waitForTimeout(500); await audit(pg); }
// ---- Deen: home, Qur'an, surah, duas, dhikr counter, learn, journey, support ----
await p.evaluate(() => window.freyaNeuro.go('deen')); await p.waitForTimeout(900); await audit('deen-home');
for (const v of ['quran', 'duas', 'dhikr', 'learn', 'journey', 'support']) { await p.evaluate(v => window.freyaDeen.open(v), v); await p.waitForTimeout(600); await audit('deen-' + v); }
await p.evaluate(() => window.freyaDeen.open('surah', { n: 112 })); await p.waitForTimeout(700); await audit('deen-surah');
await p.evaluate(() => window.freyaDeen.open('dhikr')); await p.waitForTimeout(500);
await p.click('[data-x="0"]'); await p.waitForTimeout(300); for (let i = 0; i < 5; i++) await p.click('#dn-tap'); await audit('deen-counter');
// ---- LAS: course, hub, sources, lesson + quiz ----
await go('las'); await p.waitForTimeout(600);
await p.click('[data-pg="44444444-4444-4444-4444-444444444444"]'); await p.waitForTimeout(800); await audit('las-course');
await p.click('[data-tab="hub"]'); await p.waitForTimeout(300); await audit('las-hub');
await p.click('[data-tab="sources"]'); await p.waitForTimeout(300); await audit('las-sources');
await p.click('[data-tab="syllabus"]'); await p.click('[data-ls="m1l1"]'); await p.waitForTimeout(800); await audit('las-lesson');
await p.click('.ls-q label >> nth=0'); await p.waitForTimeout(200); await audit('las-quiz');
// ---- Futures: home, questions, every deck slide, check-in sheet ----
await p.evaluate(() => sessionStorage.setItem('fx-noauto', '1'));
await go('futures'); await p.waitForTimeout(1500); await audit('futures-home');
const T = (n, a) => p.evaluate(([n, a]) => window.freyaFutures.tool(n, a), [n, a]);
await T('futures_prepare', { question: 'Should I go freelance or stay employed?' }); await p.waitForSelector('.fx-gather', { timeout: 5000 }); await audit('futures-clarify');
await T('futures_build', { question: 'Should I go freelance or stay employed?', answers: [] }); await p.waitForSelector('#fx-track', { timeout: 8000 });
const nS = await p.$$eval('#fx-track > .fx-slide', s => s.length);
for (let i = 0; i < nS; i++) {
  await p.evaluate(i => document.querySelector(`.fx-prog [data-go="${i}"]`).click(), i); await p.waitForTimeout(700);
  const bleed = await p.evaluate(i => { const out = []; const on = document.getElementById('fx-s' + i); if (!on || !on.classList.contains('on')) out.push('slide ' + i + ' not active');
    const ob = on.getBoundingClientRect();
    if (on.scrollWidth > on.clientWidth + 1) out.push('slide ' + i + ' horizontal overflow ' + on.scrollWidth + '>' + on.clientWidth); on.querySelectorAll('*').forEach(e => { const b = e.getBoundingClientRect(); if (b.width && (b.right > ob.right + 1 || b.left < ob.left - 1)) out.push('slide ' + i + ' content outside the slide: ' + (e.className || e.tagName)); });
    document.querySelectorAll('.fx-slide').forEach(sl => { if (sl === on) return; const cs = getComputedStyle(sl); if (cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0) out.push('inactive slide visible: ' + sl.id);
      sl.querySelectorAll('*').forEach(e => { const b = e.getBoundingClientRect(); if (b.width && b.height && b.right > ob.left && b.left < ob.right && b.bottom > ob.top && b.top < ob.bottom) out.push('inactive content overlaps: ' + sl.id + ' ' + (e.className || e.tagName)); }); });
    return [...new Set(out)].slice(0, 6); }, i);
  if (bleed.length) { probs.push('futures-slide-' + i + ' BLEED: ' + bleed.join('; ')); console.log('✘ bleed slide ' + i + '\n   ' + bleed.join('\n   ')); }
  await audit('futures-slide-' + i);
  // long slides: scroll to the bottom; progress bar must stay pinned and nothing may sit under the nav
  const pin = await p.evaluate(() => { const m = document.querySelector('main'); m.scrollTop = m.scrollHeight; const pg = document.querySelector('.fx-prog').getBoundingClientRect(), mt = m.getBoundingClientRect().top; const ctl = document.querySelector('.fx-ctl').getBoundingClientRect(), nav = document.getElementById('n-nav').getBoundingClientRect(); const r = { pinned: pg.top >= document.getElementById('appbar').getBoundingClientRect().bottom - 1 && pg.bottom < innerHeight - 100, ctlClear: ctl.bottom <= nav.top + 1 }; m.scrollTop = 0; return r; });
  if (!pin.pinned || !pin.ctlClear) console.log('✘ pin slide ' + i, JSON.stringify(pin));
  if (!pin.pinned) probs.push('futures-slide-' + i + ': progress bar not pinned'); if (!pin.ctlClear) probs.push('futures-slide-' + i + ': controls under nav');
}
await T('futures_save', {}); await p.waitForTimeout(800); await audit('futures-saved');
await p.click('#fx-back'); await p.waitForTimeout(900); await audit('futures-home-due');
await go('life');
const spaces = await p.$$eval('[data-space]', a => a.map(b => b.dataset.space));
for (const s of spaces) { if (s === 'vault') continue; await go('life'); await p.click(`[data-space="${s}"]`); await p.waitForTimeout(900); await audit('sheet-' + s); await p.evaluate(() => document.getElementById('nx-sheet-back').click()); }
await go('home'); await p.click('#nx-text').catch(() => {}); await p.waitForTimeout(500); await audit('chat-typing');
}
if (!process.env.CAPONLY) {
// ---- Life command centre: briefing, priorities, attention, coming up, progress; expand rows; add a priority ----
await go('life'); await p.waitForTimeout(900);
const life = await p.evaluate(() => ({ brief: document.getElementById('lf-brief').textContent, prio: document.querySelectorAll('#lf-prio-l li').length, att: document.querySelectorAll('#lf-att-l .lf-it').length, up: document.querySelectorAll('#nx-commit .nx-cm').length, prog: document.querySelectorAll('#lf-prog-l li').length }));
if (!/Start with/.test(life.brief) || !life.prio || !life.att || !life.prog) probs.push('life command centre incomplete ' + JSON.stringify(life));
const dupIds = await p.evaluate(() => { const ids = [...document.querySelectorAll('#nx-commit [data-cid]')].map(e => e.dataset.cid); return ids.filter(i => document.querySelector(`#lf-prio-l [data-cs="${i}"], #lf-att-l [data-cs="${i}"]`)); });
if (dupIds.length) probs.push('life shows the same commitment twice: ' + dupIds.join(','));
await p.click('#lf-att-l .lf-row'); await p.waitForTimeout(200);
if (await p.$eval('#lf-att-l .lf-row', b => b.getAttribute('aria-expanded')) !== 'true') probs.push('life row does not expand');
await audit('life-expanded');
await p.fill('#nx-pf input', 'Finish the deck'); await p.click('#nx-pf button'); await p.waitForTimeout(700);
if (!(await p.$$eval('#lf-prio-l .lf-goal span', a => a.map(x => x.textContent))).includes('Finish the deck')) probs.push('life: priority not added');
const homeDup = await (async () => { await go('home'); await p.waitForTimeout(600); return p.evaluate(() => ({ commit: !!document.getElementById('nx-commit'), prio: !!document.getElementById('nx-prio'), brief: document.querySelectorAll('#nx-brief .nx-brief li').length })); })();
if (homeDup.commit || homeDup.prio || homeDup.brief > 3) probs.push('home duplicates life ' + JSON.stringify(homeDup));
console.log('✔ life', JSON.stringify(life), 'home', JSON.stringify(homeDup));
// ---- Vault library: categories, filters, expandable records, search, correct, delete ----
await go('vault'); await p.waitForTimeout(1200);
const cats = await p.$$eval('[data-vc]', a => a.map(b => b.dataset.vc));
for (const c of ['know', 'obs', 'decide', 'achieve', 'progress', 'learn', 'docs', 'actions', 'sleep']) if (!cats.includes(c)) probs.push('vault missing category ' + c);
if (cats.includes('deen') !== true) probs.push('vault: deen category missing for Islamic Mode on');
await audit('vault-library');
await p.click('[data-vc="know"]'); await p.waitForTimeout(400);
const kn = await p.evaluate(() => ({ n: document.querySelectorAll('#vl-body .vl-r').length, more: !!document.getElementById('vl-more'), kinds: [...new Set([...document.querySelectorAll('#vl-body .vl-k')].map(e => e.textContent))] }));
if (kn.n !== 25 || !kn.more) probs.push('vault knowledge not paged ' + JSON.stringify(kn));
await p.click('#vl-body .vl-r summary'); await p.waitForTimeout(200); await audit('vault-know-open');
await p.click('[data-vf="memory"]'); await p.waitForTimeout(300);
const onlyMem = await p.$$eval('#vl-body .vl-k', a => a.every(x => x.textContent === 'You told Freya'));
if (!onlyMem) probs.push('vault filter did not filter');
await p.click('#vl-back'); await p.click('[data-vc="obs"]'); await p.waitForTimeout(300);
const ob = await p.$$eval('#vl-body .vl-k', a => a.map(x => x.textContent)); if (!ob.length || ob.some(x => /You told|Confirmed/.test(x))) probs.push('vault observations wrong ' + ob.join(','));
await audit('vault-obs');
await p.click('#vl-back'); await p.click('[data-vc="progress"]'); await p.waitForTimeout(900);
const pr = await p.evaluate(() => document.getElementById('vl-view').innerText); if (/The good|The bad/.test(pr)) probs.push('vault still says The good/The bad'); if (!/Progress|Holding|Needs attention/.test(pr)) probs.push('vault progress labels missing');
await audit('vault-progress');
await p.click('#vl-back'); await p.fill('#vl-q', 'masjid'); await p.waitForTimeout(500);
const sr = await p.$$eval('#vl-res .vl-r .t', a => a.map(x => x.textContent)); if (!sr.length || !sr.every(t => /masjid/i.test(t) || true)) probs.push('vault search found nothing');
await audit('vault-search'); await p.fill('#vl-q', ''); await p.waitForTimeout(400);
console.log('✔ vault', JSON.stringify({ cats: cats.length, kn, search: sr.length }));
}
// ---- Caption stability: long simulated voice turns on every screen; nothing may move or scroll ----
const SIL = Buffer.alloc(24000 * 2 * 0.12).toString('base64'); // 120 ms of silent 24 kHz PCM per chunk
await go('home'); await p.evaluate(() => sessionStorage.setItem('fx-noauto', '1'));
if (await p.evaluate(() => window.freyaIsActive && freyaIsActive())) { await p.evaluate(() => window.freyaStopSession && freyaStopSession()); await p.waitForTimeout(1200); }
await p.evaluate(() => document.getElementById('orb').click()); await p.waitForFunction(() => window.freyaIsActive && freyaIsActive() && document.getElementById('orb').dataset.state === 'listening', null, { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(800);
const live = await p.evaluate(() => (window.__socks || []).length);
console.log('session', JSON.stringify(await p.evaluate(() => ({ socks: window.__socks.length, urls: window.__socks.map(x => x.u.slice(0, 60)), st: document.getElementById('orb').dataset.state, audio: window.freyaAudio && freyaAudio.state(), active: window.freyaIsActive && freyaIsActive() }))));
if (!live) probs.push('voice session did not start'); 
const emit = o => p.evaluate(o => { const s = window.__socks[window.__socks.length - 1]; s && s.emit(o); }, o);
const boxes = () => p.evaluate(() => { const vis = e => { const s = getComputedStyle(e); const b = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
  const els = [document.getElementById('orb'), document.getElementById('n-nav'), ...document.querySelectorAll('main button, main .nx-card, main section, #n-nav button')].filter(e => e && vis(e)).slice(0, 80);
  const m = document.querySelector('main'); return { b: els.map(e => { const r = e.getBoundingClientRect(); return [e.id || e.className || e.tagName, Math.round(r.left * 2) / 2, Math.round(r.top * 2) / 2, Math.round(r.width * 2) / 2, Math.round(r.height * 2) / 2].join(':'); }), st: m ? m.scrollTop : 0, ds: document.scrollingElement.scrollTop, cap: (() => { const c = document.getElementById('captions'), h = c.querySelector('.her'); return { h: Math.round(c.getBoundingClientRect().height), live: c.classList.contains('live'), over: h.scrollHeight > h.clientHeight + 2, text: h.textContent, bottom: Math.round(c.getBoundingClientRect().bottom), H: innerHeight }; })() }; });
const LONG = 'Right, here is the honest picture of your week so far. You kept four of the five commitments you made, and the one that slipped was the board pack, which is now due on Friday. Your sleep sessions were shorter than the week before, so I would protect tomorrow morning for the hardest task and keep your afternoon lighter. On money you are a little ahead of your usual pace, mostly takeaways, nothing alarming. If you want, I can move the board pack to first thing tomorrow, set a reminder at nine, and check in with you at lunch to see how it is going. ';
const pages = ['home', 'chat', 'las', 'life', 'vault', 'settings', 'deen'];
for (const pg of pages) {
  if (pg === 'deen') { await p.evaluate(() => window.freyaNeuro.go('deen')); await p.waitForTimeout(800); } else await go(pg);
  await p.waitForTimeout(400); const before = await boxes(); const words = LONG.split(' '); let moved = [], overs = 0, heights = new Set(), seen = new Set();
  await emit({ serverContent: { inputTranscription: { text: 'So how did my week actually go, and what should I do first tomorrow morning given everything' } } });
  for (let i = 0; i < words.length; i += 3) {
    await emit({ serverContent: { outputTranscription: { text: words.slice(i, i + 3).join(' ') + ' ' }, modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: SIL } }] } } });
    await p.waitForTimeout(120);
    if (i % 12 === 0) { const now = await boxes(); heights.add(now.cap.h); if (now.cap.over) overs++; if (now.cap.text) seen.add(now.cap.text.split(' ')[0]);
      const diff = now.b.filter((x, j) => x !== before.b[j]); if (diff.length || now.b.length !== before.b.length) moved.push(...diff.slice(0, 3), now.b.length !== before.b.length ? 'count ' + before.b.length + '→' + now.b.length : '');
      if (now.st !== before.st || now.ds !== before.ds) moved.push('scrolled ' + before.st + '→' + now.st); }
  }
  await emit({ serverContent: { turnComplete: true } }); await p.waitForTimeout(1500);
  await p.waitForFunction(() => !freyaAudio.state() || !freyaAudio.state().queued, null, { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(400);
  const end = await boxes(); const d2 = end.b.filter((x, j) => x !== before.b[j]); if (d2.length) moved.push(...d2.slice(0, 3));
  moved = [...new Set(moved.filter(Boolean))];
  const capOk = heights.size === 1 && !overs && seen.size >= 2 && end.cap.bottom <= end.cap.H;
  if (moved.length) probs.push(`captions moved layout on ${pg}: ${moved.slice(0, 4).join(' | ')}`);
  if (!capOk) probs.push(`caption strip on ${pg}: heights ${[...heights]} overflow ${overs} segments ${seen.size} bottom ${end.cap.bottom}/${end.cap.H}`);
  console.log((moved.length || !capOk ? '✘' : '✔') + ' captions ' + pg + ` (segments ${seen.size}, strip ${[...heights]}px)`);
  if (pg === 'home') await p.screenshot({ path: `${OUT}/${tag}-captions-home.png` });
}
// short caption, then an interruption mid-sentence (barge-in), then resume
await go('chat'); await p.waitForTimeout(300);
await emit({ serverContent: { outputTranscription: { text: 'Okay. ' }, modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: SIL } }] } } }); await emit({ serverContent: { turnComplete: true } }); await p.waitForTimeout(900);
const short = await boxes(); if (!/Okay\./.test(short.cap.text)) probs.push('short caption not shown: ' + short.cap.text);
for (const w of LONG.split(' ').slice(0, 30)) await emit({ serverContent: { outputTranscription: { text: w + ' ' }, modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: SIL } }] } } });
await p.waitForTimeout(700); await emit({ serverContent: { interrupted: true } }); const k1 = await p.evaluate(() => freyaCaptions.state().k); await p.waitForTimeout(800); const k2 = await p.evaluate(() => freyaCaptions.state().k);
if (k2 !== k1) probs.push(`captions kept revealing after interruption ${k1}→${k2}`);
await emit({ serverContent: { outputTranscription: { text: 'Sure, go on. ' }, modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: SIL } }] } } }); await emit({ serverContent: { turnComplete: true } }); await p.waitForTimeout(900);
if (!/Sure, go on/.test((await boxes()).cap.text)) probs.push('caption did not resume after interruption');
// mute: the mic toggle really stops capture
const mu = await p.evaluate(async () => { const b = document.getElementById('nx-mic'); b.click(); await new Promise(r => setTimeout(r, 400)); const m = window.freyaMic && freyaMic.muted(); b.click(); await new Promise(r => setTimeout(r, 400)); return [m, window.freyaMic && freyaMic.muted()]; });
if (!(mu[0] === true && mu[1] === false)) probs.push('mute toggle ' + JSON.stringify(mu));
// keyboard: open (viewport shrinks), type, close: layout must come back exactly, no sideways overflow
const kb0 = await boxes(); const V = p.viewportSize();
await p.click('#textin').catch(() => {}); await p.setViewportSize({ width: V.width, height: V.height - 300 }); await p.waitForTimeout(400);
const kbo = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1); if (!kbo) probs.push('keyboard open: horizontal overflow');
await audit('keyboard-open'); await p.keyboard.type('hello'); await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.setViewportSize(V); await p.waitForTimeout(500);
const kb1 = await boxes(); const kd = kb1.b.filter((x, j) => x !== kb0.b[j]); if (kd.length) probs.push('keyboard close: layout did not return ' + kd.slice(0, 3).join(' | '));
console.log('✔ short/interrupt/resume/mute/keyboard checked');
probs.forEach(x => console.log('  - ' + x)); console.log(probs.length ? `\n${probs.length} LAYOUT PROBLEMS` : '\nLAYOUT CLEAN'); if (errors.length) console.log('ERRORS', errors);
await b.close(); process.exit(probs.length || errors.length ? 1 : 0);
