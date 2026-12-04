// Islamic Mode visibility, with two separate accounts (on / off). Watches the Salah button from the very first frame
// (no flash while preferences load), checks the API and her session instructions/tools for each account.
// Run: NODE_PATH=/workspace/mu-e2e/node_modules SUPABASE_URL=http://127.0.0.1:3011 SUPABASE_SECRET_KEY=sb_secret_local node tests/islamic.browser.mjs
import { createRequire } from 'module'; import { execSync } from 'child_process';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const { sign } = require('../api/_auth'); const D = require('../api/_db');
const BASE = process.env.BASE || 'http://127.0.0.1:8097/';
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? ' :: ' + x : '')); } };
const sql = q => execSync(`psql -h /tmp -p 54339 -U postgres -d freya -qAt -c "${q.replace(/"/g, '\\"')}"`).toString().trim();
const U = { on: 'a1500000-0000-4000-8000-0000000000a1', off: 'a1500000-0000-4000-8000-0000000000a0' };
for (const [k, id] of Object.entries(U)) {
  sql(`insert into app_users (id,name,role,status) values ('${id}','Isl ${k} Tester','tester','active') on conflict (id) do update set status='active'`);
  sql(`insert into profile (user_id,key,value) values ('${id}','onboarding_status','complete'),('${id}','neuro_islamic_mode','${k === 'on'}') on conflict (user_id,key) do update set value=excluded.value`);
}
const b = await chromium.launch();
for (const [k, id] of Object.entries(U)) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'freya_s', value: await sign({ sub: 'user', uid: id, exp: Date.now() + 864e5 }), url: BASE }]);
  await ctx.addInitScript(() => { sessionStorage.setItem('fsplash', '1'); window.__sbtnSeen = []; const t0 = performance.now();
    const chk = () => { const e = document.getElementById('sbtn'); if (e) { const cs = getComputedStyle(e); const vis = !e.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && e.getClientRects().length > 0; if (vis) window.__sbtnSeen.push(Math.round(performance.now() - t0)); } requestAnimationFrame(chk); }; requestAnimationFrame(chk); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(3500);
  const seen = await p.evaluate(() => window.__sbtnSeen.length ? window.__sbtnSeen[0] : null);
  const pr = await p.evaluate(() => fetch('/api/state?neuro=preferences').then(r => r.json()));
  if (k === 'off') {
    ok(seen === null, 'Islamic Mode OFF: Salah button never shown, not even for a frame while loading', seen);
    ok(pr.islamicMode === false, 'OFF: API says off');
    const life = await p.evaluate(() => { document.querySelector('#n-nav [data-page=life]').click(); return new Promise(r => setTimeout(() => r(document.getElementById('nx-root').textContent), 800)); });
    ok(!/Deen|Salah/.test(life), 'OFF: Life shows no Deen/Salah', life.slice(0, 120));
    const dp = await p.evaluate(() => { window.freyaNeuro.go('deen'); return new Promise(r => setTimeout(() => r({ page: window.freyaNeuro.page(), dn: !!document.getElementById('dn') }), 600)); });
    ok(dp.page !== 'deen' && !dp.dn, 'OFF: the Deen screen cannot be opened', JSON.stringify(dp));
    const st = await p.evaluate(() => fetch('/api/state?neuro=deen').then(r => r.status)); ok(st === 403, 'OFF: Deen API refuses (403)', st);
    const vl = await p.evaluate(() => { document.querySelector('#n-nav [data-page=vault]').click(); return new Promise(r => setTimeout(() => r({ deen: !!document.querySelector('[data-vc=deen]'), cats: document.querySelectorAll('[data-vc]').length, txt: document.getElementById('nx-root').textContent }), 1500)); });
    ok(!vl.deen && vl.cats >= 8 && !/Deen|Salah/.test(vl.txt), 'OFF: Vault library has no Deen category or records', JSON.stringify({ deen: vl.deen, cats: vl.cats }));
  } else {
    ok(seen !== null, 'Islamic Mode ON: Salah button shown', seen);
    ok(pr.islamicMode === true, 'ON: API says on');
    await p.click('#sbtn'); await p.waitForTimeout(1500);
    const d = await p.evaluate(() => ({ page: window.freyaNeuro.page(), rows: document.querySelectorAll('.dn-pr').length, labels: [...document.querySelectorAll('.dn-pr .dn-st')].map(e => e.textContent), jam: !!document.querySelector('.dn-t small') && /Jama/.test(document.querySelector('.dn-salah').textContent), badge: document.querySelector('#sbtn b').textContent }));
    ok(d.page === 'deen' && d.rows === 5, 'ON: the home Salah button opens the full Deen screen with five prayers', JSON.stringify(d));
    ok(d.jam && d.labels.every(l => !/missed/i.test(l)), "ON: start vs jama'ah shown; nothing labelled missed", d.labels.join('|'));
    ok(d.badge === '', 'ON: no score on the Salah button', d.badge);
    const vl = await p.evaluate(() => { document.querySelector('#n-nav [data-page=vault]').click(); return new Promise(r => setTimeout(() => r(!!document.querySelector('[data-vc=deen]')), 1500)); });
    ok(vl, 'ON: Vault library has the Deen category');
  }
  ok(!errs.length, k + ': no page errors', errs.join(' | '));
  await ctx.close();
  // her instructions and tools for this account
  const tk = require('../api/token.js');
  await D.runAs({ uid: id, owner: false, role: 'tester', name: `Isl ${k} Tester`, first: 'Isl' }, async () => {
    const c = await tk.loadContext({}); const per = tk.persona({ ...c, mode: 'companion' });
    ok(k === 'on' ? /ISLAMIC MODE: ON/.test(per) : /ISLAMIC MODE: OFF/.test(per) && !/Prayer times today/.test(per), k + ': session instructions match Islamic Mode');
    const N = require('../api/_neuro'); ok(N.islamicOn(c.profile || {}) === (k === 'on'), k + ': server gate (cron nudges, deen tools) agrees');
  });
}
await b.close();
console.log(`${pass}/${pass + fail} passed`); process.exit(fail ? 1 : 0);
