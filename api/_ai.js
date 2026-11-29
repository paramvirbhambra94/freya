// Central AI provider switch for Freya (one persona, one tool set, two engines).
// AI_PROVIDER=openai uses OpenAI (Realtime for live voice, Responses for text/vision/structured output) when
// OPENAI_API_KEY is set; anything else, or a missing key, keeps Gemini. Rollback = unset AI_PROVIDER.
// The API key never leaves the server: live voice gets a short-lived client secret minted here.
const { isOwner, current, getProfile, setProfile } = require('./_db');

const OPENAI = 'https://api.openai.com/v1';
const M = {
  realtime: () => process.env.OPENAI_REALTIME_MODEL || 'gpt-realtime-2.1',   // per OpenAI Realtime docs (Nov 2026)
  text: () => process.env.OPENAI_TEXT_MODEL || 'gpt-5.6-terra',              // per OpenAI docs example; override in env
  transcribe: () => process.env.OPENAI_TRANSCRIBE_MODEL || 'gpt-4o-mini-transcribe',
  voice: () => process.env.OPENAI_VOICE || 'marin'
};
const provider = () => (process.env.AI_PROVIDER === 'openai' && process.env.OPENAI_API_KEY ? 'openai' : 'gemini');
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
async function respond(parts, schema, { timeout = 30000, maxTokens } = {}) {
  await capCheck();
  const content = parts.map(p => {
    if (p.text != null) return { type: 'input_text', text: String(p.text) };
    const d = p.inline_data || p.inlineData; if (!d) return null;
    const mime = d.mime_type || d.mimeType || 'image/jpeg';
    return /^image\//.test(mime) ? { type: 'input_image', image_url: `data:${mime};base64,${d.data}` } : { type: 'input_file', filename: 'upload', file_data: `data:${mime};base64,${d.data}` };
  }).filter(Boolean);
  const body = { model: M.text(), input: [{ role: 'user', content }], max_output_tokens: maxTokens || MAX_OUT(), store: false,
    ...(schema ? { text: { format: { type: 'json_schema', name: 'freya_output', schema: toJsonSchema(schema), strict: false } } } : {}) };
  const r = await fetch(OPENAI + '/responses', { method: 'POST', headers: { authorization: 'Bearer ' + process.env.OPENAI_API_KEY, 'content-type': 'application/json', 'OpenAI-Safety-Identifier': safetyId() }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('openai_' + r.status);
  const t = typeof j.output_text === 'string' ? j.output_text : (j.output || []).filter(o => o.type === 'message').flatMap(o => o.content || []).filter(c => c.type === 'output_text').map(c => c.text).join('');
  return schema ? JSON.parse(t) : t.trim();
}

// Realtime: short-lived client secret for one live voice session (same persona + tools as Gemini).
async function realtimeSecret({ instructions, tools }) {
  const session = {
    type: 'realtime', model: M.realtime(), instructions,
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

module.exports = { provider, respond, realtimeSecret, toJsonSchema, toTools, M };
