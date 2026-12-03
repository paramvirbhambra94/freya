// LAS: Freya's Learning and Assessment System. A research step first (real, retrievable sources: Wikipedia and
// Crossref scholarly records, each stored with its URL), then a personalised syllabus (modules -> lessons) where every
// cited source id must exist in that list or it is removed; lessons with no source are labelled general knowledge.
// Lessons, quizzes (graded on the server; answers never sent to the browser before submitting), spaced repetition and a
// Knowledge Hub per programme. Never invents citations, quotes, statistics, Quran or hadith text.
const { db, clip, getProfile } = require('./_db');
let gen = (...a) => require('./_sections').gen(...a);
const _setGen = g => { gen = g; };
let fetchFn = (...a) => fetch(...a);
const _setFetch = f => { fetchFn = f; };
const S = d => ({ type: 'STRING', description: d });
const ARR = (items, d) => ({ type: 'ARRAY', items, description: d });
const OBJ = (properties, required) => ({ type: 'OBJECT', properties, required: required || Object.keys(properties) });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UA = { 'user-agent': 'NeuroLAS/1.0 (learning assistant; mailto:neuro8206@gmail.com)' };
const strip = t => String(t || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const addDays = n => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const RELIGIOUS = /\b(quran|qur'an|hadith|sunnah|tafsir|fiqh|islam|islamic|seerah|aqeedah|aqidah|salah|du'?a|dhikr|tajweed|arabic)\b/i;

// ---------------- research: real sources only ----------------
async function getJSON(url, ms = 7000) { const r = await fetchFn(url, { headers: UA, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error('src_' + r.status); return r.json(); }
async function wikipedia(q, n = 4) {
  const s = await getJSON(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&srlimit=${n}&origin=*`);
  const titles = ((s.query || {}).search || []).map(x => x.title).slice(0, n);
  const out = await Promise.all(titles.map(t => getJSON('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(t.replace(/ /g, '_'))).catch(() => null)));
  return out.filter(x => x && x.extract && x.type !== 'disambiguation').map(x => ({ type: 'encyclopedia', title: x.title, publisher: 'Wikipedia', url: (x.content_urls && x.content_urls.desktop && x.content_urls.desktop.page) || 'https://en.wikipedia.org/wiki/' + encodeURIComponent(x.title), excerpt: clip(x.extract, 900) }));
}
async function crossref(q, n = 3) {
  const j = await getJSON(`https://api.crossref.org/works?query=${encodeURIComponent(q)}&rows=${n + 7}&select=DOI,title,author,issued,abstract,container-title,type&filter=has-abstract:true`);
  // relevance guard: every significant word of the topic (stem match) must appear in the title, or the whole topic phrase in the abstract
  const toks = String(q).toLowerCase().split(/[^a-z\u00c0-\uffff0-9]+/).filter(x => x && !/\d/.test(x)), phrase = toks.join(' ');
  const words = toks.filter(x => x.length > 3).map(x => x.slice(0, Math.max(4, x.length - 2)));
  const rel = w => { const ti = strip(w.title[0]).toLowerCase(), ab = strip(w.abstract).toLowerCase();
    return (phrase.length > 3 && (ti.includes(phrase) || ab.includes(phrase))) || ((words.length === 1 || words.length >= 3) && words.every(x => ti.includes(x))); };
  return ((j.message || {}).items || []).filter(w => w.DOI && w.title && w.title[0] && w.abstract && rel(w)).slice(0, n).map(w => {
    const au = (w.author || []).filter(a => a.family).slice(0, 3).map(a => a.family).join(', ') + ((w.author || []).length > 3 ? ' et al.' : '');
    const y = (((w.issued || {})['date-parts'] || [[]])[0] || [])[0];
    return { type: 'scholarly', title: clip(strip(w.title[0]), 200), authors: au || null, year: y || null, publisher: clip((w['container-title'] || [])[0] || '', 120) || null, url: 'https://doi.org/' + w.DOI, doi: w.DOI, excerpt: clip(strip(w.abstract).replace(/^abstract\s*/i, ''), 900) };
  });
}
async function research(topic, extra = []) {
  const qs = [topic, ...extra].slice(0, 2);
  const got = await Promise.all([...qs.map(q => wikipedia(q, 3).catch(() => [])), crossref(topic, 3).catch(() => [])]);
  const seen = new Set(), list = [];
  for (const s of got.flat()) { if (seen.has(s.url)) continue; seen.add(s.url); list.push(s); }
  return list.slice(0, 9).map((s, i) => ({ id: 'S' + (i + 1), ...s, retrieved: today() }));
}
const srcText = src => src.map(s => `[${s.id}] ${s.title}${s.authors ? ' - ' + s.authors : ''}${s.year ? ' (' + s.year + ')' : ''} (${s.publisher || s.type}): ${s.excerpt}`).join('\n');
const cites = (ids, src) => [...new Set((Array.isArray(ids) ? ids : []).map(x => String(x).trim().toUpperCase()).filter(x => src.some(s => s.id === x)))];

// ---------------- syllabus ----------------
const SYL = OBJ({
  title: S('programme title'), summary: S('2 sentences: what they will be able to do at the end'), outcomes: ARR(S('measurable learning outcome'), '3-5 outcomes'),
  modules: ARR(OBJ({ title: S('module title'), why: S('one line: why this module matters for THEIR goal'),
    lessons: ARR(OBJ({ title: S('lesson title'), objectives: ARR(S('objective'), '1-3'), minutes: { type: 'NUMBER', description: 'minutes, fitting their daily time' }, sources: ARR(S('source id like S2 that this lesson draws on; ONLY ids from the list'), '0-3') }), '2-4 lessons') }), '3-5 modules'),
  assessment: S('one line: how progress will be checked (quizzes, spaced reviews, a final project or recap)')
});
async function build(args, progress = async () => true) {
  const topic = clip(String(args.topic || ''), 200).trim(); if (topic.length < 2) throw Object.assign(new Error('Tell Freya what you want to learn.'), { permanent: true });
  const prof = { goal: clip(args.goal || '', 300), level: clip(args.level || 'beginner', 60), minutes: Math.max(5, Math.min(180, parseInt(args.minutes, 10) || 20)), style: clip(args.style || '', 200), mode: args.mode === 'research' ? 'research' : 'teaching' };
  let id = UUID.test(String(args.program_id || '')) ? args.program_id : null;
  if (!id) { const r = await db('las_programs', { method: 'POST', prefer: 'return=representation', body: { topic, profile: prof, status: 'building' } }); id = r[0].id; }
  else await db(`las_programs?id=eq.${id}`, { method: 'PATCH', body: { status: 'building', updated_at: new Date().toISOString() } });
  if (await progress({ step: 'Researching real sources on ' + topic, pct: 15, program_id: id }) === false) return null;
  const src = await research(topic, prof.goal ? [topic + ' ' + prof.goal.split(/\s+/).slice(0, 4).join(' ')] : []);
  if (await progress({ step: `Found ${src.length} sources; designing your syllabus`, pct: 45, program_id: id }) === false) return null;
  const known = await require('./_consolidate').contextLine().catch(() => '');
  const relig = RELIGIOUS.test(topic) ? '\nThis is a religious topic: do NOT write any Quran verse, hadith text or ruling from memory. Lessons may point to where to read (e.g. "Surah Al-Baqarah, verse 255") and must recommend a qualified teacher for rulings.' : '';
  const r = await gen([{ text: `Design a personalised ${prof.mode === 'research' ? 'research-led study' : 'teaching'} programme. British English.
TOPIC: ${topic}
THEIR GOAL: ${prof.goal || 'not stated: assume a practical working understanding'}
LEVEL: ${prof.level}. TIME: about ${prof.minutes} minutes a day. STYLE: ${prof.style || 'clear, practical, examples first'}.
WHAT FREYA KNOWS ABOUT THEM (use to personalise, never quote back): ${clip(known, 1200) || 'little yet'}
SOURCES (cite by id; never cite anything not listed; if a lesson is general knowledge, give it no sources):
${srcText(src) || '(no sources could be retrieved: give lessons no sources)'}${relig}` }], SYL, { timeout: 40000, maxTokens: 3500, reason: 'low' });
  const mods = (r && Array.isArray(r.modules) ? r.modules : []).slice(0, 5).map((m, mi) => ({ id: 'm' + (mi + 1), title: clip(m.title, 120), why: clip(m.why, 200),
    lessons: (Array.isArray(m.lessons) ? m.lessons : []).slice(0, 4).map((l, li) => { const c = cites(l.sources, src); return { id: `m${mi + 1}l${li + 1}`, title: clip(l.title, 140), objectives: (l.objectives || []).slice(0, 3).map(o => clip(o, 200)), minutes: Math.max(5, Math.min(90, +l.minutes || prof.minutes)), sources: c, general: !c.length }; }) })).filter(m => m.lessons.length);
  if (!mods.length) throw new Error('syllabus_empty');
  const syllabus = { title: clip(r.title || topic, 140), summary: clip(r.summary, 400), outcomes: (r.outcomes || []).slice(0, 5).map(o => clip(o, 200)), assessment: clip(r.assessment, 200), modules: mods };
  await db(`las_programs?id=eq.${id}`, { method: 'PATCH', body: { syllabus, sources: src, status: 'active', hub: { terms: [], notes: [] }, progress: { done: [], scores: {} }, updated_at: new Date().toISOString() } });
  await progress({ step: 'Syllabus ready', pct: 95, program_id: id });
  return { ok: true, program_id: id, title: syllabus.title, modules: mods.length, lessons: mods.reduce((s, m) => s + m.lessons.length, 0), sources: src.length };
}

// ---------------- lessons and assessment ----------------
const LES = OBJ({
  sections: ARR(OBJ({ heading: S('heading'), text: S('80-160 words, clear and concrete; no invented statistics'), sources: ARR(S('source id from the list, only if the text draws on it'), '0-2') }), '2-4 sections'),
  example: S('one worked example or scenario tied to their goal'),
  key_terms: ARR(OBJ({ term: S('term'), meaning: S('one-line meaning') }), '2-5'),
  exercise: S('one short practice task they can do in a few minutes'),
  quiz: ARR(OBJ({ q: S('question testing understanding, not trivia'), options: ARR(S('option'), 'exactly 4'), answer: { type: 'INTEGER', description: 'index 0-3 of the correct option' }, why: S('one-line explanation'), sources: ARR(S('source id'), '0-1') }), '3-4 questions')
});
const findLesson = (p, lid) => { for (const m of (p.syllabus || {}).modules || []) for (const l of m.lessons) if (l.id === lid) return { m, l }; return null; };
async function lesson(args, progress = async () => true) {
  if (!UUID.test(String(args.program_id || ''))) throw Object.assign(new Error('Unknown programme'), { permanent: true });
  const p = (await db(`las_programs?select=*&id=eq.${args.program_id}`))[0]; if (!p) throw Object.assign(new Error('Unknown programme'), { permanent: true });
  const f = findLesson(p, String(args.lesson_id || '')); if (!f) throw Object.assign(new Error('Unknown lesson'), { permanent: true });
  if (f.l.content) return { ok: true, program_id: p.id, lesson_id: f.l.id, cached: true };
  await progress({ step: 'Writing the lesson: ' + f.l.title, pct: 30 });
  const src = p.sources || [], use = f.l.sources.length ? src.filter(s => f.l.sources.includes(s.id)) : src.slice(0, 4);
  const relig = RELIGIOUS.test(p.topic) ? '\nReligious topic: never write Quran verses, hadith text or rulings from memory; point to where to read and to a qualified teacher.' : '';
  const r = await gen([{ text: `Write one lesson for ${p.profile.level || 'a beginner'} learner, about ${p.profile.minutes || 20} minutes. British English, warm and clear.
PROGRAMME: ${p.syllabus.title}. MODULE: ${f.m.title}. LESSON: ${f.l.title}. OBJECTIVES: ${f.l.objectives.join('; ')}. THEIR GOAL: ${p.profile.goal || 'practical understanding'}.
Cite only these sources by id where the text draws on them; never invent a source, quote or statistic:
${srcText(use) || '(none: no citations)'}${relig}` }], LES, { timeout: 40000, maxTokens: 3000, reason: 'low' });
  const content = {
    sections: (r.sections || []).slice(0, 4).map(s => ({ heading: clip(s.heading, 120), text: clip(s.text, 1400), sources: cites(s.sources, src) })),
    example: clip(r.example, 900), key_terms: (r.key_terms || []).slice(0, 5).map(k => ({ term: clip(k.term, 60), meaning: clip(k.meaning, 200) })), exercise: clip(r.exercise, 500),
    quiz: (r.quiz || []).filter(q => q && Array.isArray(q.options) && q.options.length === 4 && Number.isInteger(+q.answer) && +q.answer >= 0 && +q.answer < 4).slice(0, 4).map(q => ({ q: clip(q.q, 300), options: q.options.map(o => clip(o, 160)), answer: +q.answer, why: clip(q.why, 300), sources: cites(q.sources, src) })),
    written_at: new Date().toISOString()
  };
  if (!content.sections.length || !content.quiz.length) throw new Error('lesson_incomplete');
  // Re-read and patch only this lesson (another lesson may have been written meanwhile)
  const fresh = (await db(`las_programs?select=syllabus,hub&id=eq.${p.id}`))[0];
  const fl = findLesson(fresh, f.l.id); fl.l.content = content;
  const hub = fresh.hub || { terms: [], notes: [] };
  for (const k of content.key_terms) if (!(hub.terms || []).some(t => t.term.toLowerCase() === k.term.toLowerCase())) (hub.terms = hub.terms || []).push({ ...k, lesson: f.l.id });
  await db(`las_programs?id=eq.${p.id}`, { method: 'PATCH', body: { syllabus: fresh.syllabus, hub, updated_at: new Date().toISOString() } });
  return { ok: true, program_id: p.id, lesson_id: f.l.id };
}
// Spaced repetition (SM-2 style, simplified): strong answers push the next review out, weak ones bring it back tomorrow.
const STEPS = [1, 3, 7, 14, 30, 60];
async function submitQuiz(b) {
  if (!UUID.test(String(b.program_id || ''))) return { ok: false, error: 'Unknown programme' };
  const p = (await db(`las_programs?select=*&id=eq.${b.program_id}`))[0]; if (!p) return { ok: false, error: 'Unknown programme' };
  const f = findLesson(p, String(b.lesson_id || '')); if (!f || !f.l.content) return { ok: false, error: 'Lesson not ready' };
  const quiz = f.l.content.quiz, ans = Array.isArray(b.answers) ? b.answers : [];
  const marks = quiz.map((q, i) => ({ correct: +ans[i] === q.answer, answer: q.answer, why: q.why, sources: q.sources }));
  const score = marks.filter(m => m.correct).length / quiz.length;
  const prev = await db(`las_attempts?select=score&program_id=eq.${p.id}&item=eq.${f.l.id}&order=id.desc&limit=10`).catch(() => []);
  const streak = (() => { let n = 0; for (const a of prev) { if (+a.score >= 0.8) n++; else break; } return n; })();
  const days = score >= 0.8 ? STEPS[Math.min(streak + 1, STEPS.length - 1)] : score >= 0.5 ? 2 : 1; // first strong result: 3 days, then 7, 14, 30, 60
  const next = addDays(days), kind = b.review ? 'review' : 'quiz';
  await db('las_attempts', { method: 'POST', body: { program_id: p.id, item: f.l.id, kind, score, detail: { answers: ans.slice(0, 4) }, next_review: next } });
  const pr = p.progress || { done: [], scores: {} }; if (!pr.done.includes(f.l.id)) pr.done.push(f.l.id); pr.scores = pr.scores || {}; pr.scores[f.l.id] = Math.round(score * 100);
  const total = p.syllabus.modules.reduce((s, m) => s + m.lessons.length, 0);
  await db(`las_programs?id=eq.${p.id}`, { method: 'PATCH', body: { progress: pr, status: pr.done.length >= total ? 'completed' : p.status === 'completed' ? 'active' : p.status, updated_at: new Date().toISOString() } });
  return { ok: true, score: Math.round(score * 100), marks, next_review: next, review_in_days: days, done: pr.done.length, total };
}
async function due() {
  const rows = await db(`las_attempts?select=program_id,item,score,next_review,created_at&order=id.desc&limit=400`).catch(() => []);
  const latest = new Map(); for (const a of rows) { const k = a.program_id + '|' + a.item; if (!latest.has(k)) latest.set(k, a); }
  const d = today(), items = [...latest.values()].filter(a => a.next_review && a.next_review <= d);
  if (!items.length) return [];
  const ps = await db(`las_programs?select=id,topic,syllabus,status&id=in.(${[...new Set(items.map(i => i.program_id))].join(',')})`).catch(() => []);
  return items.map(a => { const p = ps.find(x => x.id === a.program_id); if (!p || p.status === 'archived') return null; const f = findLesson(p, a.item); return f && { program_id: p.id, topic: p.topic, lesson_id: a.item, lesson: f.l.title, last_score: Math.round(+a.score * 100), due: a.next_review }; }).filter(Boolean);
}
// Views (quiz answers removed until submitted)
const publicLesson = l => { if (!l.content) return l; const c = l.content; return { ...l, content: { ...c, quiz: c.quiz.map(q => ({ q: q.q, options: q.options, sources: q.sources })) } }; };
async function list() {
  const rows = await db('las_programs?select=id,topic,profile,syllabus,progress,status,updated_at,created_at&status=neq.archived&order=updated_at.desc&limit=20');
  return { programs: rows.map(p => { const total = ((p.syllabus || {}).modules || []).reduce((s, m) => s + m.lessons.length, 0); return { id: p.id, topic: p.topic, title: (p.syllabus || {}).title || p.topic, status: p.status, mode: (p.profile || {}).mode, done: ((p.progress || {}).done || []).length, total, updated_at: p.updated_at }; }), due: await due() };
}
async function get(id) {
  if (!UUID.test(String(id))) return { ok: false, error: 'Unknown programme' };
  const p = (await db(`las_programs?select=*&id=eq.${id}`))[0]; if (!p) return { ok: false, error: 'Unknown programme' };
  const syl = p.syllabus ? { ...p.syllabus, modules: p.syllabus.modules.map(m => ({ ...m, lessons: m.lessons.map(publicLesson) })) } : null;
  return { ok: true, id: p.id, topic: p.topic, profile: p.profile, status: p.status, syllabus: syl, sources: p.sources, hub: p.hub, progress: p.progress, created_at: p.created_at };
}
async function note(b) {
  if (!UUID.test(String(b.program_id || ''))) return { ok: false };
  const p = (await db(`las_programs?select=hub&id=eq.${b.program_id}`))[0]; if (!p) return { ok: false, error: 'Unknown programme' };
  const hub = p.hub || { terms: [], notes: [] }, t = clip(String(b.text || ''), 600).trim();
  if (b.remove != null) hub.notes = (hub.notes || []).filter((_, i) => i !== +b.remove); else if (t) (hub.notes = hub.notes || []).push({ text: t, at: new Date().toISOString() });
  await db(`las_programs?id=eq.${b.program_id}`, { method: 'PATCH', body: { hub } }); return { ok: true, hub };
}
async function archive(b) { if (!UUID.test(String(b.program_id || ''))) return { ok: false }; await db(`las_programs?id=eq.${b.program_id}`, { method: 'PATCH', body: { status: 'archived' } }); return { ok: true }; }
async function contextLine() {
  const L = await list().catch(() => null); if (!L || !L.programs.length) return '';
  return L.programs.slice(0, 4).map(p => `"${p.title}" ${p.done}/${p.total} lessons${p.status === 'building' ? ' (building)' : ''}`).join('; ') + (L.due.length ? `. Reviews due: ${L.due.slice(0, 3).map(d => d.lesson).join(', ')}` : '');
}
module.exports = { research, build, lesson, submitQuiz, due, list, get, note, archive, contextLine, cites, _setGen, _setFetch, STEPS };
const SX = require('./_seamless');
SX.register('las_build', (a, p) => build(a, p));
SX.register('las_lesson', (a, p) => lesson(a, p));
