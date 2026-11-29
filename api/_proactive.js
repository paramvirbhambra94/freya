// Proactive intelligence: Freya notices problems before he asks (plans slipping, too much due at once, a run of
// missed commitments, a Futures check-in that is due), says so once, and proposes a fix through the Authority
// Matrix. Observed facts only (counts and dates from his own records); every nudge and proposal is ledgered.
// Deny-by-default still holds: changing a plan is an approval, never automatic. Runs inside each account's context.
const { db, getProfile, clip } = require('./_db');
const C = require('./_commit');
const AU = require('./_authority');

const DAY = 864e5;
const ukDate = (t, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);

// Findings, most important first. Each: { kind, level, text, evidence, why, action? }
async function scan(now = new Date()) {
  const p = await getProfile().catch(() => ({})), tz = C.validTz(p.timezone || p.tz || 'Europe/London'), today = ukDate(now, tz);
  const [futures, open, missed] = await Promise.all([
    db('neuro_futures?select=id,question,chosen,next_checkin,status&saved=eq.true&status=eq.tracking&order=created_at.desc&limit=10').catch(() => []),
    db('neuro_commitments?select=id,what,due_at,status,source_ref&status=eq.open&order=due_at.asc&limit=200').catch(() => []),
    db(`neuro_commitments?select=id,what,due_at,source_ref&status=eq.missed&updated_at=gte.${new Date(+now - 7 * DAY).toISOString()}&limit=50`).catch(() => [])
  ]);
  const out = [];
  // 1. A chosen Futures route whose first steps are overdue or missed: the plan is slipping.
  for (const f of futures) {
    const ref = 'future:' + f.id;
    const late = open.filter(c => c.source_ref === ref && c.due_at && Date.parse(c.due_at) < +now - 12 * 36e5);
    const lost = missed.filter(c => c.source_ref === ref);
    if (late.length + lost.length >= 1) {
      const ids = [...late, ...lost].map(c => c.id).slice(0, 5);
      out.push({ kind: 'plan_slip', level: late.length + lost.length >= 2 ? 'risk' : 'warn', key: 'plan_slip:' + f.id,
        text: `Your plan "${clip(f.chosen || f.question, 70)}" is slipping: ${late.length + lost.length} of its steps ${late.length + lost.length > 1 ? 'are' : 'is'} overdue.`,
        evidence: [...late, ...lost].slice(0, 3).map(c => c.what).join(' · '),
        why: { reason: 'Steps you committed to when you chose this route are past their dates.', sources: [{ label: 'Futures: ' + clip(f.question, 80) }] },
        action: { kind: 'plan_adjust', params: { future_id: String(f.id), ids: ids.join(','), days: '7' }, why: `Move ${ids.length} overdue step(s) of "${clip(f.chosen || f.question, 60)}" one week later so the plan is realistic again.` } });
    }
  }
  // 2. A Futures check-in that has come due.
  for (const f of futures) if (f.next_checkin && f.next_checkin <= today) out.push({ kind: 'futures_checkin', level: 'info', key: 'fx_checkin:' + f.id + ':' + f.next_checkin,
    text: `Check-in due on "${clip(f.chosen || f.question, 70)}": ahead, on track or behind?`, evidence: 'Weekly check-in date ' + f.next_checkin,
    why: { reason: 'You asked Freya to track this route weekly.', sources: [{ label: 'Futures check-in' }] } });
  // 3. Too much due in the next 48 hours (conflicting priorities).
  const soon = open.filter(c => c.due_at && Date.parse(c.due_at) >= +now && Date.parse(c.due_at) <= +now + 2 * DAY);
  if (soon.length >= 6) out.push({ kind: 'overload', level: 'warn', key: 'overload:' + today,
    text: `${soon.length} commitments are due in the next 48 hours. Want to pick the three that matter and move the rest?`, evidence: soon.slice(0, 4).map(c => c.what).join(' · '),
    why: { reason: 'Counted from your open commitments with due dates in the next two days.', sources: [{ label: 'Commitments' }] } });
  // 4. A run of missed commitments this week.
  if (missed.length >= 3) out.push({ kind: 'missed_run', level: 'warn', key: 'missed_run:' + today,
    text: `${missed.length} commitments slipped in the last 7 days. Fewer, smaller promises might work better this week.`, evidence: missed.slice(0, 3).map(c => c.what).join(' · '),
    why: { reason: 'Commitments you marked (or Freya recorded) as missed in the past week.', sources: [{ label: 'Commitments' }] } });
  const rank = { risk: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

// Approved plan adjustment: move those commitments (his own rows only; db() is scoped to the account) by N days.
async function adjust(p) {
  const days = Math.min(30, Math.max(1, parseInt(p.days, 10) || 7));
  const ids = String(p.ids || '').split(',').map(x => parseInt(x, 10)).filter(Boolean).slice(0, 5);
  if (!ids.length) throw new Error('Nothing to move.');
  const rows = await db(`neuro_commitments?select=id,due_at,source_ref&id=in.(${ids.join(',')})`);
  const moved = [];
  for (const c of rows) {
    if (p.future_id && c.source_ref !== 'future:' + p.future_id) continue;
    const base = Math.max(Date.now(), Date.parse(c.due_at) || Date.now());
    await db(`neuro_commitments?id=eq.${c.id}`, { method: 'PATCH', body: { due_at: new Date(base + days * DAY).toISOString(), status: 'open', nudged_at: null, asked_at: null } });
    moved.push(c.id);
  }
  return { moved: moved.length, days };
}

// Daily: one proactive nudge at most (the most important new finding), daytime only, never in private mode.
async function tick(claim, sendPush, now = new Date()) {
  const p = await getProfile().catch(() => ({}));
  if (p.private_until && new Date(p.private_until) > now) return { held: 'private' };
  const tz = C.validTz(p.timezone || p.tz || 'Europe/London'), L = C.parts(now, tz), mins = L.hh * 60 + L.mi;
  if (mins < 10 * 60 || mins >= 20 * 60) return { held: 'hours' };
  const day = ukDate(now, tz);
  if (claim && !(await claim('proactive_day_check:' + day + ':' + Math.floor(mins / 60)).catch(() => false))) return { held: 'checked' }; // at most one scan per hour
  const found = await scan(now);
  for (const f of found) {
    if (claim && !(await claim('proactive:' + f.key).catch(() => false))) continue; // each finding is raised once
    let proposal = null;
    if (f.action) { const r = await AU.propose(f.action).catch(() => null); if (r && r.ok) proposal = r.id || true; }
    const body = proposal ? f.text + ' I have proposed moving them a week; approve or decline on Home.' : f.text;
    const r = await AU.routine('nudge', { title: 'Freya noticed', body: clip(body, 240), finding: f.kind }, 'Proactive: ' + f.kind + ' — ' + clip(f.evidence, 200),
      async (kind, prm) => { const sent = await sendPush({ title: prm.title, body: prm.body, priority: f.level === 'risk' ? 'high' : 'low', url: '/?ask=' + encodeURIComponent(f.text.slice(0, 200)), tag: 'proactive' }).catch(() => 0); if (!sent) throw new Error('no device to notify'); return { sent }; });
    return { raised: f.kind, proposal: !!proposal, pushed: r.ok };
  }
  return { raised: null, findings: found.length };
}

// One line for Freya's live context so she can bring it up naturally.
async function contextLine() {
  const f = await scan().catch(() => []);
  return f.length ? 'THINGS YOU HAVE NOTICED (observed from records; raise the top one gently if it fits, never nag): ' + f.slice(0, 3).map(x => x.text).join(' | ') : '';
}

module.exports = { scan, adjust, tick, contextLine };
