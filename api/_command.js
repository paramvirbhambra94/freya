// Life command centre: deterministic ranking from evidence, urgency and the user's own goals. No AI calls:
// every item comes from structured records the user already has (commitments, LAS reviews, saved Futures, briefing).
const H = 36e5;
function rank({ acc = [], reviews = [], futures = [], brief = [], goals = [], traj = null, kept = 0, now = Date.now() }) {
  const items = [];
  for (const c of acc) {
    const t = c.due_at ? Date.parse(c.due_at) : null, h = t != null ? (t - now) / H : null, fromFuture = /^Futures/.test(c.from || '');
    const urg = c.overdue ? 100 : h != null && h < 24 ? 70 : h != null && h < 72 ? 40 : h != null && h < 168 ? 25 : 10;
    items.push({ kind: 'commit', id: c.id, title: c.what, sub: [c.overdue ? 'Overdue' : c.due_label ? 'Due ' + c.due_label : 'No date set', c.from].filter(Boolean).join(' · '),
      score: urg + (fromFuture ? 20 : 0), due_at: c.due_at || null, today: !!(c.overdue || (h != null && h < 24 && new Date(t).toDateString() === new Date(now).toDateString())),
      why: `${c.overdue ? 'It is past the time you gave' : h != null ? 'Due in ' + (h < 1 ? 'under an hour' : Math.round(h) + ' hours') : 'Open with no date'}${fromFuture ? '; it is a step in a future you saved' : ''}.` });
  }
  for (const r of reviews) items.push({ kind: 'review', ref: r.program_id + '|' + r.lesson_id, title: 'Review: ' + r.lesson, sub: `LAS · ${r.topic}${r.last_score != null ? ' · last ' + r.last_score + '%' : ''}`, score: 35 + (r.last_score != null && r.last_score < 60 ? 15 : 0), why: 'Spaced review is due, so it sticks.' });
  for (const f of futures.filter(f => f.attention)) items.push({ kind: 'future', id: f.id, title: f.objective, sub: 'Futures · ' + f.attention, score: 55, why: 'A future you saved needs a decision or check-in.' });
  for (const b of brief.filter(i => i.level === 'watch' && i.domain !== 'commit')) items.push({ kind: 'brief', domain: b.domain, title: b.text, sub: b.evidence, score: 45, why: (b.why && b.why.reason) || 'From your records today.' });
  items.sort((a, b) => b.score - a.score || (a.due_at ? Date.parse(a.due_at) : Infinity) - (b.due_at ? Date.parse(b.due_at) : Infinity));
  const used = new Set(), take = (arr, n) => arr.filter(x => !used.has(x)).slice(0, n).map(x => (used.add(x), x));
  const openGoals = goals.filter(g => !g.done);
  const priorities = take(items.filter(i => i.kind === 'commit' && i.today), Math.max(1, 3 - openGoals.length));
  const attention = take(items.filter(i => i.score >= 40), 4);
  const upcoming = take(items.filter(i => i.kind === 'commit' && i.due_at && Date.parse(i.due_at) - now < 7 * 24 * H), 4);
  const progress = [];
  for (const x of ((traj && traj.good) || []).slice(0, 3)) progress.push({ title: x.label, sub: `${x.change} vs the week before · ${x.evidence}` });
  if (kept) progress.push({ title: `${kept} commitment${kept > 1 ? 's' : ''} kept this week`, sub: 'From your commitment tracker' });
  for (const f of futures.filter(f => f.progress && f.progress.done)) progress.push({ title: f.objective, sub: `Futures · ${f.progress.done}/${f.progress.total} steps done` });
  const top = priorities[0] || attention[0] || null, nOpen = openGoals.length + priorities.length;
  const brief_line = top ? `${nOpen ? nOpen + ' priorit' + (nOpen > 1 ? 'ies' : 'y') + ' today. ' : ''}Start with “${top.title.slice(0, 80)}”.${attention.length ? ` ${attention.length} more need${attention.length > 1 ? '' : 's'} a look.` : ''}`
    : openGoals.length ? `${openGoals.length} priorit${openGoals.length > 1 ? 'ies' : 'y'} today. Start with “${openGoals[0].title.slice(0, 80)}”.` : 'Nothing urgent today. A good day to get ahead.';
  return { brief: brief_line, priorities, attention, upcoming, progress: progress.slice(0, 4), shown: priorities.concat(attention).filter(i => i.kind === 'commit').map(i => i.id) }; // Coming up lists everything else
}
module.exports = { rank };
