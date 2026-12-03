// Commitment tracker ("I'll send that email on Thursday"): Freya catches what the user promises, tracks it,
// nudges before it is due and asks afterwards whether it got done. Real data only; every item carries its "why".
const { db, getProfile, clip, london } = require('./_db');

const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, twenty: 20, thirty: 30 };
const QUIET_FROM = 22 * 60, QUIET_TO = 8 * 60, MAX_PUSH_PER_DAY = 3;

// ---------------- time-zone helpers ----------------
function validTz(tz) { try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); return tz; } catch (e) { return 'Europe/London'; } }
function parts(ts, tz) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(new Date(ts)).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mi: +p.minute, wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), date: `${p.year}-${p.month}-${p.day}` };
}
function zoned(y, m, d, hh, mi, tz) { // wall-clock time in tz -> Date
  let t = Date.UTC(y, m - 1, d, hh, mi);
  for (let i = 0; i < 2; i++) { const p = parts(t, tz); const off = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mi) - t; t = Date.UTC(y, m - 1, d, hh, mi) - off; }
  return new Date(t);
}
function addDays(p, k) { const x = new Date(Date.UTC(p.y, p.m - 1, p.d + k, 12)); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate(), wd: x.getUTCDay() }; }

// ---------------- "when" parser (deterministic, unit-tested) ----------------
// Returns { due_at, all_day, due_text } or null when the text has no usable time.
function parseWhen(text, now = new Date(), tz = 'Europe/London') {
  tz = validTz(tz);
  const s = ' ' + String(text || '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ') + ' ';
  const P = parts(now, tz); let day = null, hh = null, mi = 0, label = [], exact = null;
  // relative durations: in 2 hours, in 20 mins, in 3 days, in a week
  let m = s.match(/\bin (\d+|an?|one|two|three|four|five|six|ten|twenty|thirty) (minute|min|hour|hr|day|week)s?\b/);
  if (m) {
    const n = /^\d+$/.test(m[1]) ? +m[1] : NUM[m[1]], u = m[2];
    if (u === 'minute' || u === 'min') exact = new Date(+now + n * 6e4);
    else if (u === 'hour' || u === 'hr') exact = new Date(+now + n * 36e5);
    else day = addDays(P, u === 'week' ? 7 * n : n);
    label.push(m[0].trim());
  }
  if (exact) return { due_at: exact.toISOString(), all_day: false, due_text: label.join(' '), matched: label.slice() };
  // times
  if ((m = s.match(/\b(?:at|by|around|before|for)?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/))) { hh = (+m[1] % 12) + (m[3] === 'pm' ? 12 : 0); mi = +(m[2] || 0); label.push(m[0].trim()); }
  else if ((m = s.match(/\b(?:at|by|around|before|for)\s+([01]?\d|2[0-3])[:.]([0-5]\d)\b/)) || (m = s.match(/\b([01]\d|2[0-3]):([0-5]\d)\b/))) { hh = +m[1]; mi = +m[2]; label.push(m[0].trim()); }
  else if (/\b(noon|midday|lunchtime)\b/.test(s)) { hh = 12; label.push('midday'); }
  // days
  if (!day) {
    if (/\bday after tomorrow\b/.test(s)) { day = addDays(P, 2); label.push('day after tomorrow'); }
    else if (/\b(tomorrow|tmrw|tmr)\b/.test(s)) { day = addDays(P, 1); label.push('tomorrow'); }
    else if (/\b(today|tonight|this (morning|afternoon|evening)|end of (the )?day|eod|later)\b/.test(s)) { day = addDays(P, 0); label.push((s.match(/\b(today|tonight|this (morning|afternoon|evening)|end of (the )?day|eod|later)\b/) || [])[0]); }
    else if ((m = s.match(/\b(next|this|on|by|until|before)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues?|wed|thurs?|fri|sat)\b/))) {
      const w = WD.findIndex(x => x.startsWith(m[2].slice(0, 3)));
      let k = (w - P.wd + 7) % 7; if (k === 0 && m[1] !== 'this') k = 7; if (m[1] === 'next' && k < 7 && P.wd !== 0 && w > P.wd && false) k += 7;
      day = addDays(P, k); label.push(m[0].trim());
    }
    else if (/\b(this weekend|at the weekend|over the weekend)\b/.test(s)) { day = addDays(P, (7 - P.wd) % 7); label.push('this weekend'); }
    else if (/\bend of (the )?week\b/.test(s)) { day = addDays(P, (5 - P.wd + 7) % 7); label.push('end of the week'); if (hh == null) { hh = 17; mi = 30; } }
    else if (/\bnext week\b/.test(s)) { day = addDays(P, ((1 - P.wd + 7) % 7) || 7); label.push('next week'); }
    else if ((m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?(?: of)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/)) || (m = s.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})(?:st|nd|rd|th)?\b/))) {
      const dd = /^\d/.test(m[1]) ? +m[1] : +m[2], mm = MON.indexOf(/^\d/.test(m[1]) ? m[2] : m[1]) + 1;
      let y = P.y; if (mm < P.m || (mm === P.m && dd < P.d)) y++;
      if (dd >= 1 && dd <= 31) { day = { y, m: mm, d: dd }; label.push(m[0].trim()); }
    }
  }
  if (hh == null && day) {
    if (/\btonight\b|\bnight\b/.test(s)) hh = 20; else if (/\bevening\b/.test(s)) hh = 19; else if (/\bafternoon\b/.test(s)) hh = 15; else if (/\bmorning\b/.test(s)) hh = 10; else if (/\bend of (the )?day\b|\beod\b/.test(s)) { hh = 17; mi = 30; }
  }
  if (!day && hh == null) return null;
  if (!day) { day = addDays(P, 0); if (hh * 60 + mi <= P.hh * 60 + P.mi) day = addDays(P, 1); }
  const allDay = hh == null;
  const at = zoned(day.y, day.m, day.d, allDay ? 17 : hh, allDay ? 0 : mi, tz);
  const order = label.filter(Boolean).sort((a, b) => s.indexOf(a) - s.indexOf(b));
  return { due_at: at.toISOString(), all_day: allDay, due_text: clip(order.join(' '), 80), matched: order };
}

// ---------------- detection helpers ----------------
const CUE = /\b(i'?ll|i will|i'?m going to|i am going to|i'?m gonna|gonna|i need to|i have to|i've got to|i got to|i must|i promise|i should|remind me to|let me|i plan to|i'?m planning to)\b/i;
const looksLikeCommitment = t => CUE.test(String(t || '').replace(/[’]/g, "'")) && String(t).length >= 8;
function cleanWhat(text, matched) {
  let w = String(text || '').replace(/[’]/g, "'").trim();
  w = w.replace(/^.*?\b(i'?ll|i will|i'?m going to|i am going to|i'?m gonna|gonna|i need to|i have to|i've got to|i got to|i must|i promise to|i promise i'?ll|i should|remind me to|i plan to|i'?m planning to)\b\s*/i, '');
  for (const bit of [].concat(matched || []).filter(Boolean)) w = w.replace(new RegExp('\\s*\\b(on|by|at|this|before|until|for)?\\s*' + bit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i'), '');
  w = w.replace(/\s+\b(on|by|at|this|next|before|until|and)$/i, '').replace(/^[,\s]+|[.!?,;\s]+$/g, '').trim();
  return clip(w.charAt(0).toUpperCase() + w.slice(1), 300);
}
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\b(the|a|an|my|to|that|this)\b/g, '').replace(/\s+/g, ' ').trim();
const ukShort = (iso, tz, allDay) => new Date(iso).toLocaleString('en-GB', { timeZone: tz || 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', ...(allDay ? {} : { hour: '2-digit', minute: '2-digit' }) });
const tzOf = p => validTz((p && (p.timezone || p.tz)) || 'Europe/London');

// ---------------- store ----------------
const SOURCES = ['voice', 'typed', 'conversation', 'email', 'manual'];
const SRC_LABEL = { voice: 'what you said to Freya', typed: 'what you typed to Freya', conversation: 'your conversation with Freya (picked up afterwards)', email: 'an email you sent', manual: 'you added it' };
async function add(b, opts = {}) {
  const p = opts.profile || await getProfile().catch(() => ({})), tz = tzOf(p), now = opts.now || new Date();
  const source = SOURCES.includes(b.source) ? b.source : 'voice';
  const raw = clip(String(b.what || b.text || ''), 400).trim();
  if (!raw) return { ok: false, error: 'What did you commit to?' };
  const when = parseWhen([b.when, b.what === undefined ? raw : ''].filter(Boolean).join(' '), now, tz) || (b.when ? null : parseWhen(raw, now, tz));
  let due = when;
  if (!due && b.due_iso && !isNaN(Date.parse(b.due_iso)) && Math.abs(Date.parse(b.due_iso) - now) < 400 * 864e5) due = { due_at: new Date(b.due_iso).toISOString(), all_day: !/T\d\d:\d\d/.test(b.due_iso), due_text: clip(b.when || '', 80), matched: [] };
  const what = b.what !== undefined ? clip(String(b.what).replace(/[.!?\s]+$/, ''), 300) : (cleanWhat(raw, due && due.matched) || clip(raw, 300));
  if (!what || what.length < 2) return { ok: false, error: 'What did you commit to?' };
  if (due && Date.parse(due.due_at) < +now - 36e5) return { ok: false, error: 'That time has already passed.' };
  const quote = clip(String(b.quote || (b.what === undefined ? raw : '') || ''), 400).trim() || null;
  const at = now.toISOString();
  const why = {
    reason: quote ? `You said: "${quote}"` : `You asked Freya to track "${what}".`,
    sources: [{ label: SRC_LABEL[source], at }].concat(due ? [{ label: `Due time read from "${due.due_text || b.when || 'your words'}" in ${tz} time`, at }] : []),
    confidence: source === 'conversation' || source === 'email' ? (b.confidence === 'high' ? 'medium' : 'low') : 'high'
  };
  const row = { status: 'open', what, who: b.who ? clip(String(b.who), 80) : null, due_at: due ? due.due_at : null, all_day: !!(due && due.all_day), due_text: due ? due.due_text || null : null, tz, source, source_ref: b.source_ref ? clip(String(b.source_ref), 120) : null, quote, why, dedupe: norm(what).slice(0, 80) + '|' + (due ? parts(due.due_at, tz).date : 'open') };
  const got = await db('neuro_commitments?on_conflict=dedupe', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=representation', body: row });
  const c = (got && got[0]) || (await db(`neuro_commitments?select=*&dedupe=eq.${encodeURIComponent(row.dedupe)}`))[0];
  return { ok: true, duplicate: !(got && got[0]), commitment: view(c), confirm: confirmLine(c) };
}
function confirmLine(c) {
  if (!c) return '';
  return `Tracking: ${c.what}${c.due_at ? ' · ' + (c.all_day ? ukShort(c.due_at, c.tz, true) : ukShort(c.due_at, c.tz)) : ' · no date yet'}.` + (c.due_at ? ' I\'ll nudge you before it\'s due and check after.' : ' Tell me when, and I\'ll nudge you.');
}
function view(c) {
  if (!c) return null;
  const overdue = c.status === 'open' && c.due_at && Date.parse(c.due_at) < Date.now();
  return { id: c.id, what: c.what, who: c.who, due_at: c.due_at, all_day: c.all_day, due_label: c.due_at ? ukShort(c.due_at, c.tz, c.all_day) : null, status: c.status, overdue: !!overdue, source: c.source, source_ref: c.source_ref || null, quote: c.quote, note: c.note, done_at: c.done_at, created_at: c.created_at, why: c.why };
}
async function list(b = {}) {
  const since = new Date(Date.now() - 14 * 864e5).toISOString();
  const [open, closed] = await Promise.all([
    db('neuro_commitments?select=*&status=eq.open&order=due_at.asc.nullslast&limit=60'),
    db(`neuro_commitments?select=*&status=neq.open&updated_at=gte.${since}&order=updated_at.desc&limit=30`)
  ]);
  const o = open.map(view).sort((a, b) => (a.due_at ? Date.parse(a.due_at) : 9e15) - (b.due_at ? Date.parse(b.due_at) : 9e15));
  return { open: o, closed: closed.map(view), counts: { open: o.length, overdue: o.filter(x => x.overdue).length } };
}
async function update(b) {
  const id = +b.id; if (!id) return { ok: false, error: 'bad id' };
  if (b.remove) { await db(`neuro_commitments?id=eq.${id}`, { method: 'DELETE' }); return { ok: true, removed: id }; }
  const cur = (await db(`neuro_commitments?select=*&id=eq.${id}`))[0]; if (!cur) return { ok: false, error: 'Not found' };
  const patch = { updated_at: new Date().toISOString() };
  if (['open', 'done', 'missed', 'dropped'].includes(b.status)) { patch.status = b.status; patch.done_at = b.status === 'done' ? new Date().toISOString() : null; }
  if (typeof b.what === 'string' && b.what.trim()) patch.what = clip(b.what.trim(), 300);
  if (typeof b.note === 'string') patch.note = clip(b.note.trim(), 600) || null;
  if (typeof b.when === 'string' && b.when.trim()) {
    const d = parseWhen(b.when, new Date(), cur.tz); if (!d) return { ok: false, error: 'I could not read that time. Try "Friday 3pm" or "tomorrow".' };
    Object.assign(patch, { due_at: d.due_at, all_day: d.all_day, due_text: d.due_text, nudged_at: null, asked_at: null, status: 'open', done_at: null });
  }
  await db(`neuro_commitments?id=eq.${id}`, { method: 'PATCH', body: patch });
  return { ok: true, commitment: view({ ...cur, ...patch }) };
}
// Reply box after "did you do it?": understands done / not yet + new time / dropping it.
async function reply(b) {
  const id = +b.id, t = clip(String(b.text || ''), 600).trim(); if (!id || !t) return { ok: false, error: 'Say what happened' };
  const cur = (await db(`neuro_commitments?select=*&id=eq.${id}`))[0]; if (!cur) return { ok: false, error: 'Not found' };
  const s = t.toLowerCase();
  if (/\b(drop|cancel|forget it|no longer|not doing|scrap)\b/.test(s)) { await update({ id, status: 'dropped', note: t }); return { ok: true, status: 'dropped', reply: 'Dropped. No more nudges about it.' }; }
  const when = parseWhen(t, new Date(), cur.tz);
  if (/\b(not yet|haven'?t|didn'?t|no\b|later|tomorrow|next|move|push)/.test(s) && when) { const r = await update({ id, when: t, note: t }); return { ok: r.ok, status: 'open', reply: r.ok ? `Moved to ${r.commitment.due_label}. I'll nudge you again.` : r.error }; }
  if (/\b(not yet|haven'?t|didn'?t|no\b|missed|forgot)/.test(s)) { await update({ id, status: 'missed', note: t }); return { ok: true, status: 'missed', reply: 'Noted as missed. Tell me a new time and I\'ll put it back on track.' }; }
  if (/\b(done|did|sent|yes|yep|yeah|finished|completed|called|sorted|handled|paid)\b/.test(s)) { await update({ id, status: 'done', note: t }); return { ok: true, status: 'done', reply: 'Nice. Marked as kept.' }; }
  await update({ id, note: t }); return { ok: true, status: cur.status, reply: 'Noted. Mark it done or give me a new time whenever you\'re ready.' };
}
// Open items due today or overdue, for Home "Your day" and Freya's context.
async function dueSoon(p) {
  const tz = tzOf(p || await getProfile().catch(() => ({}))), today = parts(Date.now(), tz).date;
  const rows = await db(`neuro_commitments?select=*&status=eq.open&due_at=lt.${new Date(Date.now() + 36 * 36e5).toISOString()}&order=due_at.asc&limit=20`).catch(() => []);
  return rows.map(view).map(c => ({ ...c, today: parts(c.due_at, tz).date === today }));
}

// ---------------- detection from conversation / email (LLM, structured) ----------------
const DETECT = { type: 'OBJECT', properties: { commitments: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
  what: { type: 'STRING', description: 'the action they committed to, imperative, max 12 words, e.g. "Send Jay the proposal"' },
  who: { type: 'STRING', description: 'person involved, if named; else empty' },
  when: { type: 'STRING', description: 'the time words they used, verbatim (e.g. "on Thursday", "tomorrow at 3pm"); empty if none' },
  quote: { type: 'STRING', description: 'their exact words (max 30 words)' },
  confidence: { type: 'STRING', enum: ['low', 'medium', 'high'] } }, required: ['what', 'quote', 'confidence'] }, description: 'max 5; empty if none' } }, required: ['commitments'] };
async function detect(lines, kind, now = new Date(), tz = 'Europe/London') {
  const gen = require('./_sections').gen;
  const open = await db('neuro_commitments?select=what&status=eq.open&limit=40').catch(() => []);
  const r = await gen([{ text: `Find COMMITMENTS the user made in the ${kind} below: concrete things THEY said they will do (e.g. "I'll send that email on Thursday", "I'll call mum tomorrow"). Not wishes, not hypotheticals, not things already done, not requests to other people, not things the assistant said. Skip anything already tracked.\nNOW: ${parts(now, tz).date} (${tz}).\nALREADY TRACKED:\n${open.map(o => '- ' + o.what).join('\n') || '(none)'}\nTEXT:\n${lines.join('\n').slice(-12000)}` }], DETECT, { models: ['gemini-flash-lite-latest', 'gemini-flash-latest'], temperature: 0.1, timeout: 20000 });
  return ((r && r.commitments) || []).filter(c => c && c.what && c.confidence !== 'low').slice(0, 5);
}
// Digest pass over persisted turns (runs inside the conversation digest, per user).
async function fromTurns(turns, sid, opts = {}) {
  const mine = turns.filter(t => t.role === 'user' && t.mode !== 'guest' && looksLikeCommitment(t.text));
  if (!mine.length) return 0;
  const p = opts.profile || await getProfile().catch(() => ({})), tz = tzOf(p);
  const found = await detect(mine.map(t => `- [${t.created_at}] ${t.text}`), 'conversation turns (only the user\'s own words)', new Date(), tz).catch(() => []);
  let n = 0;
  for (const c of found) { const r = await add({ what: c.what, who: c.who, when: c.when, quote: c.quote, confidence: c.confidence, source: 'conversation', source_ref: sid }, { profile: p }).catch(() => null); if (r && r.ok && !r.duplicate) n++; }
  return n;
}
// Owner only, only because the existing Google integration already reads his mail (gmail.readonly): sent mail, once a day.
async function fromSentMail(claim) {
  const { isOwner } = require('./_db'); if (!isOwner()) return 'skip';
  const p = await getProfile(); if (p.google_status !== 'connected' || !/gmail\.readonly/.test(p.google_scopes || 'gmail.readonly')) return 'skip';
  const tz = tzOf(p), L = parts(Date.now(), tz); if (L.hh < 18) return 'later';
  if (claim && !(await claim('commit:gmail:' + L.date).catch(() => false))) return 'done';
  const G = require('./_google');
  const mails = await G.searchMail('in:sent newer_than:1d', 10).catch(() => []);
  const lines = mails.filter(m => looksLikeCommitment(m.snippet)).map(m => `- (${m.date}) subject "${m.subject}": ${m.snippet}`);
  if (!lines.length) return 0;
  const found = await detect(lines, 'emails they sent (snippets)', new Date(), tz).catch(() => []);
  let n = 0; for (const c of found) { const r = await add({ what: c.what, who: c.who, when: c.when, quote: c.quote, confidence: c.confidence, source: 'email' }, { profile: p }).catch(() => null); if (r && r.ok && !r.duplicate) n++; }
  return n;
}

// ---------------- nudges (cron, per user) ----------------
async function tick(claim, sendPush, now = new Date()) {
  const p = await getProfile().catch(() => ({})), tz = tzOf(p), L = parts(now, tz), mins = L.hh * 60 + L.mi;
  if (p.private_until && new Date(p.private_until) > now) return { held: 'private' };
  if (mins >= QUIET_FROM || mins < QUIET_TO) return { held: 'quiet_hours' };
  const dayStart = zoned(L.y, L.m, L.d, 0, 0, tz).toISOString();
  const [rows, n1, n2] = await Promise.all([
    db(`neuro_commitments?select=*&status=eq.open&due_at=gte.${new Date(+now - 4 * 864e5).toISOString()}&due_at=lte.${new Date(+now + 864e5).toISOString()}&order=due_at.asc&limit=40`),
    db(`neuro_commitments?select=id&nudged_at=gte.${dayStart}`), db(`neuro_commitments?select=id&asked_at=gte.${dayStart}`)
  ]);
  let budget = MAX_PUSH_PER_DAY - n1.length - n2.length; const out = [];
  for (const c of rows) {
    if (budget <= 0) break;
    const due = Date.parse(c.due_at), created = Date.parse(c.created_at), dp = parts(due, tz);
    let kind = null;
    if (!c.nudged_at && due > +now) {
      if (c.all_day) { if (dp.date === L.date && mins >= 9 * 60 && +now - created > 3 * 36e5) kind = 'nudge'; }
      else if (due - now <= 45 * 6e4 && due - created > 50 * 6e4) kind = 'nudge';
    }
    if (!kind && !c.asked_at && due <= +now) {
      if (c.all_day) { const next = zoned(dp.y, dp.m, dp.d, 9, 0, tz); if (+now >= +next + 864e5) kind = 'ask'; }
      else if (+now - due >= 30 * 6e4) kind = 'ask';
    }
    if (!kind) continue;
    const key = `commit:${kind}:${c.id}`;
    if (claim && !(await claim(key).catch(() => false))) continue;
    const msg = kind === 'nudge'
      ? { title: c.all_day ? 'Today: ' + c.what : 'Coming up: ' + c.what, body: c.all_day ? `You said you'd do this today${c.who ? ' (' + c.who + ')' : ''}.` : `Due at ${ukShort(c.due_at, tz).split(', ').pop()}. You said you would.`, priority: 'high', url: '/?commit=' + c.id, tag: 'commit-' + c.id }
      : { title: 'Did you ' + c.what.charAt(0).toLowerCase() + c.what.slice(1) + '?', body: 'Tap to tell me: done, not yet (and when), or drop it.', priority: 'low', url: '/?commit=' + c.id, tag: 'commit-' + c.id };
    const sent = await sendPush(msg).catch(() => 0);
    if (!sent) { if (claim) await db(`notifications_sent?key=eq.${encodeURIComponent(key)}`, { method: 'DELETE' }).catch(() => {}); continue; }
    await db(`neuro_commitments?id=eq.${c.id}`, { method: 'PATCH', body: kind === 'nudge' ? { nudged_at: now.toISOString() } : { asked_at: now.toISOString() } });
    budget--; out.push(key);
  }
  return out;
}

// For Freya's context (session start): short list of open items.
async function contextLine() {
  const rows = await db('neuro_commitments?select=id,what,who,due_at,all_day,tz&status=eq.open&order=due_at.asc.nullslast&limit=8').catch(() => []);
  return rows.map(c => `#${c.id} ${c.what}${c.who ? ' (' + c.who + ')' : ''} · ${c.due_at ? ukShort(c.due_at, c.tz, c.all_day) + (Date.parse(c.due_at) < Date.now() ? ' OVERDUE' : '') : 'no date'}`).join('; ');
}

module.exports = { validTz, parseWhen, looksLikeCommitment, cleanWhat, zoned, parts, add, list, update, reply, dueSoon, detect, fromTurns, fromSentMail, tick, contextLine, view, confirmLine, MAX_PUSH_PER_DAY };
