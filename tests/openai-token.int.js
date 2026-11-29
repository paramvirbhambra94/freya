// /api/token on OpenAI, against the local stack: owner and tester get a Realtime client secret with the same persona
// and tools; the API key stays server-side; tester persona is gender-neutral; AI_PROVIDER=gemini rolls back.
// Run: SUPABASE_URL=http://127.0.0.1:3011 SUPABASE_SECRET_KEY=sb_secret_local node tests/openai-token.int.js
process.env.GEMINI_API_KEY = 'gem-test'; process.env.OPENAI_API_KEY = 'sk-live-should-never-leak';
const realFetch = global.fetch; const oa = [], gem = [];
global.fetch = async (url, opts = {}) => { const u = String(url);
  if (u.startsWith('https://api.openai.com/v1/realtime/client_secrets')) { oa.push({ body: JSON.parse(opts.body), headers: opts.headers }); return new Response(JSON.stringify({ value: 'ek_test_123', expires_at: 1 }), { status: 200 }); }
  if (u.includes('generativelanguage.googleapis.com')) { gem.push(u); return new Response(JSON.stringify({ name: 'auth_tokens/gem' }), { status: 200 }); }
  return realFetch(url, opts); };
const { sign } = require('../api/_auth'); const token = require('../api/token.js');
const TESTER = process.env.TESTER_ID || 'b0000000-0000-4000-8000-0000000000aa';
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? ' :: ' + x : '')); } };
async function call(claims) { const cookie = 'freya_s=' + await sign({ ...claims, exp: Date.now() + 864e5 }); let status = 200, out = null; const h = {};
  const res = { setHeader: (k, v) => { h[k] = v; }, getHeader: k => h[k], status(c) { status = c; return res; }, json(j) { out = j; return res; }, send(t) { out = t; return res; }, end() { return res; } };
  await token({ method: 'POST', query: {}, headers: { cookie }, body: {} }, res); return { status, out }; }
(async () => {
  const o = await call({ sub: 'owner' });
  ok(o.status === 200 && o.out.provider === 'openai' && o.out.token === 'ek_test_123', 'owner gets an OpenAI Realtime client secret', JSON.stringify(o.out).slice(0, 200));
  ok(!JSON.stringify(o.out).includes('sk-live'), 'API key never in the response');
  const s = oa[0] && oa[0].body.session;
  ok(s && s.type === 'realtime' && s.audio.output.voice === 'marin', 'voice marin', s && s.audio && s.audio.output.voice);
  ok(s && s.audio.input.format.rate === 24000 && s.audio.output.format.rate === 24000, '24 kHz PCM both ways');
  ok(s && s.audio.input.turn_detection.interrupt_response === true, 'natural interruptions on');
  ok(s && s.tools.length > 20 && s.tools.every(t => t.type === 'function' && t.parameters.type === 'object') && s.tools.some(t => t.name === 'track_commitment'), 'existing tools passed as functions', s && s.tools.length);
  ok(s && /Freya/.test(s.instructions) && s.instructions.length > 2000, 'same Freya persona + memory context', s && s.instructions.length);
  ok(oa[0].headers.authorization === 'Bearer sk-live-should-never-leak', 'key used server-side only (header)');
  const t = await call({ sub: 'user', uid: TESTER });
  const ts = oa[1] && oa[1].body.session;
  ok(t.status === 200 && t.out.provider === 'openai', 'tester gets OpenAI too', t.status + ' ' + JSON.stringify(t.out).slice(0, 120));
  ok(ts && !/\b(Eesah|JSE|Tyseley)\b/.test(ts.instructions), 'tester persona has none of the owner\'s details');
  ok(ts && !/\b(he|him|his)\b/.test(ts.instructions.replace(/"[^"]*"/g, '')), 'tester persona gender-neutral', ts && (ts.instructions.match(/.{30}\b(he|him|his)\b.{30}/) || [''])[0]);
  ok(ts && !ts.tools.some(t => /google|calendar|create_event/.test(t.name)), 'tester has no owner-only Google tools', ts && ts.tools.filter(t => /google|calendar|event/.test(t.name)).map(t => t.name).join(','));
  process.env.AI_PROVIDER = 'gemini'; const g = await call({ sub: 'owner' });
  ok(g.status === 200 && g.out.provider !== 'openai' && gem.length > 0 && oa.length === 2, 'AI_PROVIDER=gemini rolls back to Gemini Live', JSON.stringify(g.out).slice(0, 120));
  delete process.env.AI_PROVIDER;
  console.log(`${pass}/${pass + fail} passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
