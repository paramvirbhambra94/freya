// Browser layout + flow check for commitments, weekly review, "Why?" and quick start, against the local stack
// (real API handlers via tests/devserver.js). Audits overlap / clipping / overflow on each screen and sheet.
// Run: NODE_PATH=/workspace/mu-e2e/node_modules SUPABASE_URL=http://127.0.0.1:3011 SUPABASE_SECRET_KEY=sb_secret_local BASE=http://127.0.0.1:8097/ node tests/layout.browser.js
const { chromium } = require('playwright');
const { sign } = require('../api/_auth');
const BASE = process.env.BASE || 'http://127.0.0.1:8097/', OUT = process.env.OUT || '/workspace/neuro-jerome-shots';
const TESTER = process.env.TESTER_ID || 'b0000000-0000-4000-8000-0000000000aa';
const RUN = Array.from({ length: 5 }, () => 'abcdefghjkmnpqrstuvwxyz'[Math.floor(Math.random() * 23)]).join('');
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); const ONLY = process.env.SIZES ? process.env.SIZES.split(',') : null;
  const probs = [], errors = []; let pass = 0;
  for (const who of ['owner', 'tester']) for (const [W, H, desk] of [[412, 891], [412, 915], [1440, 900, true]].filter(x => !ONLY || ONLY.includes(x[0] + 'x' + x[1]))) {
    const tag = `${who}-${W}x${H}`;
    const ctx = await b.newContext({ viewport: { width: W, height: H }, isMobile: !desk, hasTouch: !desk, deviceScaleFactor: 1, permissions: ['microphone'] });
    const tok = await sign(who === 'owner' ? { sub: 'owner', exp: Date.now() + 864e5 } : { sub: 'user', uid: TESTER, exp: Date.now() + 864e5 });
    await ctx.addCookies([{ name: 'freya_s', value: tok, url: BASE }]);
    await ctx.addInitScript(() => { sessionStorage.setItem('fsplash', '1'); window.WebSocket = class { constructor() { this.readyState = 0; } send() {} close() {} }; });
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(tag + ' PAGEERROR ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|404/.test(m.text())) errors.push(tag + ' console: ' + m.text()); });
    await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(2200);
    const audit = async name => { const before = probs.length; await AUDIT(p, tag + '-' + name, probs, OUT); if (probs.length === before) pass++; };
    // Home: Your day + Commitments (+ quick start for the tester)
    await audit('home');
    if (who === 'tester' && !(await p.$('#nx-start:not([hidden])'))) probs.push(tag + ': quick start card missing for new tester');
    // commitments now live in the Life command centre (Coming up), not duplicated on Home
    if (await p.$('#nx-home #nx-commit, main [data-page=home] #nx-commit')) probs.push(tag + ': commitments duplicated on Home');
    await p.evaluate(() => window.freyaNeuro.go('life')); await p.waitForTimeout(1800); await audit('life');
    const cm = await p.$$eval('#nx-commit .nx-cm, main .lf-row', a => a.length);
    if (who === 'owner' && cm < 1) probs.push(tag + ': no commitments in Life');
    // add one by typing
    await p.fill('#nx-commit .nx-cmf input', `I'll send the invoice ${who} ${RUN} ${W}x${H} on Thursday`); await p.click('#nx-commit .nx-cmf button'); await p.waitForTimeout(1200);
    const added = await p.$$eval('#nx-commit .nx-cm .t span', a => a.map(x => x.textContent));
    if (!added.some(t => t.includes(`Send the invoice ${who} ${RUN} ${W}x${H}`))) probs.push(tag + ': typed commitment not shown ' + JSON.stringify(added));
    // Why? on a commitment
    await p.click('#nx-commit .nx-whyb'); await p.waitForTimeout(500);
    if (!(await p.$('#nx-sheet:not([hidden]) #nx-whyf'))) probs.push(tag + ': Why sheet did not open'); await audit('why');
    await p.fill('#nx-whyf input', 'Due Friday not Thursday'); await p.click('#nx-whyf button'); await p.waitForTimeout(900);
    // commitment sheet + reply
    await p.evaluate(() => { const s = document.getElementById('nx-sheet'); if (!s.hidden) document.getElementById('nx-sheet-back').click(); }); await p.waitForTimeout(300);
    // the new one may be ranked into Today's priorities (then excluded from Coming up): open it from the full list
    if (await p.$('#nx-commit .more')) await p.click('#nx-commit .more'); else { await p.click('#nx-commit [data-cmall]'); await p.waitForTimeout(600); await p.getByText('All commitments and actions').click().catch(() => {}); await p.waitForTimeout(400); await p.locator('.nx-cm .more').locator('visible=true').first().click(); }
    await p.waitForTimeout(500); await audit('commit-sheet');
    await p.fill('#nx-cmr input', 'Done, sent it'); await p.click('#nx-cmr button'); await p.waitForTimeout(600);
    const replyTxt = await p.textContent('#nx-cmr-out'); if (!/Marked as kept|Noted|Moved/.test(replyTxt || '')) probs.push(tag + ': reply box gave no answer: ' + replyTxt);
    await p.waitForTimeout(1500);
    // Work space with the full list
    await p.evaluate(() => window.freyaNeuro.go('work')); await p.waitForTimeout(1200); await audit('work');
    await p.evaluate(() => document.getElementById('nx-sheet-back').click()); await p.waitForTimeout(300);
    // Vault: Your week with Freya
    await p.evaluate(() => document.querySelector('#n-nav [data-page=vault]').click()); await p.waitForTimeout(1800); await audit('vault');
    await p.click('[data-vc=progress]').catch(() => probs.push(tag + ': no Progress category in Vault')); await p.waitForTimeout(900); await audit('vault-progress');
    const head = await p.textContent('#nx-review .nx-rvhead').catch(() => ''); if (!head) probs.push(tag + ': weekly review missing');
    await p.click('#nx-review .nx-whyb').catch(() => probs.push(tag + ': no Why on the review')); await p.waitForTimeout(500); await audit('review-why');
    // Sleep Focus: Settings button -> privacy notice -> full-screen night mode -> Stop -> tiredness -> summary (fake mic)
    await p.evaluate(() => document.getElementById('nx-sheet-back').click()).catch(() => {}); await p.waitForTimeout(300);
    await p.evaluate(() => window.freyaNeuro.go('settings')); await p.waitForTimeout(1200); await audit('settings-sleep');
    if (!(await p.$('#nx-sl-set'))) probs.push(tag + ': no Sleep Focus button in Settings');
    await p.click('#nx-sl-set'); await p.waitForTimeout(500); await audit('sleep-notice');
    if (!/no audio leaves your phone/i.test(await p.textContent('#nx-sheet-body'))) probs.push(tag + ': privacy notice missing');
    await p.click('#nx-sl-go'); await p.waitForTimeout(6000);
    if (!(await p.$('#nx-sleepfs:not([hidden])'))) probs.push(tag + ': night screen not shown'); await audit('sleep-night');
    await p.evaluate(() => { window.__sleepMinMin = 0; }); await p.click('#nx-sfs-stop'); await p.waitForTimeout(600);
    await p.click('#nx-sheet-body [data-t="5"]').catch(() => probs.push(tag + ': no tiredness question')); await p.waitForTimeout(1500);
    if (!/Your night/i.test(await p.textContent('#nx-sheet-title'))) probs.push(tag + ': no morning summary'); await audit('sleep-summary');
    await p.evaluate(() => document.getElementById('nx-sheet-back').click()).catch(() => {}); await p.waitForTimeout(300);
    await p.evaluate(() => window.freyaNeuro.go('home')); await p.waitForTimeout(1500);
    if (!/Last:/.test(await p.textContent('#nx-slh-t').catch(() => ''))) probs.push(tag + ': Home Sleep Focus card has no last night');
    await ctx.close();
  }
  await b.close();
  console.log(errors.length ? 'ERRORS\n  ' + errors.join('\n  ') : 'no page errors');
  console.log(probs.length ? 'PROBLEMS\n  ' + probs.join('\n  ') : 'no layout problems');
  console.log(`${pass} screens clean`); process.exit(probs.length || errors.length ? 1 : 0);
})();

async function AUDIT(p, name, probs, OUT) {
  const wy = await p.evaluate(() => {
    const out = [], sheetOpen = !document.getElementById('nx-sheet').hidden;
    const scope = sheetOpen ? document.getElementById('nx-sheet-body') : document.querySelector('main');
    scope.querySelectorAll('.nx-whyb').forEach(e => {
      const s = getComputedStyle(e); if (s.display === 'none' || !e.offsetParent) return;
      const b = e.getBoundingClientRect(), row = e.closest('.nx-wrow, .nx-brief li, .nx-cm, .nx-rvs .h, .nx-traj li, .nx-fp-items li');
      const id = (row && row.textContent || '').trim().slice(0, 30);
      if (!row) { out.push('why not in a row: ' + e.parentElement.className); return; }
      const rb = row.getBoundingClientRect(), rs = getComputedStyle(row);
      if (b.height < 32) out.push('why hit area ' + Math.round(b.height) + 'px: ' + id);
      if (parseFloat(s.borderTopWidth) > 0 || (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent')) out.push('why drawn as a pill: ' + id);
      const right = rb.right - parseFloat(rs.paddingRight);
      if (!row.matches('.nx-cm') && Math.abs(b.right - right) > 2) out.push('why not at right edge (' + Math.round(right - b.right) + 'px): ' + id);
      if (b.top > rb.top + 4 && !row.matches('.nx-cm, .nx-traj li')) out.push('why below the title line: ' + id);
      const tx = row.querySelector('.tx') || row; if (!/left|start/.test(getComputedStyle(tx).textAlign)) out.push('row text not left-aligned: ' + id);
    });
    return out;
  });
  wy.forEach(x => probs.push(name + ': ' + x));

  await p.waitForTimeout(500);
  const r = await p.evaluate(() => {
    const out = []; const W = innerWidth, H = innerHeight;
    const vis = e => { if (!e) return false; const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
    const box = e => e.getBoundingClientRect();
    if (document.documentElement.scrollWidth > W + 1) out.push('page horizontal overflow ' + document.documentElement.scrollWidth);
    const sheetOpen = !document.getElementById('nx-sheet').hidden;
    const scope = sheetOpen ? document.getElementById('nx-sheet-body') : document.querySelector('main');
    // 1. elements wider than their scroll container / viewport
    scope.querySelectorAll('*').forEach(e => { if (!vis(e)) return; const b = box(e); if (b.right > W + 1 || b.left < -1) out.push('off-screen x: ' + (e.id || e.className || e.tagName) + ' ' + Math.round(b.left) + '..' + Math.round(b.right)); });
    // 2. text clipped inside buttons/inputs (scrollWidth > clientWidth) or wrapped button labels
    scope.querySelectorAll('button, .nx-status, .nx-tag, label, a').forEach(e => { if (!vis(e)) return; if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible') out.push('clipped text: ' + (e.id || e.className || e.tagName) + ' "' + e.textContent.trim().slice(0, 30) + '"'); });
    scope.querySelectorAll('button').forEach(e => { if (!vis(e) || e.querySelector('small,strong,div')) return; const cs = getComputedStyle(e); if (!/grid/.test(cs.display) && cs.whiteSpace !== 'normal') { const rg = document.createRange(); rg.selectNodeContents(e); const tops = new Set([...rg.getClientRects()].filter(r => r.width > 1).map(r => Math.round(r.top / 4))); if (tops.size > 1) out.push('wrapped button: "' + e.textContent.trim().slice(0, 30) + '"'); } const b = box(e); if (b.height < 32 && !e.closest('.nx-scale')) out.push('small target: "' + e.textContent.trim().slice(0, 20) + '" ' + Math.round(b.height)); });
    scope.querySelectorAll('input:not([type=checkbox]):not([type=range]):not([type=file]), textarea, select').forEach(e => { if (!vis(e)) return; const b = box(e), pb = box(e.parentElement); if (b.width < 120) out.push('narrow input ' + (e.id || e.placeholder) + ' ' + Math.round(b.width)); });
    // 3. fixed chrome overlap
    const bar = document.getElementById('appbar'), nav = document.getElementById('n-nav');
    const fixed = [bar, nav, document.getElementById('textbar'), document.getElementById('nx-listen')].filter(vis);
    const known = ['appbar', 'n-nav', 'textbar', 'nx-listen', 'nx-guestbar', 'toast', 'nx-sheet', 'bg', 'splash', 'lock', 'nx-sleepfs'];
    [...document.body.querySelectorAll('*')].forEach(e => { if (!vis(e)) return; const cs = getComputedStyle(e); if (cs.position !== 'fixed' || known.includes(e.id) || e.closest('#nx-sheet,#appbar,#n-nav,#textbar')) return; const b = box(e); if (b.width * b.height > 100) out.push('stray floating element: #' + (e.id || e.className || e.tagName)); });
    if (!sheetOpen) {
      const bb = box(bar); if (bb.top < 0) out.push('appbar above viewport');
      // children of app bar must not overlap each other
      const kids = [...bar.querySelectorAll('.nx-brand, .nx-actions > *')].filter(vis);
      for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) { const a = box(kids[i]), c = box(kids[j]); if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1 && !kids[i].contains(kids[j]) && !kids[j].contains(kids[i])) out.push('appbar overlap: ' + (kids[i].id || kids[i].className) + ' × ' + (kids[j].id || kids[j].className)); }
      [...bar.querySelectorAll('*')].filter(vis).forEach(e => { const b = box(e); if (b.bottom > bb.bottom + 1 || b.top < bb.top - 1) out.push('appbar child spills: ' + (e.id || e.className || e.tagName)); });
      // last content must be reachable above the nav: scroll to bottom, check
      const m = document.querySelector('main'); m.scrollTop = m.scrollHeight;
      const nb = vis(nav) ? box(nav).top : H; const tb = vis(document.getElementById('textbar')) ? box(document.getElementById('textbar')).top : nb;
      const lastEls = [...m.querySelectorAll('.nx-card, #nx-root > *, .nx-command, .nx-quick, #nx-prompts > *')].filter(vis);
      lastEls.forEach(e => { const b = box(e); if (b.bottom > Math.min(nb, tb) + 1 && b.top < H) out.push('content hidden behind nav/composer: ' + (e.id || e.className) + ' bottom=' + Math.round(b.bottom) + ' navTop=' + Math.round(Math.min(nb, tb))); });
      m.scrollTop = 0;
      // content under app bar at scroll 0
      const firstEls = [...m.children].filter(e => e !== bar && vis(e));
      firstEls.forEach(e => { const b = box(e); if (b.top < bb.bottom - 1 && b.bottom > bb.top && getComputedStyle(e).position !== 'fixed') out.push('under appbar: ' + (e.id || e.className || e.tagName)); });
    } else {
      const sh = document.querySelector('.nx-sheet-in'), hb = box(document.querySelector('.nx-sheet-head'));
      if (hb.top < 0) out.push('sheet head off top');
      const body = document.getElementById('nx-sheet-body'); if (body.scrollWidth > body.clientWidth + 1) out.push('sheet horizontal overflow');
    }
    return out;
  });
  const uniq = [...new Set(r)];
  uniq.forEach(x => probs.push(name + ': ' + x));
  await p.screenshot({ path: `${OUT}/${name}.png` });
  console.log((uniq.length ? '✘ ' : '✔ ') + name + (uniq.length ? '\n   ' + uniq.slice(0, 12).join('\n   ') : ''));
}
