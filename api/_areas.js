// Freya runs each life area: one shared read of the account's own records, then a short plan per area that she
// leads (what matters today, what she has already done, what she proposes). Deterministic: real counts and dates
// only, no model call, nothing invented. Areas share signals (sleep shapes training and the workload, missed
// commitments shape Mind, money shapes Futures). Anything she does herself goes through the Authority Matrix as a
// routine (low-risk, internal, reversible); anything outward is an approval card. Runs inside the account's context.
const { db, getProfile, setProfile, clip, london, isOwner, current } = require('./_db');
const C = require('./_commit');
const DAY = 864e5;
const jp = (s, d) => { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } };
const src = (label, at) => ({ label, at: at || new Date().toISOString() });
const wd = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }).slice(0, 3);
const hours = m => Math.round((m || 0) / 6) / 10;
const HARD = /strength|hiit|interval|run|sprint|tempo|heavy|full body|legs|push|pull|circuit|power/i;
const REST = /rest|recovery|walk|mobility|stretch|yoga|off/i;

// ---------------- one shared read ----------------
async function shared(now = new Date()) {
  const L = london(now), p = await getProfile().catch(() => ({}));
  const since30 = new Date(+now - 30 * DAY).toISOString(), since7 = new Date(+now - 7 * DAY).toISOString();
  const [sleep, open, closed, evs, futs, cks, obs] = await Promise.all([
    db('neuro_sleep?select=started_at,ended_at,summary,tiredness&order=started_at.desc&limit=3').catch(() => []),
    db('neuro_commitments?select=id,what,who,due_at,all_day,tz,status,source_ref&status=eq.open&order=due_at.asc.nullslast&limit=100').catch(() => []),
    db(`neuro_commitments?select=id,what,who,due_at,status,updated_at&status=neq.open&updated_at=gte.${since30}&limit=200`).catch(() => []),
    db(`calendar_events?select=summary,start_at,busy&busy=eq.true&start_at=gte.${new Date(+now - 2 * 36e5).toISOString()}&start_at=lte.${new Date(+now + 2 * DAY).toISOString()}&order=start_at.asc&limit=30`).catch(() => []),
    db('neuro_futures?select=id,question,chosen,status,next_checkin&saved=eq.true&order=created_at.desc&limit=10').catch(() => []),
    db('neuro_future_checkins?select=future_id,status,created_at&order=created_at.desc&limit=60').catch(() => []),
    db('neuro_observations?select=domain,text,confidence,created_at&status=neq.dismissed&order=created_at.desc&limit=10').catch(() => [])
  ]);
  // Last night = a session that ended in the last 18 hours.
  const last = sleep.find(s => s.ended_at && +now - Date.parse(s.ended_at) < 18 * 36e5) || null;
  const sm = last ? last.summary || {} : null;
  const poorSleep = !!(sm && ((sm.minutes || 0) < 360 || (sm.quiet_pct != null && sm.quiet_pct < 55) || (last.tiredness != null && last.tiredness >= 7)));
  const plan = jp(p.neuro_trainer_plan, null), tlog = jp(p.neuro_trainer_log, []), tuned = jp(p.neuro_trainer_today, null);
  const today = plan && (plan.week || []).find(w => String(w.day).slice(0, 3) === wd(L.date)) || null;
  const overdue = open.filter(c => c.due_at && Date.parse(c.due_at) < +now);
  const soon = open.filter(c => c.due_at && Date.parse(c.due_at) >= +now && Date.parse(c.due_at) <= +now + 2 * DAY);
  const week = closed.filter(c => c.updated_at >= since7);
  const todayEvs = evs.filter(e => london(new Date(e.start_at)).date === L.date);
  return { now, L, p, owner: isOwner(), first: (current() || {}).first || '', islamic: p.neuro_islamic_mode != null ? p.neuro_islamic_mode === 'true' : !!(p.mosque_slug || p.mosque_name),
    sleep: last, sm, poorSleep, plan, tlog, tuned: tuned && tuned.date === L.date ? tuned : null, today, open, overdue, soon, closed, week, evs, todayEvs, futs, cks, obs };
}
const sleepWhy = S => S.sm ? src(`Sleep Focus: ${hours(S.sm.minutes)}h, ${S.sm.quiet_pct}% quiet${S.sleep.tiredness != null ? ', tiredness ' + S.sleep.tiredness + '/10' : ''}`, S.sleep.ended_at) : null;

// ---------------- Physical: training adapted to sleep ----------------
function physical(S) {
  const items = [], did = [];
  const t = S.tuned || S.today;
  if (!S.plan) items.push({ level: 'info', text: "No training plan yet. Say \"build my plan\" and I'll make one around your week" + (S.islamic ? ' and prayer times' : '') + '.', act: { type: 'cue', label: 'Build my plan', cue: 'Build a new training plan now with trainer_plan make_new, from what you know about him, then summarise it in two lines.' } });
  else if (t) {
    if (S.tuned) did.push({ text: `Swapped today to ${S.tuned.focus} (${S.tuned.minutes} min) because ${S.tuned.reason}.`, undo: 'plan_untune' });
    items.push({ level: S.tuned ? 'good' : 'info', text: `Today: ${t.focus}${t.minutes ? ` · ${t.minutes} min` : ''}`, why: { reason: S.tuned ? 'Adapted to last night\'s sleep.' : 'From your training plan for ' + wd(S.L.date) + '.', sources: [src('Training plan', S.plan.created_at), sleepWhy(S)].filter(Boolean) } });
    if (!S.tuned && S.poorSleep && HARD.test(t.focus) && !REST.test(t.focus)) items.push({ level: 'warn', text: `Short night (${hours(S.sm.minutes)}h). I'd swap ${t.focus} for a 25-minute walk and mobility today.`, why: { reason: 'Hard training on poor sleep raises injury risk and recovers badly; a lighter day keeps the habit.', sources: [sleepWhy(S)] }, act: { type: 'routine', kind: 'plan_tune', label: 'Swap it', params: { focus: 'Recovery walk + mobility', minutes: '25', reason: `you slept ${hours(S.sm.minutes)}h` } } });
  } else items.push({ level: 'info', text: 'Rest day on your plan.' });
  const recent = S.tlog.slice(0, 4), skips = recent.filter(l => !l.done).length;
  if (recent.length >= 3 && skips >= 2) items.push({ level: 'warn', text: `${skips} of your last ${recent.length} sessions were skipped. Shorter sessions might stick better this week.`, why: { reason: 'From the workouts you logged.', sources: recent.map(l => src(`${l.day} ${l.focus}: ${l.done ? 'done' : 'skipped'}`, l.at)) }, act: { type: 'cue', label: 'Make it lighter', cue: 'He has skipped several sessions. Offer to rebuild the week shorter with trainer_plan make_new and request "shorter sessions, 20-30 minutes"; do it if he agrees.' } });
  if (S.plan && (S.plan.nutrition || []).length) items.push({ level: 'info', text: 'Nutrition: ' + S.plan.nutrition[0] });
  if (S.plan && S.poorSleep && (S.plan.recovery || []).length) items.push({ level: 'info', text: 'Recovery: ' + S.plan.recovery[0], why: { reason: 'Recovery matters more after a short night.', sources: [sleepWhy(S)] } });
  const line = !S.plan ? "I'll build your training around your week once you say the word." : S.tuned ? `I've eased today's training after your short night.` : S.poorSleep && t && HARD.test(t.focus) ? `You slept ${hours(S.sm.minutes)}h. I'd go lighter today.` : t ? `Today is ${t.focus.toLowerCase()}. I'll adjust if your sleep or week changes.` : 'Rest day today. Recovery counts too.';
  return { line, items, did };
}

// ---------------- Finance: read-only analysis, opportunities, goals ----------------
async function finance(S) {
  if (!S.owner) return null;
  let d = null; try { d = await require('./_neuro').finance(); } catch (e) { d = null; }
  if (!d || !d.connected) return { line: 'Your bank is not connected, so I can only help with money decisions you tell me about.', items: [], did: [] };
  const g = n => '£' + Math.round(n).toLocaleString('en-GB'), items = [], at = d.as_of || d.latest_tx;
  const pace = d.this_month && d.this_month.usual_spend_to_date ? d.this_month.spent - d.this_month.usual_spend_to_date : null;
  if (pace != null) items.push({ level: pace > 50 ? 'warn' : 'good', text: pace > 0 ? `${g(pace)} ahead of your usual spending pace this month.` : `${g(-pace)} under your usual pace this month.`, why: { reason: 'Spent so far this month vs what you usually spend by this date.', sources: [src('Bank (read-only)', at)] } });
  const due7 = (d.upcoming || []).filter(u => /^\d{4}-\d\d-\d\d$/.test(u.due) && Date.parse(u.due) - +S.now < 7 * DAY);
  if (due7.length) { const tot = due7.reduce((s, u) => s + (+u.amount || 0), 0); items.push({ level: d.balance != null && d.balance - tot < 100 ? 'risk' : 'info', text: `${due7.length} bill${due7.length > 1 ? 's' : ''} in the next 7 days: ${g(tot)} (${due7.slice(0, 3).map(u => u.name).join(', ')}).`, why: { reason: 'Recurring payments detected in your bank history.', sources: [src('Bank (read-only)', at)] } }); }
  const lv = d.savers && (d.savers.levers || [])[0];
  if (lv) items.push({ level: 'good', text: `Opportunity: ${lv.action}, about ${g(lv.monthly_saving)}/month.`, why: { reason: `From your usual ${g(lv.usual_monthly)}/month on this.`, sources: [src('Money saver, from your bank history', at)] }, act: { type: 'cue', label: 'Plan it', cue: `He wants to act on this saving: "${lv.action}" (~${g(lv.monthly_saving)}/month). Help him decide how, then offer to track it as a commitment.` } });
  if ((d.subscriptions || []).length) { const t = d.subscriptions.reduce((s, x) => s + (+x.monthly || 0), 0); items.push({ level: 'info', text: `${d.subscriptions.length} subscriptions, about ${g(t)}/month. Worth a review?`, act: { type: 'cue', label: 'Review them', cue: 'Go through his subscriptions with him one by one and ask which he still uses. Finance is read-only: you cannot cancel anything.' } }); }
  const money = S.futs.filter(f => f.status === 'tracking' && /£|save|money|debt|saving|spend|buy|invest/i.test(f.question));
  if (money.length) items.push({ level: 'info', text: `Tracking your Futures plan "${clip(money[0].chosen || money[0].question, 60)}".`, why: { reason: 'A money route you chose in Futures.', sources: [src('Futures')] } });
  if (d.feed_stale || d.feed_error) items.unshift({ level: 'warn', text: d.feed_error || 'Your bank feed looks out of date, so these numbers may be behind.' });
  const line = pace != null && pace > 50 ? `You're running ${g(pace)} ahead of your usual spending. Here's where it can come back.` : lv ? `Money is steady. The best opportunity I can see is ${lv.action.toLowerCase()}.` : 'Money is steady. I keep an eye on bills and pace for you.';
  return { line, items, did: [] };
}

// ---------------- Work: priorities, commitments, objectives ----------------
function work(S) {
  const items = [], pick = [...S.overdue, ...S.soon, ...S.open.filter(c => !c.due_at && /^future:/.test(c.source_ref || ''))].slice(0, 3);
  pick.forEach((c, i) => items.push({ level: S.overdue.includes(c) ? 'risk' : 'info', text: `${i + 1}. ${c.what}`, sub: S.overdue.includes(c) ? 'Overdue' : c.due_at ? 'Due ' + C.view(c).due_label : 'Futures step', why: { reason: S.overdue.includes(c) ? 'Past its date and still open.' : 'Due in the next 48 hours.', sources: [src('Commitments')] }, cid: c.id }));
  if (S.todayEvs.length) items.push({ level: 'info', text: `${S.todayEvs.length} busy slot${S.todayEvs.length > 1 ? 's' : ''} in your calendar today${S.todayEvs[0] ? `, first: ${S.todayEvs[0].summary}` : ''}.`, why: { reason: 'From your calendar.', sources: [src('Calendar')] } });
  if (S.soon.length >= 6) items.push({ level: 'warn', text: `${S.soon.length} things are due in 48 hours. Pick three and I'll move the rest a week.`, act: { type: 'cue', label: 'Triage with me', cue: 'He has too much due. Help him pick the three that matter, then move the others a week with update_commitment (only the ones he agrees to).' } });
  if (S.poorSleep && pick.length) items.push({ level: 'info', text: 'After a short night, keep today to these three.', why: { reason: 'Shared from Physical: your sleep last night.', sources: [sleepWhy(S)] } });
  const kept = S.week.filter(c => c.status === 'done').length, missed = S.week.filter(c => c.status === 'missed').length;
  const line = !S.open.length ? "Nothing open. Tell me what you're working on and I'll keep it on track." : S.overdue.length ? `${S.overdue.length} thing${S.overdue.length > 1 ? 's are' : ' is'} overdue. Start with "${clip(pick[0].what, 50)}".` : `Your top priority today: ${clip(pick[0] ? pick[0].what : S.open[0].what, 60)}.`;
  return { line, items, did: [], stats: { kept, missed, open: S.open.length } };
}

// ---------------- Connect: people and communication (drafts only, never sends) ----------------
function connect(S, last) {
  const items = [], people = S.open.filter(c => c.who && (!c.due_at || Date.parse(c.due_at) < +S.now + DAY)).slice(0, 3);
  for (const c of people) items.push({ level: c.due_at && Date.parse(c.due_at) < +S.now ? 'warn' : 'info', text: `${c.who}: ${c.what}`, why: { reason: 'A commitment involving this person.', sources: [src('Commitments')] }, act: { type: 'cue', label: 'Draft it', cue: `Draft a short message to ${c.who} about "${c.what.replace(/"/g, "'")}" in his voice. Show it with propose_action (kind message) so he approves it and presses send himself. Never send anything.` } });
  if (last && (last.flaws || [])[0]) items.push({ level: 'info', text: `Working on: ${last.flaws[0].pattern}`, sub: last.flaws[0].better ? 'Try: "' + clip(last.flaws[0].better, 90) + '"' : '', why: { reason: 'From the conversation you shared with Connect.', sources: [src('Connect coaching', last.analysed_at)] } });
  const pr = last && (last.practice || [])[0];
  items.push({ level: 'info', text: pr ? `Practise: ${pr.title}` : 'Practise a hard conversation out loud with me.', act: { type: 'practice', label: 'Practise', scenario: pr ? pr.title : 'Setting a boundary' } });
  const line = people.length ? `You owe ${people[0].who} ${people.length > 1 ? 'and ' + (people.length - 1) + ' other' + (people.length > 2 ? 's' : '') + ' ' : ''}a reply. I can draft it; you press send.` : last ? `Last time we worked on ${last.flaws && last.flaws[0] ? last.flaws[0].pattern.toLowerCase() : 'how you come across'}. Want to practise?` : "Share a chat or practise a conversation, and I'll coach how you come across.";
  return { line, items, did: [] };
}

// ---------------- Mind & Deen ----------------
function mind(S) {
  const items = [];
  if (S.sm) items.push({ level: S.poorSleep ? 'warn' : 'good', text: `Last night: ${hours(S.sm.minutes)}h, ${S.sm.quiet_pct}% quiet.`, why: { reason: 'Recorded by Sleep Focus on your phone.', sources: [sleepWhy(S)] } });
  const missed = S.closed.filter(c => c.status === 'missed' && c.updated_at >= new Date(+S.now - 7 * DAY).toISOString()).length;
  if (missed >= 3 || S.soon.length >= 6) items.push({ level: 'info', text: missed >= 3 ? `${missed} commitments slipped this week. Be gentle with yourself; fewer, smaller promises.` : 'A heavy couple of days ahead. Two minutes of quiet before you start helps.', why: { reason: 'Shared from Work: your commitments.', sources: [src('Commitments')] } });
  const st = S.obs.find(o => /stress|mood/.test(o.domain));
  if (st) items.push({ level: 'info', text: `Pattern I've noticed: ${st.text}`, why: { reason: 'An observation from your check-ins or chats (you can edit or delete it in Vault).', sources: [src('What Freya learned', st.created_at)], confidence: st.confidence } });
  if (S.islamic) items.push({ level: 'info', text: 'Salah: your tracker stays evidence-only. I log a prayer only when I see it.' });
  items.push({ level: 'info', text: 'Two-minute check-in with me.', act: { type: 'checkin', label: 'Check in' } });
  const line = S.poorSleep ? 'Short night. Go easy today; I have lightened what I can.' : S.islamic ? 'How is your heart today? I am here for a quick check-in whenever you want.' : 'How are you, really? A quick check-in keeps me useful.';
  return { line, items, did: [] };
}

// ---------------- Vault: accountability ----------------
function vault(S) {
  const items = [], kept = S.week.filter(c => c.status === 'done').length, missed = S.week.filter(c => c.status === 'missed').length;
  if (kept + missed) items.push({ level: kept >= missed ? 'good' : 'warn', text: `This week: ${kept} commitment${kept === 1 ? '' : 's'} kept, ${missed} missed.`, why: { reason: 'Counted from commitments closed in the last 7 days.', sources: [src('Commitments')] } });
  // Pattern: the weekday most promises slip on (30 days, needs 3+ misses).
  const ms = S.closed.filter(c => c.status === 'missed' && c.due_at), byDay = {};
  ms.forEach(c => { const d = wd(london(new Date(c.due_at)).date); byDay[d] = (byDay[d] || 0) + 1; });
  const top = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0];
  if (ms.length >= 3 && top && top[1] >= 2) items.push({ level: 'info', text: `Pattern: ${top[1]} of your ${ms.length} missed commitments this month were due on a ${top[0]}.`, why: { reason: 'Missed commitments in the last 30 days, grouped by the day they were due.', sources: [src('Commitments')] } });
  for (const f of S.futs.filter(x => x.status === 'tracking').slice(0, 2)) {
    const ck = S.cks.filter(c => c.future_id === f.id), lastck = ck[0];
    items.push({ level: lastck && /behind|off/.test(lastck.status) ? 'warn' : 'info', text: `Futures: "${clip(f.chosen || f.question, 60)}"${lastck ? ' · last check-in: ' + lastck.status.replace('_', ' ') : ' · no check-in yet'}.`, why: { reason: 'A route you chose in Futures, tracked weekly.', sources: [src('Futures check-ins', lastck && lastck.created_at)] } });
  }
  const line = kept + missed === 0 ? 'Nothing closed this week yet. I hold you to what you say you will do.' : kept >= missed ? `Good week so far: ${kept} kept, ${missed} missed. Keep the streak honest.` : `${missed} slipped against ${kept} kept. Let's make next week's promises smaller and real.`;
  return { line, items, did: [] };
}

const AREAS = ['physical', 'finance', 'work', 'connect', 'mind', 'vault'];
async function brief(k, S) {
  if (!AREAS.includes(k)) return { ok: false, error: 'Unknown area' };
  S = S || await shared();
  let r;
  if (k === 'physical') r = physical(S);
  else if (k === 'finance') { r = await finance(S); if (!r) return { ok: false, error: 'Finance is only available on the owner\'s account.' }; }
  else if (k === 'work') r = work(S);
  else if (k === 'connect') { let last = null; try { last = jp((S.p || {}).neuro_connect_last, null); } catch (e) {} r = connect(S, last); }
  else if (k === 'mind') r = mind(S);
  else r = vault(S);
  const usedSleep = !!S.sm, shared_from = [usedSleep && ['physical', 'work', 'mind'].includes(k) ? 'Sleep' : null, ['work', 'connect', 'mind', 'vault'].includes(k) ? 'Commitments' : null, S.todayEvs.length && k === 'work' ? 'Calendar' : null, S.futs.length && ['finance', 'vault'].includes(k) ? 'Futures' : null].filter(Boolean);
  return { ok: true, area: k, ...r, shared_from };
}
async function all(skip = []) { const S = await shared(); const out = {}; for (const k of AREAS.filter(x => !skip.includes(x))) { const b = await brief(k, S).catch(() => null); if (b && b.ok) out[k] = { line: b.line, items: b.items.slice(0, 3).map(i => i.text) }; } return out; }

// Routine (Authority Matrix): adapt today's session; reversible from Physical ("Undo").
async function tune(p) {
  const L = london(), cur = jp((await getProfile()).neuro_trainer_plan, null);
  const from = cur && (cur.week || []).find(w => String(w.day).slice(0, 3) === wd(L.date));
  const t = { date: L.date, focus: clip(String(p.focus || 'Recovery walk + mobility'), 80), minutes: Math.max(10, Math.min(60, parseInt(p.minutes, 10) || 25)), reason: clip(String(p.reason || 'a short night'), 120), from: from ? from.focus : null };
  await setProfile('neuro_trainer_today', JSON.stringify(t));
  return { tuned: true, today: t };
}
async function untune() { await setProfile('neuro_trainer_today', ''); return { ok: true, restored: true }; }

// For Freya's live context: one line per area so she can lead without being asked.
async function contextLine() {
  const a = await all(['finance']).catch(() => ({})); // money is already in her live context; skip a second bank load
  const s = Object.entries(a).map(([k, v]) => `${k}: ${v.line}`).join(' | ');
  return s ? 'LIFE AREAS (what you are running for them today, from their records; lead with the most useful one when it fits, never list them all): ' + s : '';
}

module.exports = { AREAS, shared, brief, all, tune, untune, contextLine, _poor: S => S.poorSleep };
