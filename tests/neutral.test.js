// Gender-neutral wording for other accounts (no "he/him/his" about a tester); the owner's wording is unchanged.
process.env.SUPABASE_SECRET_KEY = 'sb_secret_test'; process.env.GEMINI_API_KEY = 'test'; process.env.LUNCHFLOW_API_KEY = '';
const test = require('node:test'), assert = require('node:assert');
const { makeMock } = require('./pgmock');
const mock = makeMock(); global.fetch = mock;
const { ownerCtx, runAs } = require('../api/_db');
const WHO = require('../api/_who'), T = require('../api/token');
const TESTER = { uid: 'b0000000-0000-4000-8000-0000000000bb', first: 'Sabah', name: 'Sabah Janjua', owner: false };
const PRON = /\b(he|him|his|himself|He|His|Him|HE|HIS|HIM)\b/;
const ctx = { mode: 'companion', profile: { islamic_mode: 'on' }, memory: true, memories: [{ category: 'people', content: 'Her dad says his car needs fixing' }], answers: [] };

test('tester persona: no he/him/his in instructions, their name used, their own memories untouched', () => runAs(TESTER, () => {
  const p = T.persona(ctx);
  const memLine = 'Her dad says his car needs fixing';
  assert.ok(p.includes(memLine), 'memory kept verbatim');
  const rest = p.replace(memLine, '').replace(WHO.genderNote(), '');
  const hit = rest.match(new RegExp('.{40}' + PRON.source + '.{20}'));
  assert.ok(!hit, 'pronoun left: ' + (hit && hit[0]));
  assert.ok(/Sabah/.test(p) && /Never assume their gender/.test(p));
  assert.ok(!/Eesah|JSE/.test(p));
}));

test('tester tools and futures persona are neutral', () => runAs(TESTER, () => {
  const d = WHO.neutralAll(T.LIFE_TOOLS);
  assert.deepStrictEqual(d.map(x => x.name), T.LIFE_TOOLS.map(x => x.name), 'tool names unchanged');
  const hit = JSON.stringify(d).match(new RegExp('.{30}' + PRON.source + '.{20}')); assert.ok(!hit, 'tool text: ' + (hit && hit[0]));
  const fp = WHO.neutral(T.futuresPersona({ profile: {} }, ''));
  const h2 = fp.match(new RegExp('.{30}' + PRON.source + '.{20}')); assert.ok(!h2, 'futures: ' + (h2 && h2[0]));
}));

test('Gemini prompts for testers lead with the no-assumed-gender note; owner prompts do not', async () => {
  const S = require('../api/_sections');
  mock.gemini.length = 0; mock.geminiReply = '{"ok":true}';
  await runAs(TESTER, () => S.gen([{ text: 'Summarise what he said.' }], null).catch(() => {}));
  await runAs(ownerCtx(), () => S.gen([{ text: 'Summarise what he said.' }], null).catch(() => {}));
  const bodies = mock.gemini.map(g => JSON.stringify(g));
  assert.ok(bodies.length >= 2, 'two Gemini calls seen');
  assert.ok(/Never assume their gender/.test(bodies[0]) && /Sabah/.test(bodies[0]));
  assert.ok(!/Never assume their gender/.test(bodies[bodies.length - 1]));
});

test('owner wording is exactly as before', () => runAs(ownerCtx(), () => {
  const p = T.persona(ctx);
  assert.ok(/Eesah/.test(p) && /\bhis\b/.test(p) && !/Never assume their gender/.test(p));
  assert.strictEqual(WHO.neutral('Let him lead.'), 'Let him lead.');
}));
