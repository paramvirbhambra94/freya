// Provider switch: OpenAI with key, AI_PROVIDER=gemini rolls back; schema conversion; Gemini fallback on OpenAI errors.
process.env.SUPABASE_SECRET_KEY = 'sb_secret_test'; process.env.GEMINI_API_KEY = 'test'; process.env.LUNCHFLOW_API_KEY = '';
const test = require('node:test'), assert = require('node:assert');
const { makeMock } = require('./pgmock');
const mock = makeMock(); const calls = [];
let oaReply = null;
global.fetch = async (url, opts) => { const u = String(url); if (u.startsWith('https://api.openai.com/')) { calls.push({ u, body: JSON.parse(opts.body), headers: opts.headers }); if (typeof oaReply === 'function') { const x = oaReply(JSON.parse(opts.body)); return new Response(JSON.stringify(x.body), { status: x.status }); } if (!oaReply) return new Response('{}', { status: 500 }); return new Response(JSON.stringify(oaReply), { status: 200 }); } return mock(url, opts); };
const { ownerCtx, runAs } = require('../api/_db');
const AI = require('../api/_ai'), S = require('../api/_sections'), T = require('../api/token');

test('OpenAI when the key is set; Gemini without it or with AI_PROVIDER=gemini (rollback)', () => {
  delete process.env.AI_PROVIDER; delete process.env.OPENAI_API_KEY; assert.strictEqual(AI.provider(), 'gemini');
  process.env.OPENAI_API_KEY = 'sk-test'; assert.strictEqual(AI.provider(), 'openai');
  process.env.AI_PROVIDER = 'gemini'; assert.strictEqual(AI.provider(), 'gemini');
  process.env.AI_PROVIDER = 'openai'; delete process.env.OPENAI_API_KEY; assert.strictEqual(AI.provider(), 'gemini');
  process.env.OPENAI_API_KEY = 'sk-test'; assert.strictEqual(AI.provider(), 'openai');
});
test('Gemini schemas and tools convert to JSON Schema', () => {
  const s = AI.toJsonSchema({ type: 'OBJECT', properties: { a: { type: 'STRING', nullable: true }, b: { type: 'ARRAY', items: { type: 'NUMBER' } } }, required: ['a'] });
  assert.deepStrictEqual(s, { type: 'object', properties: { a: { type: ['string', 'null'] }, b: { type: 'array', items: { type: 'number' } } }, required: ['a'] });
  const tools = AI.toTools(T.LIFE_TOOLS);
  assert.ok(tools.length === T.LIFE_TOOLS.length && tools.every(t => t.type === 'function' && t.parameters.type === 'object'));
  assert.ok(!JSON.stringify(tools).match(/"type":"(OBJECT|STRING|ARRAY)"/));
});
test('gen() uses Responses with structured output; falls back to Gemini when OpenAI fails', async () => {
  process.env.AI_PROVIDER = 'openai'; process.env.OPENAI_API_KEY = 'sk-test';
  oaReply = { output: [{ type: 'message', content: [{ type: 'output_text', text: '{"ok":true}' }] }] };
  const r = await runAs(ownerCtx(), () => S.gen([{ text: 'hi' }, { inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } }], { type: 'OBJECT', properties: { ok: { type: 'BOOLEAN' } } }));
  assert.deepStrictEqual(r, { ok: true });
  const c = calls[calls.length - 1]; assert.ok(c.u.endsWith('/v1/responses') && c.body.text.format.type === 'json_schema' && c.body.input[0].content[1].type === 'input_image' && c.body.max_output_tokens > 0);
  assert.ok(!JSON.stringify(c.body).includes('sk-test'), 'key only in the header');
  oaReply = null; const before = mock.gemini.length;
  await runAs(ownerCtx(), () => S.gen([{ text: 'hi' }], null)); assert.ok(mock.gemini.length > before, 'Gemini fallback used');
  delete process.env.AI_PROVIDER; delete process.env.OPENAI_API_KEY;
});

test('falls back to the next OpenAI model when the key cannot use the first; drops unsupported reasoning', async () => {
  process.env.OPENAI_API_KEY = 'sk-test'; delete process.env.AI_PROVIDER; const seen = [];
  oaReply = b => { seen.push(b.model + (b.reasoning ? ':r' : '')); if (b.model === AI.M.text()) return { status: 404, body: { error: { code: 'model_not_found' } } };
    if (b.reasoning) return { status: 400, body: { error: { param: 'reasoning.effort', message: 'unsupported' } } };
    return { status: 200, body: { output: [{ type: 'message', content: [{ type: 'output_text', text: 'fine' }] }] } }; };
  const r = await runAs(ownerCtx(), () => AI.respond([{ text: 'hi' }], null, { reason: 'medium' }));
  assert.strictEqual(r, 'fine'); assert.deepStrictEqual(seen, [AI.M.text() + ':r', AI.M.textFallback[0] + ':r', AI.M.textFallback[0]]);
  oaReply = null; delete process.env.OPENAI_API_KEY;
});
