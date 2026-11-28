// Commitment tracker, weekly review and "Why?" corrections against the in-memory PostgREST + Gemini stub.
// Run: node --test tests/
process.env.SUPABASE_SECRET_KEY = 'sb_secret_test'; process.env.GEMINI_API_KEY = 'test'; process.env.LUNCHFLOW_API_KEY = '';
const test = require('node:test'), assert = require('node:assert');
const { makeMock } = require('./pgmock');
const mock = makeMock(); global.fetch = mock;
const { als, ownerCtx, runAs } = require('../api/_db');
const C = require('../api/_commit'), R = require('../api/_review'), N = require('../api/_neuro');
als.enterWith(ownerCtx());
const T = mock.tables;
const reset = () => { for (const k of Object.keys(T)) delete T[k]; T.profile = []; T.habits = []; T.habit_logs = []; mock.geminiReply = null; mock.gemini.length = 0; };
const claimSet = new Set(); const claim = async k => { if (claimSet.has(k)) return false; claimSet.add(k); return true; };

test('parseWhen: weekdays, tomorrow, times, durations, dates, BST, past times roll to tomorrow', () => {
  const sat = new Date('2026-11-28T14:30:00Z'); // Sat 14:30 UK (GMT)
  assert.deepEqual(C.parseWhen("I'll send that email on Thursday", sat).due_at, '2026-12-03T17:00:00.000Z');
  assert.equal(C.parseWhen("I'll send that email on Thursday", sat).all_day, true);
  assert.equal(C.parseWhen("I'll call mum tomorrow", sat).due_at.slice(0, 10), '2026-11-29');
  assert.equal(C.parseWhen('remind me to pay rent at 3pm', sat).due_at, '2026-11-28T15:00:00.000Z');
  assert.equal(C.parseWhen('text Jay at 9:30', sat).due_at, '2026-11-29T09:30:00.000Z', 'time already passed today -> tomorrow');
  assert.equal(C.parseWhen('in 2 hours', sat).due_at, '2026-11-28T16:30:00.000Z');
  assert.equal(C.parseWhen('finish the report by Friday 5pm', sat).due_at, '2026-12-04T17:00:00.000Z');
  assert.equal(C.parseWhen('send invoice on 5th December', sat).due_at.slice(0, 10), '2026-12-05');
  assert.equal(C.parseWhen('this saturday', sat).due_at.slice(0, 10), '2026-11-28');
  assert.equal(C.parseWhen('on saturday', sat).due_at.slice(0, 10), '2026-12-05');
  assert.equal(C.parseWhen('gym tonight', sat).due_at, '2026-11-28T20:00:00.000Z');
  assert.equal(C.parseWhen('nothing here', sat), null);
  // British Summer Time: 9am UK = 08:00Z
  assert.equal(C.parseWhen('tomorrow at 9am', new Date('2026-06-10T10:00:00Z')).due_at, '2026-06-11T08:00:00.000Z');
  // other zones
  assert.equal(C.parseWhen('tomorrow at 9am', sat, 'America/New_York').due_at, '2026-11-29T14:00:00.000Z');
  assert.ok(C.looksLikeCommitment("I'll call mum tomorrow") && !C.looksLikeCommitment('the weather is nice'));
  assert.equal(C.cleanWhat("I'll send that email on Thursday", C.parseWhen("I'll send that email on Thursday", sat).matched), 'Send that email');
});

test('commitments: typed text -> tracked with why (quote, sources with dates, confidence); duplicates ignored', async () => {
  reset();
  const now = new Date('2026-11-28T14:30:00Z');
  const r = await C.add({ text: "I'll send that email to Jay on Thursday", source: 'typed' }, { now });
  assert.ok(r.ok && !r.duplicate);
  assert.equal(r.commitment.what, 'Send that email to Jay');
  assert.equal(r.commitment.due_at, '2026-12-03T17:00:00.000Z');
  assert.match(r.confirm, /Thu 3 Dec/);
  const w = r.commitment.why;
  assert.match(w.reason, /You said: "I'll send that email to Jay on Thursday"/);
  assert.ok(w.sources.length === 2 && w.sources.every(s => s.label && s.at) && w.confidence === 'high');
  const again = await C.add({ text: "I'll send that email to Jay on Thursday", source: 'typed' }, { now });
  assert.ok(again.ok && again.duplicate); assert.equal(T.neuro_commitments.length, 1);
  const tool = await C.add({ what: 'Call mum', when: 'tomorrow', quote: "I'll ring mum tomorrow", source: 'voice' }, { now });
  assert.equal(tool.commitment.due_at.slice(0, 10), '2026-11-29');
  const past = await C.add({ what: 'Stretch', when: 'in 2 hours' }, { now: new Date() });
  assert.ok(past.ok);
  const l = await C.list(); assert.equal(l.open.length, 3);
});

test('commitments: reply box understands done / not yet + new time / drop', async () => {
  reset();
  const a = await C.add({ what: 'Send the proposal', when: 'in 2 hours', quote: 'x' });
  let r = await C.reply({ id: a.commitment.id, text: 'Not yet, tomorrow at 10am' });
  assert.equal(r.status, 'open'); assert.match(r.reply, /Moved to/);
  r = await C.reply({ id: a.commitment.id, text: 'Done, sent it' });
  assert.equal(r.status, 'done'); assert.ok(T.neuro_commitments[0].done_at);
  const b = await C.add({ what: 'Book MOT', when: 'next week', quote: 'y' });
  r = await C.reply({ id: b.commitment.id, text: 'drop it, sold the car' }); assert.equal(r.status, 'dropped');
});

test('nudges: before due and after due, once each; quiet hours, private mode and the daily cap respected', async () => {
  reset(); claimSet.clear();
  const sent = []; const push = async m => { sent.push(m); return 1; };
  const now = new Date('2026-11-28T14:30:00Z');
  T.neuro_commitments = [
    { id: 1, what: 'Call the bank', status: 'open', due_at: '2026-11-28T15:00:00.000Z', all_day: false, tz: 'Europe/London', created_at: '2026-11-28T10:00:00.000Z' },
    { id: 2, what: 'Send invoice', status: 'open', due_at: '2026-11-28T13:30:00.000Z', all_day: false, tz: 'Europe/London', created_at: '2026-11-28T09:00:00.000Z' },
    { id: 3, what: 'Pay rent', status: 'done', due_at: '2026-11-28T15:00:00.000Z', all_day: false, tz: 'Europe/London', created_at: '2026-11-28T09:00:00.000Z' }
  ];
  const out = await C.tick(claim, push, now);
  assert.deepEqual(out.sort(), ['commit:ask:2', 'commit:nudge:1']);
  assert.match(sent.find(m => m.url === '/?commit=1').title, /Coming up: Call the bank/);
  assert.match(sent.find(m => m.url === '/?commit=2').title, /^Did you send invoice\?/);
  assert.equal((await C.tick(claim, push, now)).length, 0, 'never twice');
  // quiet hours (23:00 UK)
  T.neuro_commitments.push({ id: 4, what: 'Late thing', status: 'open', due_at: '2026-11-28T23:20:00.000Z', all_day: false, tz: 'Europe/London', created_at: '2026-11-28T09:00:00.000Z' });
  assert.deepEqual(await C.tick(claim, push, new Date('2026-11-28T23:00:00Z')), { held: 'quiet_hours' });
  // daily cap: 2 already sent today, so only 1 more
  T.neuro_commitments.push({ id: 5, what: 'A', status: 'open', due_at: '2026-11-28T17:30:00.000Z', all_day: false, tz: 'Europe/London', created_at: '2026-11-28T09:00:00.000Z' }, { id: 6, what: 'B', status: 'open', due_at: '2026-11-28T17:35:00.000Z', all_day: false, tz: 'Europe/London', created_at: '2026-11-28T09:00:00.000Z' });
  T.neuro_commitments.filter(c => c.nudged_at || c.asked_at).forEach(c => { if (c.nudged_at) c.nudged_at = '2026-11-28T14:30:00.000Z'; if (c.asked_at) c.asked_at = '2026-11-28T14:30:00.000Z'; });
  const capped = await C.tick(claim, push, new Date('2026-11-28T17:00:00Z'));
  assert.equal(capped.length, 1, 'max ' + C.MAX_PUSH_PER_DAY + ' commitment pushes a day');
  // held push (mode) is not marked as sent
  const held = async () => 0; T.neuro_commitments.push({ id: 7, what: 'Held', status: 'open', due_at: '2026-11-29T10:30:00.000Z', all_day: false, tz: 'Europe/London', created_at: '2026-11-28T09:00:00.000Z' });
  await C.tick(claim, held, new Date('2026-11-29T10:00:00Z'));
  assert.ok(!T.neuro_commitments.find(c => c.id === 7).nudged_at);
  T.profile = [{ key: 'private_until', value: new Date(Date.now() + 36e5).toISOString() }];
  assert.deepEqual(await C.tick(claim, push, new Date()), { held: 'private' });
});

test('digest pass: commitments found in persisted turns (only the user\'s words, skipped without a cue)', async () => {
  reset();
  mock.geminiReply = () => ({ commitments: [{ what: 'Email Sarah the deck', who: 'Sarah', when: 'on Friday', quote: "I'll email Sarah the deck on Friday", confidence: 'high' }, { what: 'Maybe learn piano', quote: 'maybe one day', confidence: 'low' }] });
  const n = await C.fromTurns([{ role: 'user', text: "I'll email Sarah the deck on Friday", created_at: new Date().toISOString() }, { role: 'freya', text: "I'll remind you", created_at: new Date().toISOString() }], 'sess-1');
  assert.equal(n, 1);
  const c = T.neuro_commitments[0];
  assert.equal(c.source, 'conversation'); assert.equal(c.who, 'Sarah'); assert.equal(c.why.confidence, 'medium');
  assert.ok(!/remind you/.test(JSON.stringify(mock.gemini[0])), "Freya's own words are not sent as the user's");
  mock.gemini.length = 0;
  assert.equal(await C.fromTurns([{ role: 'user', text: 'the weather is lovely today' }], 's2'), 0);
  assert.equal(mock.gemini.length, 0, 'no model call without a commitment cue');
});

test('weekly review: real counts only, sections without data left out, focus items carry why', async () => {
  reset();
  const { london } = require('../api/_db'); const today = london().date, wk = R.weekOf(today);
  const inWk = wk.start + 'T10:00:00.000Z';
  T.neuro_commitments = [
    { id: 1, what: 'Kept one', status: 'done', due_at: new Date(Date.now() + 864e5).toISOString(), all_day: false, done_at: new Date(Date.now() - 60e3).toISOString(), created_at: inWk, tz: 'Europe/London' },
    { id: 2, what: 'Missed one', status: 'missed', due_at: inWk, all_day: false, created_at: inWk, updated_at: inWk, tz: 'Europe/London' },
    { id: 3, what: 'Next week one', status: 'open', due_at: new Date(Date.now() + 5 * 864e5).toISOString(), all_day: true, created_at: inWk, tz: 'Europe/London' }
  ];
  T.habits = [{ id: 1, name: 'Read', kind: 'habit', active: true }];
  T.habit_logs = [{ habit_id: 1, day: wk.start, status: 'done' }];
  const r = await R.build({});
  const cm = r.sections.find(s => s.key === 'commitments');
  assert.ok(cm && cm.why && cm.why.sources[0].at);
  assert.equal(cm.facts.find(f => f.label === 'Kept').value, 1);
  assert.equal(cm.facts.find(f => f.label === 'Missed').value, 1);
  assert.ok(!r.sections.find(s => s.key === 'money'), 'no bank data -> no money section');
  assert.ok(!r.sections.find(s => s.key === 'calendar'), 'no Google -> no calendar section');
  assert.match(r.headline, /keep 1 commitment/);
  assert.ok(r.focus.length >= 1 && r.focus.every(f => f.why && f.why.reason));
  assert.match(r.focus[0].text, /Re-plan: Missed one/);
  assert.equal(T.neuro_reviews.length, 1, 'stored for Vault');
  // nothing at all -> honest empty review
  reset(); const e = await R.build({});
  assert.equal(e.sections.length, 0); assert.match(e.headline, /Not enough data yet/);
});

test('why: briefing items, links and insights all carry reasoning; commitments due today appear in Your day', async (t) => {
  reset();
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-28T10:30:00Z') }); // outside any prayer window (auto-private)
  T.neuro_commitments = [{ id: 9, what: 'Call mum', status: 'open', due_at: new Date(Date.now() - 6e4).toISOString(), all_day: false, tz: 'Europe/London', created_at: new Date().toISOString(), why: { reason: 'You said: "x"', sources: [{ label: 'what you said to Freya', at: new Date().toISOString() }], confidence: 'high' } }];
  T.neuro_actions = [{ id: 'a', status: 'pending', expires_at: new Date(Date.now() + 6e5).toISOString() }];
  const b = await N.briefing();
  const c = b.items.find(i => i.domain === 'commit');
  assert.ok(c && /Overdue: Call mum/.test(c.text) && c.why.ref === 9);
  assert.ok(b.items.length >= 2 && b.items.every(i => i.why && i.why.reason && i.why.sources.length && i.why.confidence));
});

test('why: "not right? correct it" is stored and fed back into memory; observations corrected in place', async () => {
  reset();
  T.neuro_observations = [{ id: 4, text: 'Stressed on Mondays', status: 'active' }];
  const r = await R.correct({ kind: 'observation', ref: '4', item: 'Stressed on Mondays', correction: 'Actually it is Sundays' });
  assert.ok(r.ok);
  assert.equal(T.neuro_feedback.length, 1);
  assert.ok(T.memories.some(m => /Correction from the user about observation .*Sundays/.test(m.content)));
  assert.equal(T.neuro_observations[0].text, 'Actually it is Sundays'); assert.equal(T.neuro_observations[0].status, 'corrected');
  assert.equal((await R.correct({ kind: 'x', correction: '' })).ok, false);
});

test('voice: commitment tools offered to owner and testers; persona tells her to track and explain why', async () => {
  const tk = require('../api/token');
  for (const n of ['track_commitment', 'list_commitments', 'update_commitment', 'weekly_review']) assert.ok(tk.LIFE_TOOLS.find(t => t.name === n), n);
  const p = tk.persona({ mode: 'companion', profile: {}, commitments: '#1 Call mum · Sun 29 Nov' });
  assert.match(p, /COMMITMENTS/); assert.match(p, /#1 Call mum/); assert.match(p, /WHY:/);
  const tp = runAs({ uid: 'b0000000-0000-4000-8000-000000000002', owner: false, role: 'tester', name: 'Rome Gilkes', first: 'Rome' }, () => tk.persona({ mode: 'onboarding', profile: {} }));
  assert.match(tp, /QUICK START/); assert.match(tp, /AT MOST THREE questions/); assert.ok(!/Eesah/.test(tp));
});
