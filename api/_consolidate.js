// Continuous Personal Intelligence: scheduled, bounded consolidation per user (runs from cron inside that user's own
// context, at most once a day, plus on demand). Mostly database work, no AI: typing what Freya knows (fact / their own
// statement / observation / inferred pattern), merging duplicates (seen count + recency instead of copies), and
// deriving a few evidence-backed patterns from structured records (commitment follow-through, when they talk to
// Freya). Every pattern carries its evidence and counts, and they can correct or delete it in Vault.
// Nothing is recorded covertly: inputs are only what they said to Freya, what they confirmed, and their own records.
const { db, getProfile, clip } = require('./_db');
const norm = t => String(t || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const KIND_OF = src => /confirmed|corrected|correction/.test(src || '') ? 'fact' : /your conversations|convo/.test(src || '') ? 'statement' : /records|pattern/.test(src || '') ? 'pattern' : 'observation';
const RANK = { fact: 0, statement: 1, pattern: 2, observation: 3 };
const conf = n => n >= 12 ? 'high' : n >= 6 ? 'medium' : 'low';

async function typeAndMerge() {
  const rows = await db('neuro_observations?select=id,domain,text,evidence,confidence,source,status,kind,seen,last_seen,created_at&status=neq.dismissed&order=created_at.asc&limit=400');
  let typed = 0, merged = 0; const keep = new Map();
  for (const o of rows) {
    const k = KIND_OF(o.source);
    if (o.kind !== k && !(o.kind === 'pattern' && k === 'observation')) { await db(`neuro_observations?id=eq.${o.id}`, { method: 'PATCH', body: { kind: k } }); o.kind = k; typed++; }
    const key = o.domain + '|' + norm(o.text);
    const first = keep.get(key);
    if (!first) { keep.set(key, o); continue; }
    // the same thing learned twice: one record, seen more often, most recent date, strongest confidence/kind
    const best = RANK[o.kind] < RANK[first.kind] ? o.kind : first.kind;
    const c = ['low', 'medium', 'high']; const cf = c[Math.max(c.indexOf(first.confidence), c.indexOf(o.confidence))];
    await db(`neuro_observations?id=eq.${first.id}`, { method: 'PATCH', body: { seen: (first.seen || 1) + (o.seen || 1), last_seen: o.created_at, kind: best, confidence: cf, updated_at: new Date().toISOString() } });
    await db(`neuro_observations?id=eq.${o.id}`, { method: 'DELETE' });
    first.seen = (first.seen || 1) + (o.seen || 1); first.kind = best; first.confidence = cf; merged++;
  }
  return { typed, merged };
}

// Upsert one derived pattern (keyed by its domain + a stable tag in evidence), so it updates rather than duplicates.
async function putPattern(tag, domain, text, evidence, n) {
  const ex = await db(`neuro_observations?select=id,status&domain=eq.${domain}&evidence=like.${encodeURIComponent('[' + tag + ']*')}&limit=1`).catch(() => []);
  const body = { domain, text: clip(text, 300), evidence: clip(`[${tag}] ${evidence}`, 300), confidence: conf(n), source: 'patterns from your records', kind: 'pattern', last_seen: new Date().toISOString(), updated_at: new Date().toISOString() };
  if (ex[0]) { if (ex[0].status === 'corrected') return 'kept_correction'; await db(`neuro_observations?id=eq.${ex[0].id}`, { method: 'PATCH', body }); return 'updated'; }
  await db('neuro_observations', { method: 'POST', body }); return 'added';
}
async function derivePatterns() {
  const out = {}; const since = new Date(Date.now() - 42 * 864e5).toISOString();
  // 1. follow-through on commitments (last 6 weeks)
  const cs = await db(`neuro_commitments?select=status,due_at,done_at&created_at=gte.${since}&status=in.(done,missed)`).catch(() => []);
  if (cs.length >= 4) {
    const done = cs.filter(c => c.status === 'done').length, pct = Math.round(100 * done / cs.length);
    const wd = {}; cs.filter(c => c.status === 'missed' && c.due_at).forEach(c => { const d = new Date(c.due_at).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Europe/London' }); wd[d] = (wd[d] || 0) + 1; });
    const worst = Object.entries(wd).sort((a, b) => b[1] - a[1])[0];
    const miss = cs.length - done;
    out.followthrough = await putPattern('followthrough', 'routine', `Follows through on about ${pct}% of the things they commit to` + (worst && worst[1] >= 2 && worst[1] >= miss / 2 ? `; misses cluster on ${worst[0]}s` : '') + '.', `${done} kept, ${miss} missed in the last 6 weeks`, cs.length);
  }
  // 2. when they like to talk to Freya
  const ss = await db(`convo_sessions?select=started_at&started_at=gte.${since}&order=started_at.desc&limit=200`).catch(() => []);
  if (ss.length >= 6) {
    const b = { morning: 0, afternoon: 0, evening: 0, night: 0 };
    ss.forEach(s => { const h = +new Date(s.started_at).toLocaleString('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/London' }); b[h < 5 ? 'night' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : h < 23 ? 'evening' : 'night']++; });
    const top = Object.entries(b).sort((x, y) => y[1] - x[1])[0];
    if (top[1] / ss.length >= 0.45) out.talktime = await putPattern('talktime', 'routine', `Usually talks to Freya in the ${top[0]}.`, `${top[1]} of ${ss.length} conversations in the last 6 weeks`, ss.length);
  }
  return out;
}

async function run({ force } = {}) {
  const p = await getProfile();
  const today = new Date().toISOString().slice(0, 10);
  if (!force && p.consolidated_on === today) return { skipped: 'done_today' };
  const m = await typeAndMerge();
  const d = await derivePatterns();
  await require('./_db').setProfile('consolidated_on', today);
  return { ok: true, ...m, patterns: d };
}

// What Freya knows, typed, for her live context: facts and their own statements first, then patterns, most seen/recent.
async function contextLine() {
  const rows = await db('neuro_observations?select=text,kind,confidence,seen,last_seen,created_at&status=neq.dismissed&order=updated_at.desc&limit=80').catch(() => []);
  if (!rows.length) return '';
  const label = { fact: 'confirmed', statement: 'they said', observation: 'observed', pattern: 'pattern (inferred, tentative)' };
  const top = rows.sort((a, b) => (RANK[a.kind] - RANK[b.kind]) || ((b.seen || 1) - (a.seen || 1))).slice(0, 14);
  return top.map(o => `[${label[o.kind] || 'observed'}, ${o.confidence}${(o.seen || 1) > 1 ? ', seen ' + o.seen + 'x' : ''}, ${String(o.last_seen || o.created_at).slice(0, 10)}] ${clip(o.text, 160)}`).join('\n');
}
module.exports = { run, contextLine, typeAndMerge, derivePatterns, KIND_OF };
require('./_seamless').register('consolidate', async (args, progress) => { await progress({ step: 'Organising what Freya knows', pct: 30 }); return run({ force: !!args.force }); });
