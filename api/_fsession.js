// Persistent Futures session controller (server-side, per user, in the profile). One live decision at a time:
// what was asked and answered (so nothing is asked twice, max 3 questions), the build task, the slide he is on, and
// bounded retries. Survives a reload, a dropped call or another device, so Freya resumes at the right slide.
const { getProfile, setProfile, clip } = require('./_db');
const KEY = 'futures_session', MAXQ = 3, MAX_RETRIES = 2, STALE_MS = 12 * 36e5;
const qnorm = q => String(q || '').toLowerCase().replace(/[^a-z0-9£ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const sameQ = (a, b) => { a = qnorm(a); b = qnorm(b); if (!a || !b) return false; if (a === b || a.includes(b) || b.includes(a)) return true;
  const A = new Set(a.split(' ').filter(w => w.length > 3)), B = b.split(' ').filter(w => w.length > 3); if (!A.size || !B.length) return false;
  return B.filter(w => A.has(w)).length / Math.max(A.size, B.length) >= 0.6; };
const fresh = () => ({ sid: Math.random().toString(36).slice(2, 10), question: '', stage: 'gathering', asked: [], answers: [], asks: 0, task_id: null, future_id: null, slide: 0, slides: 0, retries: 0, loops: 0, agreed: null, created: Date.now(), updated: Date.now() });
async function load() { const p = await getProfile(); try { const s = JSON.parse(p[KEY] || 'null'); if (s && Date.now() - s.updated < STALE_MS) return s; } catch (e) {} return null; }
async function store(s) { s.updated = Date.now(); await setProfile(KEY, JSON.stringify(s)); return s; }
const pub = s => s && { sid: s.sid, question: s.question, stage: s.stage, asked: s.asked, answers: s.answers, questions_left: Math.max(0, MAXQ - s.asked.length), task_id: s.task_id, future_id: s.future_id, slide: s.slide, slides: s.slides, retries: s.retries, agreed: s.agreed, updated: s.updated };

async function op(b) {
  const o = String(b.op || 'get'); let s = await load();
  if (o === 'get') return { ok: true, session: pub(s) };
  if (o === 'clear') { await setProfile(KEY, ''); return { ok: true, session: null }; }
  if (o === 'begin') {
    const q = clip(String(b.question || ''), 600).trim();
    if (s && q && (sameQ(q, s.question) || !s.question) && s.stage !== 'done') { if (!s.question) s.question = q; return { ok: true, resumed: !!s.asked.length || s.stage !== 'gathering', session: pub(await store(s)) }; }
    if (s && !q) return { ok: true, resumed: true, session: pub(s) };
    s = fresh(); s.question = q; return { ok: true, resumed: false, session: pub(await store(s)) };
  }
  if (!s) { s = fresh(); s.question = clip(String(b.question || ''), 600); }
  if (o === 'ask') { // filter proposed questions: never twice, never already answered, max 3 in total
    s.asks++;
    const out = [];
    for (const x of (Array.isArray(b.questions) ? b.questions : [])) {
      const q = clip(typeof x === 'string' ? x : x && x.q, 200); if (!q) continue;
      if (s.asked.some(a => sameQ(a, q)) || s.answers.some(a => sameQ(a.q, q)) || out.some(a => sameQ(a.q, q))) continue;
      out.push(typeof x === 'string' ? { q } : { ...x, q });
    }
    const allowed = out.slice(0, Math.max(0, MAXQ - s.asked.length));
    allowed.forEach(x => s.asked.push(x.q));
    // loop detection: asked again with nothing new answered, or the cap reached -> stop gathering and build
    const loop = s.asks >= 3 && !allowed.length;
    if (loop) s.loops++;
    const go = !allowed.length;
    if (go && s.stage === 'gathering') s.stage = 'ready';
    await store(s);
    return { ok: true, questions: allowed, build_now: go, loop_detected: loop, session: pub(s) };
  }
  if (o === 'answer') {
    for (const a of (Array.isArray(b.answers) ? b.answers : [b])) {
      const q = clip(a && a.q, 200), t = clip(a && a.a, 400); if (!t || !t.trim()) continue;
      const i = s.answers.findIndex(x => sameQ(x.q, q)); if (i >= 0) s.answers[i] = { q, a: t }; else s.answers.push({ q, a: t });
      if (!s.asked.some(x => sameQ(x, q))) s.asked.push(q);
    }
    s.answers = s.answers.slice(-6); await store(s); return { ok: true, session: pub(s) };
  }
  if (o === 'building') { s.stage = 'building'; s.task_id = clip(String(b.task_id || ''), 60) || null; await store(s); return { ok: true, session: pub(s) }; }
  if (o === 'failed') { // bounded: after 2 failures stop retrying automatically; answers are kept
    s.retries++; s.stage = s.retries >= MAX_RETRIES ? 'stalled' : 'ready'; await store(s);
    return { ok: true, retry: s.retries < MAX_RETRIES, session: pub(s) };
  }
  if (o === 'presenting') { s.stage = 'presenting'; s.future_id = clip(String(b.future_id || ''), 60) || null; s.slides = +b.slides || 0; s.slide = 0; s.retries = 0; await store(s); return { ok: true, session: pub(s) }; }
  if (o === 'slide') { s.slide = Math.max(0, Math.min(40, parseInt(b.index, 10) || 0)); await store(s); return { ok: true, session: pub(s) }; }
  if (o === 'agree') { s.agreed = !!b.agreed; await store(s); return { ok: true, session: pub(s) }; }
  if (o === 'done') { s.stage = 'done'; await store(s); return { ok: true, session: pub(s) }; }
  return { ok: false, error: 'unknown op' };
}
// One line for Freya's live context: where the current decision is, so a reconnect resumes rather than restarts.
async function contextLine() {
  const s = await load().catch(() => null); if (!s || !s.question || s.stage === 'done') return '';
  const st = { gathering: `gathering (asked: ${s.asked.join(' | ') || 'nothing yet'}; answered: ${s.answers.map(a => a.q + ' → ' + a.a).join(' | ') || 'nothing yet'})`, ready: 'ready to build (ask nothing more)', building: 'the analysis is building in the background', stalled: 'the engine stalled twice; answers kept, he can tap Try again', presenting: `presenting, on slide ${s.slide} of ${Math.max(0, s.slides - 1)}${s.agreed === true ? ', he agreed with the recommendation' : ''}` }[s.stage] || s.stage;
  return `"${clip(s.question, 160)}": ${st}. Resume from here; never re-ask what is answered.`;
}
module.exports = { op, load, contextLine, sameQ, MAXQ };
