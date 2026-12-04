// Freya's open question on Home: compact, non-blocking, never over the bottom nav; reply by text, talk, dismiss.
// Run: W=360 H=760 NODE_PATH=... node tests/popup.layout.mjs (uses the futures.portrait mock stack via BASE static server :8099)
import fs from 'fs';
const src = fs.readFileSync(new URL('./futures.portrait.mjs', import.meta.url), 'utf8');
const head = src.slice(0, src.indexOf('// ---- Portrait presentation'));
const tail = `
const out = [];
await go('home'); await p.waitForTimeout(400);
await p.evaluate(() => { localStorage.setItem('freyaOpenQ', JSON.stringify({ text: 'You said you would call Jay about the contract today. Did that happen, and how did it go? Anything I should remember for next time?', at: Date.now(), sid: 's1' })); window.freyaReplies.check(); });
await p.waitForTimeout(800);
const r = await p.evaluate(() => { const f = document.getElementById('fq'), n = document.getElementById('n-nav'); if (!f || f.hidden) return { shown: false };
  const fb = f.getBoundingClientRect(), nb = n.getBoundingClientRect(), W = document.documentElement.clientWidth;
  const navFree = [...n.querySelectorAll('button')].every(b => { const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e && b.contains(e); });
  return { shown: true, h: Math.round(fb.height), aboveNav: fb.bottom <= nb.top + 0.5, inside: fb.left >= 0 && fb.right <= W, navFree, docOk: document.documentElement.scrollWidth <= W, oldSheet: !document.getElementById('card').hidden };
});
console.log(JSON.stringify(r));
if (!r.shown) out.push('prompt not shown'); else { if (!r.aboveNav) out.push('prompt covers the nav'); if (!r.navFree) out.push('nav not tappable'); if (!r.inside || !r.docOk) out.push('horizontal overflow'); if (r.oldSheet) out.push('old sheet shown'); if (r.h > 170) out.push('prompt too tall ' + r.h); }
await p.screenshot({ path: OUT + '/' + tag + '-home-question.png' });
await p.click('#rq-open'); await p.waitForTimeout(200); await p.fill('#rq-a', 'Yes, all agreed.'); await p.screenshot({ path: OUT + '/' + tag + '-home-question-reply.png' });
await p.click('#rq-send'); await p.waitForTimeout(500);
const sent = posts.some(x => x.action === 'answer' && x.answer === 'Yes, all agreed.'); if (!sent) out.push('answer not sent');
await p.evaluate(() => { localStorage.setItem('freyaOpenQ', JSON.stringify({ text: 'Quick one?', at: Date.now() })); window.freyaReplies.check(); }); await p.waitForTimeout(300);
await p.click('#rq-skip'); const gone = await p.evaluate(() => document.getElementById('fq').hidden && !localStorage.getItem('freyaOpenQ')); if (!gone) out.push('dismiss failed');
if (errors.length) out.push(...errors);
console.log(out.length ? 'POPUP PROBLEMS: ' + out.join('; ') : 'POPUP CLEAN'); await b.close(); process.exit(out.length ? 1 : 0);
`;
fs.writeFileSync('/tmp/popup.run.mjs', head.replace(/new URL\('\.\/fixtures/g, "new URL('/workspace/neuro-jerome/tests/fixtures").replace("createRequire(import.meta.url)('../api/_command.js')", "createRequire('/workspace/neuro-jerome/tests/x.js')('../api/_command.js')") + tail);
await import('/tmp/popup.run.mjs');
