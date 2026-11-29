// Central AI provider switch for Freya (one persona, one tool set, two engines).
// With OPENAI_API_KEY set, Freya uses OpenAI (Realtime for live voice, Responses for text/vision/structured output) when
// OPENAI_API_KEY is set; anything else, or a missing key, keeps Gemini. Rollback = set AI_PROVIDER=gemini.
// The API key never leaves the server: live voice gets a short-lived client secret minted here.
const { isOwner, current, getProfile, setProfile } = require('./_db');

const OPENAI = 'https://api.openai.com/v1';
const M = {
  realtime: () => process.env.OPENAI_REALTIME_MODEL || 'gpt-realtime-2.1',   // per OpenAI Realtime docs (Nov 2026)
  text: () => process.env.OPENAI_TEXT_MODEL || 'gpt-6.2-sol',                // OpenAI models page (Nov 2026): go-to everyday/agent model
  textFallback: ['gpt-6.1-sol', 'gpt-5.5'],                                   // tried in order if the key cannot use the first
  transcribe: () => process.env.OPENAI_TRANSCRIBE_MODEL || 'gpt-transcribe',
  voice: () => process.env.OPENAI_VOICE || 'marin'
};
// OpenAI whenever its key is configured; AI_PROVIDER=gemini is the one-switch rollback.
const provider = () => (process.env.AI_PROVIDER !== 'gemini' && process.env.OPENAI_API_KEY ? 'openai' : 'gemini');
const DAILY_CAP = () => +process.env.AI_DAILY_CAP || 300; // text/vision requests per tester per day (owner unlimited)
const MAX_OUT = () => +process.env.AI_MAX_OUTPUT_TOKENS || 4000;

// Gemini-style schema (type: 'OBJECT', nullable) -> JSON Schema for OpenAI tools / structured outputs.
function toJsonSchema(s) {
  if (Array.isArray(s)) return s.map(toJsonSchema);
  if (!s || typeof s !== 'object') return s;
  const o = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'nullable' || k === 'propertyOrdering') continue;
    if (k === 'type' && typeof v === 'string') o.type = v.toLowerCase();
    else if (k === 'properties') o.properties = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, toJsonSchema(pv)]));
    else o[k] = toJsonSchema(v);
  }
  if (s.nullable && o.type) o.type = [o.type, 'null'];
  return o;
}
// Tool declarations (Gemini functionDeclarations) -> Realtime/Responses function tools.
const toTools = decls => (decls || []).map(d => ({ type: 'function', name: d.name, description: d.description || '', parameters: d.parameters ? toJsonSchema(d.parameters) : { type: 'object', properties: {} } }));

// Per-tester daily request cap (cost guard). Owner unlimited.
async function capCheck() {
  if (isOwner()) return;
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  let u = {}; try { u = JSON.parse((await getProfile()).ai_usage || '{}'); } catch (e) {}
  const n = u.day === day ? (u.n || 0) : 0;
  if (n >= DAILY_CAP()) throw new Error('ai_daily_cap');
  setProfile('ai_usage', JSON.stringify({ day, n: n + 1 })).catch(() => {});
}
const safetyId = () => { const c = current() || {}; return require('crypto').createHash('sha256').update('neuro|' + (c.uid || 'anon')).digest('hex').slice(0, 64); };

// Responses API: parts = [{ text } | { inline_data|inlineData: { mime_type|mimeType, data } }], schema = Gemini-style or null.
async function respond(parts, schema, { timeout = 30000, maxTokens, reason } = {}) {
  await capCheck();
  const content = parts.map(p => {
    if (p.text != null) return { type: 'input_text', text: String(p.text) };
    const d = p.inline_data || p.inlineData; if (!d) return null;
    const mime = d.mime_type || d.mimeType || 'image/jpeg';
    return /^image\//.test(mime) ? { type: 'input_image', image_url: `data:${mime};base64,${d.data}` } : { type: 'input_file', filename: 'upload', file_data: `data:${mime};base64,${d.data}` };
  }).filter(Boolean);
  const body = { model: M.text(), input: [{ role: 'user', content }], max_output_tokens: (maxTokens || MAX_OUT()) * (reason === 'high' ? 3 : 1), store: false, reasoning: { effort: reason || process.env.AI_REASONING || 'low' },
    ...(schema ? { text: { format: { type: 'json_schema', name: 'freya_output', schema: toJsonSchema(schema), strict: false } } } : {}) };
  const models = [M.text(), ...M.textFallback.filter(m => m !== M.text())], t0 = Date.now();
  let r, j = {};
  for (let i = 0; i < models.length; i++) {
    body.model = models[i];
    r = await fetch(OPENAI + '/responses', { method: 'POST', headers: { authorization: 'Bearer ' + process.env.OPENAI_API_KEY, 'content-type': 'application/json', 'OpenAI-Safety-Identifier': safetyId() }, body: JSON.stringify(body), signal: AbortSignal.timeout(Math.max(5000, timeout - (Date.now() - t0))) });
    j = await r.json().catch(() => ({}));
    if (r.ok) break;
    const err = j.error || {};
    if (r.status === 400 && /reasoning/.test(err.param || err.message || '') && body.reasoning) { delete body.reasoning; i--; continue; } // model without reasoning effort
    if (!(r.status === 404 || (r.status === 400 && /model/.test(err.param || err.code || '')) || r.status === 403)) break;       // only retry "can't use this model"
  }
  if (!r.ok) throw new Error('openai_' + r.status + (j.error && j.error.message ? ': ' + String(j.error.message).replace(/(sk|key)[-_][\w-]+/gi, '***').slice(0, 140) : ''));
  if (j.status === 'incomplete') throw new Error('openai_incomplete: ' + ((j.incomplete_details || {}).reason || 'unknown') + ' (output ' + ((j.usage || {}).output_tokens || '?') + ' tokens)');
  const t = typeof j.output_text === 'string' ? j.output_text : (j.output || []).filter(o => o.type === 'message').flatMap(o => o.content || []).filter(c => c.type === 'output_text').map(c => c.text).join('');
  return schema ? JSON.parse(t) : t.trim();
}

// Realtime: short-lived client secret for one live voice session (same persona + tools as Gemini).
// How she sounds on OpenAI voices (Realtime models follow delivery direction in the instructions).
const VOICE_STYLE = `\n\nVOICE DELIVERY: warm, low and unhurried, with a soft, confident, slightly playful American warmth; smile in the voice; relaxed pacing with natural pauses; never breathy-performative, never robotic or salesy. Short spoken sentences. If interrupted, stop and listen.`;
async function realtimeSecret({ instructions, tools }) {
  const session = {
    type: 'realtime', model: M.realtime(), instructions: instructions + VOICE_STYLE,
    max_output_tokens: +process.env.AI_REALTIME_MAX_TOKENS || 1500,
    audio: {
      input: { format: { type: 'audio/pcm', rate: 24000 }, transcription: { model: M.transcribe() }, turn_detection: { type: 'semantic_vad', eagerness: 'low', create_response: true, interrupt_response: true } },
      output: { format: { type: 'audio/pcm', rate: 24000 }, voice: M.voice() }
    },
    ...(tools && tools.length ? { tools: toTools(tools), tool_choice: 'auto' } : {})
  };
  const r = await fetch(OPENAI + '/realtime/client_secrets', { method: 'POST', headers: { authorization: 'Bearer ' + process.env.OPENAI_API_KEY, 'content-type': 'application/json', 'OpenAI-Safety-Identifier': safetyId() }, body: JSON.stringify({ expires_after: { anchor: 'created_at', seconds: 600 }, session }), signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.value) throw new Error('openai_realtime_' + r.status);
  return { token: j.value, model: M.realtime(), voice: M.voice(), expires_at: j.expires_at };
}

// Live self-test (no user data, booleans + model names only). Throttled to once per 10 minutes by the caller.
async function health() {
  const out = { provider: provider(), key: !!process.env.OPENAI_API_KEY, rollback: process.env.AI_PROVIDER === 'gemini', models: { realtime: M.realtime(), text: M.text(), voice: M.voice() } };
  if (!out.key) return out;
  const H = { authorization: 'Bearer ' + process.env.OPENAI_API_KEY, 'content-type': 'application/json' };
  const t0 = Date.now();
  try { // 1. authentication + which models this key can use
    const r = await fetch(OPENAI + '/models', { headers: H, signal: AbortSignal.timeout(10000) }); const j = await r.json().catch(() => ({}));
    const ids = (j.data || []).map(m => m.id);
    out.auth = r.ok ? 'ok' : 'http_' + r.status;
    out.available = { realtime: ids.includes(M.realtime()), text: ids.includes(M.text()), transcribe: ids.includes(M.transcribe()) };
    out.candidates = { realtime: ids.filter(i => /realtime/.test(i) && !/preview|mini/.test(i)).sort().slice(-6), text: ids.filter(i => /^gpt-[56][.\d]*(-[a-z]+)?$/.test(i)).sort().slice(-12), transcribe: ids.filter(i => /transcribe/.test(i)).slice(-4) };
  } catch (e) { out.auth = 'error:' + e.message; }
  try { // 2. Responses reasoning + tool calling
    const body = { model: M.text(), store: false, max_output_tokens: 1200, tool_choice: 'required', reasoning: { effort: 'medium' },
      tools: toTools([{ name: 'track_commitment', description: 'Track something the user said they will do.', parameters: { type: 'OBJECT', properties: { text: { type: 'STRING' }, due: { type: 'STRING', description: 'ISO date-time' } }, required: ['text'] } }]),
      input: [{ role: 'user', content: [{ type: 'input_text', text: 'Today is 2026-11-29. I will call my mum tomorrow at 6pm, please track that.' }] }] };
    const r = await fetch(OPENAI + '/responses', { method: 'POST', headers: H, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) }); const j = await r.json().catch(() => ({}));
    const fc = (j.output || []).find(o => o.type === 'function_call');
    out.responses = r.ok ? 'ok' : 'http_' + r.status + (j.error && j.error.code ? ':' + j.error.code : '');
    out.tool_call = fc ? { name: fc.name, args: (() => { try { return JSON.parse(fc.arguments); } catch (e) { return null; } })() } : null;
    out.reasoning_tokens = j.usage && j.usage.output_tokens_details ? j.usage.output_tokens_details.reasoning_tokens : null;
    out.usage_tool = j.usage ? { in: j.usage.input_tokens, out: j.usage.output_tokens } : null;
  } catch (e) { out.responses = 'error:' + e.message; }
  try { // 2b. the app's own structured-output path (respond(), as Futures/sections use it), with reasoning
    const D = require('./_db'); const t1 = Date.now();
    const r = await D.runAs(D.ownerCtx(), () => respond([{ text: 'A plan needs 6 hours a week; the person has 4 free hours a week. Is it realistic? Answer in JSON.' }], { type: 'OBJECT', properties: { realistic: { type: 'BOOLEAN' }, reason: { type: 'STRING' } }, required: ['realistic', 'reason'] }, { reason: 'medium', maxTokens: 800 }));
    out.structured = { ok: typeof r.realistic === 'boolean', realistic: r.realistic, reason: String(r.reason || '').slice(0, 160), ms: Date.now() - t1 };
  } catch (e) { out.structured = 'error:' + e.message; }
  let secret = null;
  try { // 3. Realtime client secret
    const o = await realtimeSecret({ instructions: 'You are Freya, a warm assistant. Keep replies to one short sentence.', tools: [{ name: 'track_commitment', description: 'Track a commitment.', parameters: { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] } }] });
    secret = o.token; out.realtime_secret = /^ek_/.test(secret) ? 'ok' : 'unexpected_format';
  } catch (e) { out.realtime_secret = e.message; }
  if (secret && typeof WebSocket === 'function') { // 4. live voice session with that secret: text in, speech + transcript out
    out.voice = await new Promise(done => {
      const v = { connected: false, audio_bytes: 0, transcript: '', tool_call: null };
      const ws = new WebSocket('wss://api.openai.com/v1/realtime?model=' + encodeURIComponent(M.realtime()), ['realtime', 'openai-insecure-api-key.' + secret]);
      const end = why => { v.end = why; try { ws.close(); } catch (e) {} done(v); };
      const timer = setTimeout(() => end('timeout'), 20000);
      ws.onerror = () => { clearTimeout(timer); end('ws_error'); };
      ws.onmessage = ev => { let e; try { e = JSON.parse(ev.data); } catch (x) { return; }
        if (e.type === 'session.created') { v.connected = true; v.voice = e.session && ((e.session.audio && e.session.audio.output && e.session.audio.output.voice) || e.session.voice); ws.send(JSON.stringify({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Say hello to Eesah in one short sentence.' }] } })); ws.send(JSON.stringify({ type: 'response.create' })); }
        else if (e.type === 'response.output_audio.delta' || e.type === 'response.audio.delta') v.audio_bytes += Math.floor((e.delta || '').length * 3 / 4);
        else if (e.type === 'response.output_audio_transcript.delta' || e.type === 'response.audio_transcript.delta') v.transcript += e.delta || '';
        else if (e.type === 'error') { v.error = e.error && (e.error.code || e.error.message); clearTimeout(timer); end('error'); }
        else if (e.type === 'response.done') { v.status = e.response && e.response.status; v.usage = e.response && e.response.usage ? { in: e.response.usage.input_tokens, out: e.response.usage.output_tokens, audio_out: (e.response.usage.output_token_details || {}).audio_tokens } : null; clearTimeout(timer); end('done'); } };
    });
  }
  out.ms = Date.now() - t0;
  return out;
}

module.exports = { health, provider, respond, realtimeSecret, toJsonSchema, toTools, M };
