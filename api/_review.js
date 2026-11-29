// "Your week with Freya": the weekly review. REAL counts only, each with where it came from; sections without
// data are left out (and listed as left out), never estimated. Also: "Why? -> not right? correct it" feedback.
const { db, getProfile, clip, london, isOwner } = require('./_db');
const { dayStr, DONE } = require('./_life');
const C = require('./_commit');

const fmtD = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
function weekOf(date) { const wd = new Date(date + 'T12:00:00Z').getUTCDay(); const start = dayStr(date, -((wd + 6) % 7)); return { start, end: dayStr(start, 6) }; }
const src = (label, at) => ({ label, at: at || new Date().toISOString() });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

async function build({ date } = {}) {
  date = date || london().date;
  const p = await getProfile().catch(() => ({})), tz = C.validTz(p.timezone || 'Europe/London');
  const { start, end } = weekOf(date), upto = date < end ? date : end;
  const t0 = C.zoned(...start.split('-').map(Number), 0, 0, tz).toISOString(), t1 = C.zoned(...dayStr(upto, 1).split('-').map(Number), 0, 0, tz).toISOString();
  const now = new Date().toISOString(), N = require('./_neuro'), isl = N.islamicOn(p);
  const sections = [], left_out = [], wins = [];
  // 1) Commitments
  const cm = await db(`neuro_commitments?select=id,what,status,due_at,all_day,done_at,created_at,source,tz&or=(created_at.gte.${t0},due_at.gte.${t0},done_at.gte.${t0})&order=due_at.asc.nullslast&limit=200`).catch(() => []);
  const inWeek = x => x && x >= t0 && x < t1;
  const tracked = cm.filter(c => inWeek(c.created_at)), dueWk = cm.filter(c => inWeek(c.due_at));
  const kept = cm.filter(c => c.status === 'done' && inWeek(c.done_at)), onTime = kept.filter(c => c.due_at && Date.parse(c.done_at) <= Date.parse(c.due_at) + (c.all_day ? 864e5 : 36e5));
  const missed = dueWk.filter(c => c.status === 'missed'), overdue = dueWk.filter(c => c.status === 'open' && Date.parse(c.due_at) < Date.now());
  if (tracked.length || dueWk.length || kept.length) {
    const facts = [];
    if (tracked.length) facts.push({ label: 'Commitments Freya tracked', value: tracked.length });
    if (kept.length) facts.push({ label: 'Kept', value: kept.length, sub: onTime.length ? `${onTime.length} on time` : null });
    if (missed.length) facts.push({ label: 'Missed', value: missed.length });
    if (overdue.length) facts.push({ label: 'Overdue, not confirmed', value: overdue.length });
    sections.push({ key: 'commitments', title: 'Commitments', facts, items: [...missed, ...overdue].slice(0, 5).map(c => ({ id: c.id, text: c.what, status: c.status })),
      why: { reason: 'Counted from the commitments Freya tracked for you this week (created, due or completed in the week).', sources: [src('Commitment tracker', now)], confidence: 'high' } });
    if (kept.length) wins.push(`kept ${plural(kept.length, 'commitment')}`);
    if (missed.length + overdue.length) wins.push(`${missed.length + overdue.length} slipped`);
  } else left_out.push({ label: 'Commitments', reason: 'none tracked yet this week' });
  // 2) Calendar clashes (owner with Google connected only)
  if (isOwner() && p.google_status === 'connected') {
    const evs = await db(`calendar_events?select=id,summary,start_at,end_at,all_day,busy&all_day=eq.false&busy=eq.true&start_at=gte.${t0}&start_at=lt.${t1}&order=start_at.asc&limit=300`).catch(() => null);
    if (evs) {
      const clashes = [];
      for (let i = 0; i < evs.length; i++) for (let j = i + 1; j < evs.length && Date.parse(evs[j].start_at) < Date.parse(evs[i].end_at); j++) clashes.push([evs[i], evs[j]]);
      const hm = t => new Date(t).toLocaleString('en-GB', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit' });
      sections.push({ key: 'calendar', title: 'Calendar', facts: [{ label: 'Meetings and events', value: evs.length }, { label: 'Clashes spotted', value: clashes.length }],
        items: clashes.slice(0, 4).map(([a, b]) => ({ text: `${hm(a.start_at)}: "${a.summary}" overlaps "${b.summary}"` })),
        why: { reason: 'Overlapping busy events in your Google Calendar this week (all-day events ignored).', sources: [src('Google Calendar (JSE), synced copy', now)], confidence: 'high' } });
      if (clashes.length) wins.push(`spotted ${plural(clashes.length, 'calendar clash')}`.replace('clashs', 'clashes'));
    }
  }
  // 3) Money (owner bank feed, only if fresh)
  try {
    const M = require('./_money');
    if (isOwner() && M.configured()) {
      const d = await M.load(3), latest = d.txs.length ? d.txs[d.txs.length - 1].date : null;
      if (!latest || latest < dayStr(date, -3)) left_out.push({ label: 'Money', reason: latest ? 'bank data stops at ' + fmtD(latest) : 'no bank data yet' });
      else {
        const spentWk = d.txs.filter(t => t.date >= start && t.date <= upto && !t.is_transfer && t.amount < 0 && !M.NON_SPEND.includes(t.category)).reduce((s, t) => s - t.amount, 0);
        const prev = d.txs.filter(t => t.date >= dayStr(start, -7) && t.date <= dayStr(upto, -7) && !t.is_transfer && t.amount < 0 && !M.NON_SPEND.includes(t.category)).reduce((s, t) => s - t.amount, 0);
        const facts = [{ label: 'Spent this week', value: M.gbp(spentWk), sub: `same days last week ${M.gbp(prev)}` }];
        const a = M.analyse(d);
        if (a.goal && a.goal.amount && a.this_month) facts.push({ label: 'Savings goal', value: M.gbp(a.goal.amount), sub: a.goal.by ? 'by ' + a.goal.by : null });
        sections.push({ key: 'money', title: 'Money', facts, why: { reason: 'Card and account spending (transfers excluded) from your bank feed, this week vs the same days last week.', sources: [src('Bank feed (read-only)', latest + 'T12:00:00Z')], confidence: 'high' } });
        if (prev > 0 && spentWk < prev) wins.push(`spent ${M.gbp(prev - spentWk)} less than last week`);
      }
    }
  } catch (e) {}
  // 4) Habits + prayers
  const [habits, logs] = await Promise.all([db('habits?select=id,name,kind&active=eq.true').catch(() => []), db(`habit_logs?select=habit_id,day,status,evidence&day=gte.${start}&day=lte.${upto}`).catch(() => [])]);
  const days = Math.round((Date.parse(upto) - Date.parse(start)) / 864e5) + 1;
  const hb = habits.filter(h => h.kind !== 'prayer'), pr = habits.filter(h => h.kind === 'prayer');
  if (hb.length) {
    const per = hb.map(h => ({ name: h.name, n: logs.filter(l => l.habit_id === h.id && DONE.includes(l.status)).length }));
    const tot = per.reduce((s, x) => s + x.n, 0);
    sections.push({ key: 'habits', title: 'Habits', facts: [{ label: 'Habit check-ins', value: `${tot} of ${hb.length * days}` }], items: per.map(x => ({ text: `${x.name}: ${x.n}/${days} days` })), why: { reason: `Logged habit days from ${fmtD(start)} to ${fmtD(upto)}.`, sources: [src('Habit tracker', now)], confidence: 'high' } });
  }
  if (isl && pr.length) {
    const ids = pr.map(h => h.id), v = logs.filter(l => ids.includes(l.habit_id) && DONE.includes(l.status) && l.evidence);
    sections.push({ key: 'prayers', title: 'Salah', facts: [{ label: 'Prayers recorded with evidence', value: `${v.length} of ${pr.length * days}` }], why: { reason: 'Only prayers recorded with evidence (Pray with Freya camera or a masjid photo) are counted. This is a personal record, not a judgement of any prayer.', sources: [src('Salah tracker, logs with evidence', now)], confidence: 'high' } });
  }
  // 5) Decisions weighed in Futures
  const fut = await db(`neuro_futures?select=id,question,chosen&created_at=gte.${t0}&created_at=lt.${t1}`).catch(() => []);
  if (fut.length) sections.push({ key: 'futures', title: 'Decisions', facts: [{ label: 'Futures weighed', value: fut.length }, ...(fut.filter(f => f.chosen).length ? [{ label: 'Routes you chose', value: fut.filter(f => f.chosen).length }] : [])], items: fut.slice(0, 3).map(f => ({ text: f.question })), why: { reason: 'Decisions you ran through Futures this week.', sources: [src('Futures history', now)], confidence: 'high' } });
  // 6) What she learned (confirm / correct)
  const [obs, mems] = await Promise.all([db(`neuro_observations?select=id,domain,text,evidence,confidence,created_at&status=neq.dismissed&created_at=gte.${t0}&order=created_at.desc&limit=6`).catch(() => []), db(`memories?select=id,category,content,created_at&source=neq.correction&created_at=gte.${t0}&order=created_at.desc&limit=8`).catch(() => [])]);
  const learned = [...obs.map(o => ({ kind: 'observation', id: o.id, text: o.text, evidence: o.evidence, confidence: o.confidence, at: o.created_at })), ...mems.map(m => ({ kind: 'memory', id: m.id, text: m.content, confidence: 'medium', at: m.created_at }))].slice(0, 8);
  // 7) Focus for next week (only from real items)
  const next = weekOf(dayStr(end, 1));
  const upcoming = await db(`neuro_commitments?select=id,what,due_at,all_day,tz&status=eq.open&due_at=gte.${now}&order=due_at.asc&limit=10`).catch(() => []);
  const focus = [];
  for (const c of [...missed, ...overdue].slice(0, 1)) focus.push({ text: `Re-plan: ${c.what}`, why: { reason: `It ${c.status === 'missed' ? 'was marked missed' : 'is overdue'} (due ${C.view(c).due_label}).`, sources: [src('Commitment tracker', c.due_at)], confidence: 'high' } });
  for (const c of upcoming) { if (focus.length >= 3) break; focus.push({ text: c.what + ' · ' + C.view(c).due_label, why: { reason: 'Your next open commitment by due date.', sources: [src('Commitment tracker', now)], confidence: 'high' } }); }
  if (focus.length < 3 && hb.length) { const per = hb.map(h => ({ name: h.name, n: logs.filter(l => l.habit_id === h.id && DONE.includes(l.status)).length })).sort((a, b) => a.n - b.n)[0]; if (per && per.n < days) focus.push({ text: `Lift ${per.name} (${per.n}/${days} days this week)`, why: { reason: 'Your least-kept habit this week.', sources: [src('Habit tracker', now)], confidence: 'high' } }); }
  const headline = wins.length ? 'This week Freya ' + (wins.length > 1 ? wins.slice(0, -1).join(', ') + ' and ' + wins[wins.length - 1] : wins[0]).replace(/^kept/, 'helped you keep').replace(/^(\d+ slipped)/, 'saw $1') + '.' : (sections.length ? 'Here is your week, from your own records.' : 'Not enough data yet for a real review. Tell Freya what you plan to do and she will track it.');
  const data = { v: 1, week: { start, end, upto, label: `${fmtD(start)} – ${fmtD(upto)}`, partial: upto < end }, headline, sections, learned, focus, left_out, next_week: next, generated_at: now, note: 'Real counts only. Anything without data is left out, not estimated.' };
  await db('neuro_reviews?on_conflict=week_start', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { week_start: start, data, updated_at: now } }).catch(() => {});
  return data;
}
async function list() {
  const rows = await db('neuro_reviews?select=week_start,data,updated_at&order=week_start.desc&limit=8').catch(() => []);
  return { reviews: rows.map(r => ({ week_start: r.week_start, updated_at: r.updated_at, ...r.data })) };
}
// Sunday evening push (cron, per user).
async function tick(claim, sendPush) {
  const L = london(); if (L.weekday !== 'Sun' || L.min < 18 * 60 || L.min >= 21 * 60) return 'not_now';
  const key = 'review:' + L.date; if (!(await claim(key).catch(() => false))) return 'done';
  const r = await build({ date: L.date });
  const n = await sendPush({ title: 'Your week with Freya', body: r.headline.slice(0, 180), priority: 'low', url: '/?review=1', tag: 'review' }).catch(() => 0);
  if (!n) await db(`notifications_sent?key=eq.${encodeURIComponent(key)}`, { method: 'DELETE' }).catch(() => {});
  return n ? 'sent' : 'built';
}

// "Not right? Correct it": stored, fed back into her memory so she stops repeating the mistake.
async function correct(b) {
  const correction = clip(String(b.correction || ''), 600).trim(); if (!correction) return { ok: false, error: 'Tell Freya what is wrong' };
  const kind = clip(String(b.kind || 'item').replace(/[^\w-]/g, ''), 40) || 'item', item = clip(String(b.item || ''), 600) || null, ref = b.ref != null ? clip(String(b.ref), 120) : null;
  await db('neuro_feedback', { method: 'POST', body: { kind, ref, item, correction } });
  await db('memories', { method: 'POST', body: { category: 'preferences', content: clip(`Correction from the user about ${kind.replace(/_/g, ' ')}${item ? ' "' + item.slice(0, 160) + '"' : ''}: ${correction}`, 2000), source: 'correction' } }).catch(() => {});
  if (kind === 'observation' && +ref) await db(`neuro_observations?id=eq.${+ref}`, { method: 'PATCH', body: { text: clip(correction, 300), status: 'corrected', confidence: 'high', source: 'corrected by you', updated_at: new Date().toISOString() } }).catch(() => {});
  return { ok: true };
}
// Week-review "that's right" on something she learned.
async function confirm(b) {
  const id = +b.id; if (!id) return { ok: false };
  if (b.kind === 'observation') await db(`neuro_observations?id=eq.${id}`, { method: 'PATCH', body: { confidence: 'high', source: 'confirmed by you', updated_at: new Date().toISOString() } });
  await db('neuro_feedback', { method: 'POST', body: { kind: (b.kind === 'observation' ? 'observation' : 'memory') + '_confirm', ref: String(id), item: clip(String(b.item || ''), 600) || null, correction: 'confirmed as right' } });
  return { ok: true };
}

module.exports = { build, list, tick, correct, confirm, weekOf };
