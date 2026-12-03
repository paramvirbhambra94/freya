// Seamless Intelligence: shared async task engine + voice telemetry.
// Tasks (Futures analysis, LAS builds, research, consolidation) get a persistent id the moment they start, so Freya
// keeps talking while they run. Real progress only (handlers report it), cancellable, deduped per user, retried a
// bounded number of times by the cron runner if a run dies. Every read/write is scoped to the calling user (_db).
const { db, uid, getProfile, setProfile, current, runAs, clip } = require('./_db');

const KINDS = ['futures', 'las_build', 'las_lesson', 'research', 'consolidate'];
const MAX_ATTEMPTS = 3, LEASE_MS = 4 * 60e3;
const HANDLERS = {}; // kind -> async (args, progress) => result
const register = (kind, fn) => { HANDLERS[kind] = fn; };
const load = kind => { if (HANDLERS[kind]) return HANDLERS[kind];
  try { ({ futures: () => require('./_futures'), las_build: () => require('./_las'), las_lesson: () => require('./_las'), consolidate: () => require('./_consolidate'), research: () => require('./_las') }[kind] || (() => null))(); } catch (e) {}
  return HANDLERS[kind]; };
const view = t => t && ({ id: t.id, kind: t.kind, status: t.status, progress: t.progress || {}, result: t.status === 'done' ? t.result : null, error: t.status === 'failed' ? t.error : null, created_at: t.created_at, updated_at: t.updated_at });

async function start({ kind, args, dedupe, run }) {
  if (!KINDS.includes(kind)) throw Object.assign(new Error('unknown_task_kind'), { status: 400 });
  const key = dedupe ? clip(String(dedupe), 160) : null;
  if (key) { // the same request while one is still going: hand back that one, never start a duplicate
    const ex = await db(`neuro_tasks?select=*&dedupe=eq.${encodeURIComponent(key)}&status=in.(queued,running)&limit=1`);
    if (ex && ex[0]) return { ...view(ex[0]), deduped: true };
  }
  let row;
  try { [row] = await db('neuro_tasks', { method: 'POST', prefer: 'return=representation', body: { kind, args: args || {}, dedupe: key, status: 'queued', progress: { step: 'queued', pct: 0 } } }); }
  catch (e) { if (/23505|duplicate/.test(e.message) && key) { const ex = await db(`neuro_tasks?select=*&dedupe=eq.${encodeURIComponent(key)}&status=in.(queued,running)&limit=1`); if (ex && ex[0]) return { ...view(ex[0]), deduped: true }; } throw e; }
  if (run) return view(await runTask(row.id));
  return view(row);
}

async function get(id) { const r = await db(`neuro_tasks?select=*&id=eq.${encodeURIComponent(id)}`); return view(r && r[0]) || { error: 'not_found' }; }
async function list({ kind, active } = {}) {
  const r = await db(`neuro_tasks?select=*&order=created_at.desc&limit=20${kind ? '&kind=eq.' + encodeURIComponent(kind) : ''}${active ? '&status=in.(queued,running)' : ''}`);
  return { tasks: (r || []).map(view) };
}
async function cancel(id) {
  const r = await db(`neuro_tasks?id=eq.${encodeURIComponent(id)}&status=in.(queued,running)`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'cancelled', updated_at: new Date().toISOString(), lease_until: null } });
  return r && r[0] ? view(r[0]) : await get(id);
}

// Claim (queued, or running with an expired lease) -> run the handler -> done/failed. Progress written as it goes.
async function runTask(id) {
  const now = new Date();
  const [t] = await db(`neuro_tasks?select=*&id=eq.${encodeURIComponent(id)}`) || [];
  if (!t) return null;
  const LMS = t.kind === 'futures' ? 75000 : LEASE_MS, lease = new Date(Date.now() + LMS).toISOString(); // futures run inside one 60s function
  if (!(t.status === 'queued' || (t.status === 'running' && (!t.lease_until || new Date(t.lease_until) < now)))) return t;
  if ((t.attempts || 0) >= MAX_ATTEMPTS) { const [f] = await db(`neuro_tasks?id=eq.${t.id}`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'failed', error: 'gave_up_after_' + MAX_ATTEMPTS + '_attempts', updated_at: now.toISOString() } }); return f; }
  const claimed = await db(`neuro_tasks?id=eq.${t.id}&status=eq.${t.status}&attempts=eq.${t.attempts || 0}`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'running', attempts: (t.attempts || 0) + 1, lease_until: lease, updated_at: now.toISOString() } });
  if (!claimed || !claimed[0]) return (await db(`neuro_tasks?select=*&id=eq.${t.id}`))[0]; // someone else has it
  const h = load(t.kind);
  if (!h) { const [f] = await db(`neuro_tasks?id=eq.${t.id}`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'failed', error: 'no_handler', updated_at: new Date().toISOString() } }); return f; }
  let cancelled = false;
  const progress = async p => { // real progress from the handler; also notices a cancel
    const r = await db(`neuro_tasks?id=eq.${t.id}&status=eq.running`, { method: 'PATCH', prefer: 'return=representation', body: { progress: p, lease_until: new Date(Date.now() + LMS).toISOString(), updated_at: new Date().toISOString() } }).catch(() => null);
    if (r && !r.length) cancelled = true;
    return !cancelled;
  };
  try {
    const result = await h(t.args || {}, progress, t);
    if (cancelled) return (await db(`neuro_tasks?select=*&id=eq.${t.id}`))[0];
    const [d] = await db(`neuro_tasks?id=eq.${t.id}&status=eq.running`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'done', result: result == null ? {} : result, progress: { step: 'done', pct: 100 }, lease_until: null, error: null, updated_at: new Date().toISOString() } });
    return d || (await db(`neuro_tasks?select=*&id=eq.${t.id}`))[0];
  } catch (e) {
    const final = (t.attempts || 0) + 1 >= MAX_ATTEMPTS || e.permanent;
    const [f] = await db(`neuro_tasks?id=eq.${t.id}&status=eq.running`, { method: 'PATCH', prefer: 'return=representation', body: { status: final ? 'failed' : 'queued', error: clip(String(e.message || e), 200), lease_until: null, updated_at: new Date().toISOString() } }).catch(() => []);
    return f || null;
  }
}

// Cron: pick up queued work and runs that died mid-way (expired lease), for the current user context.
async function sweep(limit = 2) {
  const now = new Date().toISOString();
  const r = await db(`neuro_tasks?select=id&or=(status.eq.queued,and(status.eq.running,lease_until.lt.${now}))&attempts=lt.${MAX_ATTEMPTS}&kind=neq.futures&order=created_at.asc&limit=${limit}`).catch(() => []);
  const out = [];
  for (const x of r || []) { try { const t = await runTask(x.id); out.push(t && t.status); } catch (e) { out.push('err'); } }
  // stale tasks that used every attempt
  await db(`neuro_tasks?status=eq.running&lease_until=lt.${now}&attempts=gte.${MAX_ATTEMPTS}`, { method: 'PATCH', body: { status: 'failed', error: 'gave_up', updated_at: now } }).catch(() => {});
  return out;
}

// Voice telemetry: numbers only (latency ms, kind). Last 60 kept per user.
async function voiceMetric(samples) {
  const ok = (Array.isArray(samples) ? samples : []).slice(0, 20).map(s => ({ kind: ['turn', 'after_tool'].includes(s.kind) ? s.kind : 'turn', ms: Math.max(0, Math.min(60000, Math.round(+s.ms || 0))), tool_ms: s.tool_ms ? Math.min(60000, Math.round(+s.tool_ms)) : null, at: +s.at || Date.now() })).filter(s => s.ms > 0);
  if (!ok.length) return { ok: true, n: 0 };
  const p = await getProfile(); let cur = []; try { cur = JSON.parse(p.voice_latency || '[]'); } catch (e) {}
  const next = cur.concat(ok).slice(-60);
  await setProfile('voice_latency', JSON.stringify(next));
  return { ok: true, n: ok.length };
}
function stats(arr) { const v = arr.map(x => x.ms).sort((a, b) => a - b); if (!v.length) return null; const q = f => v[Math.min(v.length - 1, Math.floor(f * v.length))]; return { n: v.length, p50: q(0.5), p90: q(0.9), min: v[0], max: v[v.length - 1] }; }
async function voiceStats() {
  const p = await getProfile(); let cur = []; try { cur = JSON.parse(p.voice_latency || '[]'); } catch (e) {}
  let probe = null; try { probe = JSON.parse(p.voice_probe_last || 'null'); } catch (e) {}
  return { device: { turn: stats(cur.filter(x => x.kind === 'turn')), after_tool: stats(cur.filter(x => x.kind === 'after_tool')) }, probe };
}

// Documents shared with Freya: read for this conversation only (nothing stored here), summarised for her to talk through.
const DOC_SCHEMA = { type: 'OBJECT', properties: { title: { type: 'STRING' }, summary: { type: 'STRING', description: '2-3 plain sentences: what this document is and what matters in it' }, points: { type: 'ARRAY', items: { type: 'STRING' }, description: 'up to 6 key facts, figures, dates or actions exactly as written' }, unclear: { type: 'STRING', description: 'anything unreadable or ambiguous, else empty' } }, required: ['title', 'summary', 'points'] };
async function docRead({ name, mime, data }) {
  const m = String(mime || ''), b64 = String(data || '');
  if (!b64 || b64.length > 4.4e6) return { ok: false, error: b64 ? 'too_big' : 'empty' };
  const isPdf = /pdf/.test(m) || /\.pdf$/i.test(name || ''), isText = /^text\//.test(m) || /\.(txt|md|csv)$/i.test(name || '');
  if (!isPdf && !isText) return { ok: false, error: 'type' };
  const ask = `Read this document the user just shared with their assistant, Freya. File name: "${clip(name, 120)}". Extract only what is actually in it; never invent figures. British English.`;
  const parts = isPdf ? [{ text: ask }, { inlineData: { mimeType: 'application/pdf', data: b64 } }] : [{ text: ask + '\n\nDOCUMENT TEXT:\n' + Buffer.from(b64, 'base64').toString('utf8').slice(0, 24000) }];
  try {
    const r = await require('./_sections').gen(parts, DOC_SCHEMA, { timeout: 40000, maxTokens: 900 });
    const j = typeof r === 'string' ? JSON.parse(r) : r;
    if (!j || !j.summary) return { ok: false, error: 'unreadable' };
    return { ok: true, title: clip(j.title || name, 120), summary: clip(j.summary, 700), points: (j.points || []).slice(0, 6).map(x => clip(x, 200)), unclear: clip(j.unclear || '', 200) };
  } catch (e) { return { ok: false, error: /key|configured/i.test(e.message) ? 'no_ai' : 'read_failed' }; }
}

module.exports = { docRead, KINDS, register, start, get, list, cancel, runTask, sweep, voiceMetric, voiceStats };
