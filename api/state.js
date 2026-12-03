// Daily life state: prayer times, habits/streaks, private mode, brief time.
const { readBody, setProfile, getProfile, isOwner, db } = require('./_db');
const { requireAuth, withUser } = require('./_auth');
const { lifeState, logHabit, addHabit, setPrivate } = require('./_life');
const PH = require('./_phone');
const NEURO = require('./_neuro');
const SEC = require('./_sections');
const SAL = require('./_salah');
const AUTH = require('./_authority');
const COMMIT = require('./_commit');
const REVIEW = require('./_review');
const SX = require('./_seamless');

module.exports = withUser(async (req, res) => {
  if (!(await requireAuth(req, res))) return;
  try {
    if (req.method === 'GET') {
      const q = req.query || {};
      if (q.neuro) {
        const G = {
          daily: NEURO.daily, preferences: NEURO.preferences, briefing: NEURO.briefing, learned: NEURO.observations,
          trajectory: NEURO.trajectory, futures: NEURO.futuresList, trainer: NEURO.trainer, connect: NEURO.connectLast,
          finance: NEURO.finance, contacts: NEURO.contacts, sleep: NEURO.sleepList, salah_times: () => NEURO.salahTimes(q),
          actions: () => AUTH.list({ status: q.status }),
          commitments: () => COMMIT.list(q), area: () => require('./_areas').brief(String(q.k || '')), reviews: () => REVIEW.list(), review: () => REVIEW.build({}),
          las: () => require('./_las').list(), las_program: () => require('./_las').get(String(q.id || '')),
          life: async () => { // Unified Life: one Freya-led read across every area + one accountability list
            const [areas, cm, due, bank] = await Promise.all([require('./_areas').all().catch(() => ({})), COMMIT.list({}).catch(() => ({ open: [] })), require('./_las').due().catch(() => []), require('./_futures').bankView().catch(() => ({ active: [] }))]);
            const fut = Object.fromEntries((bank.active || []).map(f => [f.id, f.objective]));
            const acc = (cm.open || []).slice(0, 12).map(c => ({ id: c.id, what: c.what, due_label: c.due_label, overdue: c.overdue, from: /^future:/.test(c.source_ref || '') ? 'Futures: ' + (fut[String(c.source_ref).slice(7)] || 'a saved future') : 'Commitment' }));
            return { areas, accountability: acc, reviews: due.slice(0, 5), futures: (bank.active || []).map(f => ({ id: f.id, objective: f.objective, progress: f.progress, attention: f.attention })) };
          },
          task: () => SX.get(String(q.id || '')), tasks: () => SX.list({ kind: q.kind, active: q.active === '1' }), voice_stats: SX.voiceStats
        }[q.neuro];
        if (!G) return res.status(400).json({ error: 'Unknown view' });
        return res.status(200).json(await G());
      }
      if (q.sec) return res.status(200).json(await SEC.handle(req, {}));
      if (q.phone && !isOwner()) return res.status(403).json({ error: 'Phone awareness is only available in the owner\'s Android app.' });
      if (q.phone === 'today') return res.status(200).json(await PH.view().then(v => v ? { today: v.today, yesterday: v.yesterday, baseline: v.baseline } : { none: true }));
      if (q.phone === 'week') return res.status(200).json(await PH.week());
      const s = await lifeState();
      return res.status(200).json({ schedule: s.schedule, habits: s.habits, private: s.private, salahMode: s.salahMode, due: s.due, briefTime: s.briefTime, google: s.google });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const b = await readBody(req);
    if (String(b.action || '').startsWith('sec_')) { const r = await SEC.handle(req, b); return res.status(r && r.ok === false && /not_ready/.test(r.error || '') ? 409 : 200).json(r); }
    switch (b.action) {
      case 'sx_task_start': return res.status(200).json(await SX.start({ kind: b.kind, args: b.args, dedupe: b.dedupe, run: !!b.run }));
      case 'sx_task_run': return res.status(200).json(await SX.runTask(String(b.id || '')).then(t => t && { id: t.id, status: t.status, progress: t.progress, result: t.status === 'done' ? t.result : null, error: t.error || null }));
      case 'las_start': { const t = String(b.topic || '').slice(0, 200).trim(); if (t.length < 2) return res.status(400).json({ error: 'What would you like to learn?' });
        return res.status(200).json(await SX.start({ kind: 'las_build', args: { topic: t, goal: b.goal, level: b.level, minutes: b.minutes, style: b.style, mode: b.mode }, dedupe: 'las:' + t.toLowerCase() })); }
      case 'las_lesson': return res.status(200).json(await SX.start({ kind: 'las_lesson', args: { program_id: b.program_id, lesson_id: b.lesson_id }, dedupe: 'lesson:' + b.program_id + ':' + b.lesson_id }));
      case 'las_quiz': return res.status(200).json(await require('./_las').submitQuiz(b));
      case 'las_note': return res.status(200).json(await require('./_las').note(b));
      case 'las_archive': return res.status(200).json(await require('./_las').archive(b));
      case 'sx_task_cancel': return res.status(200).json(await SX.cancel(String(b.id || '')));
      case 'sx_doc_read': return res.status(200).json(await SX.docRead(b));
      case 'sx_voice_metric': return res.status(200).json(await SX.voiceMetric(b.samples));
      case 'neuro_goal': return res.status(200).json(await NEURO.goal(b));
      case 'neuro_islamic_mode': {
        if (typeof b.enabled !== 'boolean') return res.status(400).json({ error: 'Boolean required' });
        await setProfile('neuro_islamic_mode', String(b.enabled));
        // A new account switching Islamic Mode on gets its own five prayers to track (the owner already has his).
        if (b.enabled) { const have = await db('habits?select=id&kind=eq.prayer'); if (!have.length) await db('habits', { method: 'POST', body: ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map((name, i) => ({ name, kind: 'prayer', sort: i + 1 })) }); }
        return res.status(200).json({ ok: true, islamicMode: b.enabled });
      }
      // Commitment tracker, weekly review, "Why?" corrections (Jerome's feedback, 28 Nov 2026)
      case 'commit_add': return res.status(200).json(await COMMIT.add({ what: b.what, text: b.text, who: b.who, when: b.when, quote: b.quote, source: ['voice', 'typed', 'manual'].includes(b.source) ? b.source : 'manual', source_ref: b.source_ref }));
      case 'commit_update': return res.status(200).json(await COMMIT.update(b));
      case 'commit_reply': return res.status(200).json(await COMMIT.reply(b));
      case 'review_build': return res.status(200).json(await REVIEW.build({}));
      case 'why_correct': return res.status(200).json(await REVIEW.correct(b));
      case 'why_confirm': return res.status(200).json(await REVIEW.confirm(b));
      case 'neuro_learning': return res.status(200).json(await NEURO.setLearning(b));
      case 'neuro_mode': return res.status(200).json(await NEURO.setMode(b));
      case 'neuro_guest': return res.status(200).json(await NEURO.setGuest(b));
      case 'neuro_observe': { const L = NEURO.learning(await getProfile()); if (!(L.conversations || L.checkins)) return res.status(200).json({ ok: false, error: 'Learning is switched off; nothing recorded.' }); return res.status(200).json(await NEURO.addObservation(b, 'Freya, in conversation')); }
      case 'neuro_learned': return res.status(200).json(await NEURO.observationEdit(b));
      case 'neuro_futures': return res.status(200).json(await NEURO.futures(b));
      case 'neuro_futures_choose': return res.status(200).json(await NEURO.futuresChoose(b));
      case 'neuro_trainer_plan': return res.status(200).json(await NEURO.trainerPlan(b));
      case 'neuro_trainer_log': return res.status(200).json(await NEURO.trainerLog(b));
      case 'neuro_connect': return res.status(200).json(await NEURO.connectAnalyse(b));
      case 'neuro_sleep': return res.status(200).json(await NEURO.sleepSave(b));
      case 'neuro_sleep_delete': return res.status(200).json(await NEURO.sleepDelete(b.id));
      // Action ledger: propose never executes; approve binds id + exact-parameter hash, once, before expiry.
      case 'area_act': { // Freya-run areas: routine kinds run now (ledgered); anything else becomes an approval card
        const AU = AUTH, kind = String(b.kind || ''), pol = AU.POLICY[kind];
        if (!pol) return res.status(400).json({ ok: false, error: 'Unknown action. Denied by default.' });
        const INAPP = new Set(['plan_tune', 'plan_untune']); // only in-app, reversible routines run from a tap here
        return res.status(200).json(pol.authority === 'routine' && INAPP.has(kind) ? await AU.routine(kind, b.params || {}, String(b.why || 'From a Freya area plan')) : await AU.propose({ kind, params: b.params || {}, why: b.why }));
      }
      case 'action_propose': return res.status(200).json(await AUTH.propose({ kind: b.kind, params: b.params, why: b.why }));
      case 'action_approve': return res.status(200).json(await AUTH.approve(b.id, b.hash));
      case 'action_deny': return res.status(200).json(await AUTH.deny(b.id));
      case 'log': { const r = await logHabit(b.name, b.status || 'done', b.day); return res.status(r.forbidden ? 403 : 200).json(r); }
      // Prayers: only with evidence Freya has checked (camera stills while he prays, or a masjid photo).
      case 'prayer_log': return res.status(200).json(await SAL.logWithEvidence({ kind: b.kind, prayer: b.prayer, images: b.images, upload_id: b.upload_id }));
      case 'prayer_missed': return res.status(200).json(await SAL.markMissed(b.prayer));
      case 'salah_mode': return res.status(200).json(await SAL.setSalahMode(!!b.on, b.minutes));
      case 'add_habit': return res.status(200).json(await addHabit(b.name));
      case 'private': return res.status(200).json(await setPrivate(!!b.on, b.minutes));
      case 'brief_time': {
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time || '')) return res.status(400).json({ error: 'Use HH:MM' });
        await setProfile('brief_time', b.time); return res.status(200).json({ ok: true, time: b.time });
      }
      case 'phone_upload': case 'phone_note': if (!isOwner()) return res.status(403).json({ error: 'Phone awareness is only available in the owner\'s Android app.' }); break;
    }
    switch (b.action) {
      case 'phone_upload': return res.status(200).json(await PH.upload(b));
      case 'phone_note': return res.status(200).json(await PH.note(String(b.id || ''), b.answer));
      default: return res.status(400).json({ error: 'Unknown action' });
    }
  } catch (e) { if (e.ownerOnly || e.status === 403) return res.status(403).json({ error: 'Not available on this account.' }); if (e.status === 400) return res.status(400).json({ error: e.message }); return res.status(502).json({ error: /section_not_ready/.test(e.message) ? 'This section is not ready yet.' : /no_gemini_key/.test(e.message) ? 'Freya\'s reasoning is not configured here.' : 'Life engine error' }); }
});
