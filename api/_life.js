// Habits, streaks, private mode and push helpers shared by state, token and cron.
const { db, getProfile, setProfile, london, getSecret } = require('./_db');
const { getSchedule } = require('./_prayer');
const DONE = ['done', 'prayed', 'jamaah', 'qada'];

function dayStr(date, k) { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); }

async function getHabits() {
  const today = london().date, since = dayStr(today, -60);
  const [habits, logs] = await Promise.all([
    db('habits?select=id,name,kind,sort&active=eq.true&order=sort.asc,id.asc'),
    db(`habit_logs?select=habit_id,day,status,evidence,verified_at&day=gte.${since}&order=day.desc`)
  ]);
  return habits.map(h => {
    const mine = logs.filter(l => l.habit_id === h.id), byDay = Object.fromEntries(mine.map(l => [l.day, l.status]));
    let streak = 0, k = DONE.includes(byDay[today]) ? 0 : -1;
    while (DONE.includes(byDay[dayStr(today, k)])) { streak++; k--; }
    const last7 = [...Array(7)].map((_, i) => DONE.includes(byDay[dayStr(today, -i)]) ? 1 : 0).reduce((a, b) => a + b, 0);
    const tl = mine.find(l => l.day === today);
    return { id: h.id, name: h.name, kind: h.kind, today: byDay[today] || null, evidence: tl ? tl.evidence || null : null, verifiedAt: tl ? tl.verified_at || null : null, streak, last7 };
  });
}
async function findHabit(name) {
  const rows = await db(`habits?select=id,name,kind&name=ilike.${encodeURIComponent(String(name).trim())}`);
  return rows[0] || null;
}
async function logHabit(name, status = 'done', day) {
  const h = await findHabit(name);
  if (!h) return { ok: false, error: 'No habit called ' + name };
  // Accountability: prayers are never ticked by hand. Only Freya logs them, with evidence (see _salah.js).
  if (h.kind === 'prayer') return { ok: false, forbidden: true, error: 'Prayers can only be logged by Freya with proof: a Camera-Assisted Record, or a photo at the masjid.' };
  day = day || london().date;
  if (status === 'clear') await db(`habit_logs?habit_id=eq.${h.id}&day=eq.${day}`, { method: 'DELETE' });
  else await db('habit_logs?on_conflict=habit_id,day', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { habit_id: h.id, day, status } });
  return { ok: true, habit: h.name, status, day };
}
async function addHabit(name) {
  name = String(name || '').trim().slice(0, 60);
  if (!name) return { ok: false };
  if (await findHabit(name)) { await db(`habits?name=ilike.${encodeURIComponent(name)}`, { method: 'PATCH', body: { active: true } }); return { ok: true, name }; }
  await db('habits', { method: 'POST', body: { name, kind: 'habit' } });
  return { ok: true, name };
}

// Private mode: manual (stand down) or automatic around each salah.
async function currentMeeting() {
  const now = new Date().toISOString();
  try {
    const r = await db(`calendar_events?select=id,summary,end_at,meet_link&all_day=eq.false&busy=eq.true&start_at=lte.${now}&end_at=gt.${now}&order=end_at.desc&limit=1`);
    if (!r.length) return null;
    return { id: r[0].id, summary: r[0].summary, until: new Date(r[0].end_at).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' }), meet: !!r[0].meet_link };
  } catch (e) { return null; }
}
async function getPrivate(profile, schedule) {
  const manualUntil = profile.private_until ? new Date(profile.private_until) : null;
  const manual = manualUntil && manualUntil > new Date() ? manualUntil.toISOString() : null;
  const auto = schedule && schedule.privateWindow;
  const meeting = profile.google_status === 'connected' ? await currentMeeting() : null;
  return { on: !!(manual || auto || meeting), manualUntil: manual, auto: auto || null, meeting };
}
async function setPrivate(on, minutes) {
  const until = on ? new Date(Date.now() + Math.max(5, Math.min(600, +minutes || 60)) * 60e3).toISOString() : '';
  await setProfile('private_until', until);
  return { ok: true, on: !!on, until: until || null };
}

async function lifeState(given) {
  const profile = given || await getProfile();
  const schedule = await getSchedule(profile).catch(() => null);
  const [allHabits, priv] = await Promise.all([getHabits(), getPrivate(profile, schedule)]);
  const habits = require('./_prayer').islamicOn(profile) ? allHabits : allHabits.filter(h => h.kind !== 'prayer'); // Islamic Mode off: prayer records kept, never delivered
  const { salahModeOn, dueNow } = require('./_salah');
  return { profile, schedule, habits, private: priv, salahMode: salahModeOn(profile), due: dueNow(schedule), briefTime: profile.brief_time || '07:30', google: { connected: profile.google_status === 'connected', status: profile.google_status || 'not_connected', email: profile.google_email || null } };
}

// ---- Web Push ----
async function vapid() {
  const wp = require('web-push');
  const raw = await getSecret('vapid_keys', async () => JSON.stringify(wp.generateVAPIDKeys()));
  const k = JSON.parse(raw);
  wp.setVapidDetails('mailto:freya@freya-black.vercel.app', k.publicKey, k.privateKey);
  return { wp, publicKey: k.publicKey };
}
// priority: critical | high | low
const NUDGE_LEVELS = { fewer: 3, normal: 6, more: 10 };
// Decides whether a non-critical heads-up may go out now; records the ones that do. Critical always passes.
async function governor({ priority = 'high', tag = '' } = {}, now = Date.now()) {
  if (priority === 'critical') return { ok: true, reason: 'critical' };
  const p = await getProfile();
  if (p.private_until && Date.parse(p.private_until) > now) return { ok: false, reason: 'private' };
  const L = london(new Date(now)), timeBound = /^(prayer|brief)/.test(tag || '');
  if ((L.min >= 22 * 60 + 30 || L.min < 7 * 60) && !timeBound) return { ok: false, reason: 'quiet_hours' };
  let log = []; try { log = JSON.parse(p.nudge_log || '[]').filter(x => now - x.t < 864e5); } catch (e) {}
  const limit = NUDGE_LEVELS[p.nudge_level] || NUDGE_LEVELS.normal;
  if (!timeBound && log.filter(x => !/^(prayer|brief)/.test(x.tag || '')).length >= limit) return { ok: false, reason: 'daily_limit' };
  const last = log[log.length - 1];
  if (last && !timeBound && now - last.t < (priority === 'low' ? 90 : 20) * 6e4) return { ok: false, reason: 'cooldown' };
  if (tag && log.some(x => x.tag === tag && now - x.t < 3 * 36e5)) return { ok: false, reason: 'duplicate_topic' };
  log.push({ t: now, tag: String(tag || '').slice(0, 40), p: priority });
  await setProfile('nudge_log', JSON.stringify(log.slice(-30)));
  return { ok: true };
}

async function sendPush({ title, body, priority = 'high', url = '/', tag }) {
  // Salah mode (he is praying in front of the camera): hold every notification until he's done.
  try { const rows = await db("profile?select=value&key=eq.salah_mode_until"); if (rows[0] && rows[0].value && new Date(rows[0].value) > new Date()) return 0; } catch (e) {}
  // NEURO modes: Focus / Sleep / Standby (explicitly chosen by him) hold everything except critical alerts.
  try { const rows = await db("profile?select=value&key=eq.neuro_mode"); const p = { neuro_mode: rows[0] && rows[0].value }; if (require('./_neuro').holdsPush(p, priority)) return 0; } catch (e) {}
  // Nudge governor: priorities, daily limit, cooldowns, per-topic dedupe, quiet hours and private mode.
  const gate = await governor({ priority, tag }).catch(() => ({ ok: true }));
  if (!gate.ok) return 0;
  const { wp } = await vapid();
  const subs = await db('push_subscriptions?select=endpoint,sub');
  let sent = 0;
  for (const s of subs) {
    try {
      await wp.sendNotification(s.sub, JSON.stringify({ title, body, priority, url, tag }), { TTL: 3600, urgency: priority === 'low' ? 'low' : 'high' });
      sent++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await db(`push_subscriptions?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: 'DELETE' });
    }
  }
  return sent;
}

module.exports = { governor, NUDGE_LEVELS, getHabits, logHabit, addHabit, getPrivate, setPrivate, lifeState, vapid, sendPush, DONE, dayStr };
