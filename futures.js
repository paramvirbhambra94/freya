// FUTURES: the standalone section, led by Freya. She gathers what she needs, asks only what is missing, scans the
// possible routes, narrows to the strongest and presents them as a narrated deck: evidence per claim (fact / assumption /
// opinion / general, with sources), what-if levers that re-run the same Monte Carlo live, a verdict, and tracking.
(() => {
  const $ = id => document.getElementById(id);
  const body = document.body;
  if (body.classList.contains('mini') || new URLSearchParams(location.search).has('mini')) return;
  const FM = window.FuturesModel;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = m => { try { window.toast ? window.toast(m) : console.log(m); } catch (e) {} };
  const fmtN = n => Math.round(+n || 0).toLocaleString('en-GB');
  const ukDate = t => new Date(t).toLocaleDateString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short' });
  const fmtV = (v, u) => FM ? FM.fmt(v, u) : String(Math.round(v));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  async function get(q) {
    const r = await fetch('/api/futures' + q, { cache: 'no-store' }); const j = await r.json().catch(() => ({}));
    if (r.status === 401) throw Object.assign(new Error('Unlock NEURO to see your futures.'), { locked: true });
    if (!r.ok) throw new Error(j.error || 'Futures are unavailable right now.'); return j;
  }
  async function post(action, b = {}) {
    const r = await fetch('/api/futures', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...b }) }); const j = await r.json().catch(() => ({}));
    if (r.status === 401) throw Object.assign(new Error('Unlock NEURO first.'), { locked: true });
    if (!r.ok || j.ok === false) throw Object.assign(new Error(j.error || j.say || 'That did not work.'), { data: j }); return j;
  }

  // ---------------- state ----------------
  const S = { stage: 'home', q: '', clar: null, answers: [], asked: [], fails: 0, res: null, levers: null, sim: null, prevSim: null, slide: 0, slides: [], voice: false, list: null, counted: 0, root: null, entered: false, busy: false };
  // Gathering memory for the current decision: what was asked and answered, so nothing is asked twice and it stops at 3.
  const MAXQ = 3;
  const qnorm = q => String(q || '').toLowerCase().replace(/[^a-z0-9£ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const sameQ = (a, b) => { a = qnorm(a); b = qnorm(b); if (!a || !b) return false; if (a === b || a.includes(b) || b.includes(a)) return true;
    const A = new Set(a.split(' ').filter(w => w.length > 3)), B = b.split(' ').filter(w => w.length > 3); if (!A.size || !B.length) return false;
    return B.filter(w => A.has(w)).length / Math.max(A.size, B.length) >= 0.6; };
  const wasAsked = q => S.asked.some(x => sameQ(x, q)) || S.answers.some(x => sameQ(x.q, q));
  function newDecision(q) { if (qnorm(q) !== qnorm(S.q) && !['clarify', 'building'].includes(S.stage) && !sameQ(q, S.q)) { S.asked = []; S.answers = []; S.fails = 0; } S.q = q; }
  function mergeAnswers(list) {
    for (const a of (Array.isArray(list) ? list : [])) { if (!a || !String(a.a || '').trim()) continue; const q = String(a.q || '').slice(0, 200), i = S.answers.findIndex(x => sameQ(x.q, q));
      if (i >= 0) S.answers[i] = { q, a: String(a.a).slice(0, 400) }; else S.answers.push({ q, a: String(a.a).slice(0, 400) }); if (!wasAsked(q)) S.asked.push(q); }
    S.answers = S.answers.slice(-6);
  }
  const freshQs = qs => { const out = []; for (const x of (qs || [])) { const q = typeof x === 'string' ? x : x && x.q; if (q && !wasAsked(q) && !out.some(o => sameQ(o.q, q))) out.push(typeof x === 'string' ? { q } : x); }
    return out.slice(0, Math.max(0, MAXQ - S.asked.length)); };
  const voiceLive = () => !!(window.freyaSpecial && window.freyaSpecial.mode === 'futures' && window.freyaIsActive && freyaIsActive());
  const ctx = t => { if (voiceLive() && window.freyaContext) freyaContext(t); };

  // ---------------- Cerebro: a mind in a domed chamber, looking out into many futures ----------------
  // Perspective rings (the chamber floor), a dome of meridians, a glowing central mind, and points of light (futures)
  // that it reaches out to with threads. Reacts to Freya's real state (orb data-state, busy, mic and output levels).
  // ~30 fps, pauses when hidden/off-screen; one still frame under prefers-reduced-motion.
  let raf = 0, cereMode = '';
  function fracture(cv, mode) {
    cancelAnimationFrame(raf); cereMode = mode || '';
    const c = cv.getContext('2d'); if (!c) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    cv.width = W * dpr; cv.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ox = W / 2, oy = H * 0.46, R = Math.min(W * 0.46, H * 0.62);
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pts = Array.from({ length: 56 }, (_, i) => ({ ring: 1 + (i % 5), a: rnd() * Math.PI * 2, sp: (rnd() - .5) * .00012, ph: rnd() * 6.3, v: i % 3 === 0 }));
    const css = getComputedStyle(document.documentElement), orbEl = document.getElementById('orb');
    let last = 0; const start = performance.now();
    const draw = now => {
      if (!document.body.contains(cv)) return;
      if (!reduce && now - last < 33) { raf = requestAnimationFrame(draw); return; } last = now;
      const t = now - start;
      const st = cereMode === 'scan' ? 'thinking' : (orbEl && orbEl.dataset.state) || 'idle';
      const busy = document.body.classList.contains('busy') && st !== 'speaking';
      const mode = st === 'speaking' ? 'speaking' : busy || st === 'thinking' || st === 'connecting' ? 'thinking' : st === 'listening' ? 'listening' : 'idle';
      const lvl = Math.min(1, (mode === 'speaking' ? +css.getPropertyValue('--out') : mode === 'listening' ? +css.getPropertyValue('--mic') : 0) * 2.2 || 0);
      const speed = { idle: .5, listening: .9, thinking: 2.4, speaking: 1.3 }[mode], glow = { idle: .55, listening: .75, thinking: .9, speaking: .85 }[mode] + lvl * .3;
      c.clearRect(0, 0, W, H);
      // chamber floor: perspective ellipses + spokes
      c.lineWidth = 1;
      for (let k = 1; k <= 5; k++) {
        const rx = R * k / 5, ry = rx * .32, pulse = mode === 'listening' ? 1 + lvl * .06 * Math.sin(t / 120 + k) : 1;
        c.strokeStyle = `rgba(${k % 2 ? '55,214,207' : '148,117,245'},${(.10 + .05 * (5 - k)) * glow})`;
        c.beginPath(); c.ellipse(ox, oy + 26, rx * pulse, ry * pulse, 0, 0, Math.PI * 2); c.stroke();
      }
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; c.strokeStyle = `rgba(55,214,207,${.06 * glow})`; c.beginPath(); c.moveTo(ox, oy + 26); c.lineTo(ox + Math.cos(a) * R, oy + 26 + Math.sin(a) * R * .32); c.stroke(); }
      // dome meridians
      for (let i = 0; i < 7; i++) { const rx = R * (.15 + .85 * Math.abs(Math.cos(i / 7 * Math.PI + t * .00004 * speed))); c.strokeStyle = `rgba(148,117,245,${.09 * glow})`; c.beginPath(); c.ellipse(ox, oy + 26, rx, R * .78, 0, Math.PI, Math.PI * 2); c.stroke(); }
      // scanning sweep
      const sw = (t * .0006 * speed) % (Math.PI * 2);
      const grd = c.createRadialGradient(ox, oy + 26, 0, ox, oy + 26, R);
      grd.addColorStop(0, `rgba(55,214,207,${.16 * glow})`); grd.addColorStop(1, 'rgba(55,214,207,0)');
      c.fillStyle = grd; c.beginPath(); c.moveTo(ox, oy + 26); c.ellipse(ox, oy + 26, R, R * .32, 0, sw, sw + .5); c.closePath(); c.fill();
      // futures: points of light on the rings; threads from the mind
      for (const p of pts) {
        const a = p.a + t * p.sp * speed * 6, rx = R * p.ring / 5, x = ox + Math.cos(a) * rx, y = oy + 26 + Math.sin(a) * rx * .32;
        const near = Math.abs(((a - sw) % 6.283 + 6.283) % 6.283) < .5;
        const tw = .45 + .55 * Math.sin(t / 500 + p.ph);
        if (p.v && (near || mode === 'thinking' || (mode === 'speaking' && tw > .7))) { c.strokeStyle = `rgba(${p.ring % 2 ? '55,214,207' : '148,117,245'},${(.12 + (near ? .25 : 0)) * glow})`; c.beginPath(); c.moveTo(ox, oy); c.quadraticCurveTo(ox + (x - ox) * .3, oy - 30, x, y); c.stroke(); }
        c.fillStyle = `rgba(216,231,243,${(.25 + .5 * tw + (near ? .3 : 0)) * glow})`; c.beginPath(); c.arc(x, y, near ? 2.1 : 1.3, 0, 7); c.fill();
      }
      // the mind
      const pr = 1 + Math.sin(t / (mode === 'thinking' ? 180 : 520)) * .05 + lvl * .18;
      const g = c.createRadialGradient(ox, oy, 0, ox, oy, 44 * pr); g.addColorStop(0, '#e9fffd'); g.addColorStop(.25, `rgba(55,214,207,${.9 * glow})`); g.addColorStop(.7, 'rgba(71,49,142,.45)'); g.addColorStop(1, 'rgba(8,16,29,0)');
      c.fillStyle = g; c.beginPath(); c.arc(ox, oy, 44 * pr, 0, 7); c.fill();
      if (!reduce && !document.hidden) raf = requestAnimationFrame(draw);
      else if (!reduce) document.addEventListener('visibilitychange', () => { if (!document.hidden) raf = requestAnimationFrame(draw); }, { once: true });
    };
    raf = requestAnimationFrame(draw);
  }
  // Counter: counts up to a real number of simulated futures (never invented).
  function countTo(el, n) {
    if (!el) return; const from = S.counted, to = Math.max(0, Math.round(n)); S.counted = to;
    if (reduce || from === to) { el.textContent = fmtN(to); return; }
    const t0 = performance.now(), dur = 1100;
    const step = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = fmtN(from + (to - from) * e); if (k < 1 && document.body.contains(el)) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  const addRuns = n => { S.lifetime = (S.lifetime || 0) + n; countTo($('fx-count'), S.lifetime); };

  // ---------------- page ----------------
  function render(root) {
    S.root = root; if (root !== S.lastRoot || !document.body.contains(S.lastFx)) S.autoDone = false; S.lastRoot = root;
    const first = !S.entered; S.entered = true;
    root.innerHTML = `<section class="fx ${first ? 'enter' : ''}" id="fx" aria-label="Futures">
      <div class="fx-hero"><canvas id="fx-canvas" aria-hidden="true"></canvas></div>
      <header class="fx-title"><h1>Futures</h1>
        <p class="fx-count"><b id="fx-count">${fmtN(S.counted)}</b><span id="fx-count-l">futures simulated from your data so far</span></p></header>
      <div id="fx-voice" class="fx-voice" hidden></div>
      <div id="fx-body"></div></section>`;
    S.lastFx = $('fx'); fracture($('fx-canvas'));
    voiceBar();
    show();
    if (S.list == null || S.stage === 'home') loadList();
    // Freya leads: opening Futures wakes her up to greet and suggest (once per visit; never during salah or if
    // she was just stopped here). A tap on the nav is the user gesture that allows audio.
    if (S.stage === 'home' && !voiceLive() && !S.autoDone && !sessionStorage.getItem('fx-noauto') && !(window.freyaSalah && freyaSalah.on && freyaSalah.on()) && !document.body.classList.contains('private')) {
      S.autoDone = true; setTimeout(() => { if (S.stage === 'home' && !voiceLive() && window.freyaNeuro && freyaNeuro.page && freyaNeuro.page() === 'futures') startVoice(''); }, 900);
    }
  }
  function show() {
    const el = $('fx-body'); if (!el) return;
    body.dataset.fx = S.stage;
    requestAnimationFrame(() => { const cv = $('fx-canvas'); if (cv && cv.clientHeight && Math.abs(cv.height / Math.min(2, devicePixelRatio || 1) - cv.clientHeight) > 2) fracture(cv); });
    ({ home: homeView, clarify: clarifyView, building: buildingView, deck: deckView, history: historyView, legacy: legacyView })[S.stage](el);
    if (window.freyaNeuro && freyaNeuro.screenChanged) freyaNeuro.screenChanged();
  }
  async function loadList() {
    try { S.list = await get(''); S.lifetime = S.list.lifetime_simulated || 0; countTo($('fx-count'), S.lifetime); if (S.stage === 'home') show(); if (window.freyaNeuro && freyaNeuro.futuresDue) freyaNeuro.futuresDue(S.list.due); }
    catch (e) { if (S.stage === 'home') { const r = $('fx-recent'); if (r) r.innerHTML = `<p class="nx-empty">${esc(e.message)}</p>`; } }
  }

  // ---------------- home ----------------
  function homeView(el) {
    const L = S.list, items = (L && L.items) || [], due = items.filter(i => i.due), live = voiceLive();
    const op = S.opener || {};
    el.innerHTML = `<section class="fx-ask fx-lead-by">
        <p class="fx-freya" id="fx-line" aria-live="polite"><b>Freya</b><span>${esc(op.line || 'Getting your futures ready…')}</span></p>
        ${(op.suggestions || []).length ? `<div class="fx-sugg" role="group" aria-label="Freya suggests">${op.suggestions.slice(0, 3).map(x => `<button data-sg="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}
        ${op.thin ? '<p class="fx-small">Early days: Freya will ask a few quick questions as you talk, and gets sharper as she learns about you.</p>' : ''}
        <button id="fx-talk" class="fx-primary" ${live ? 'hidden' : ''}><i aria-hidden="true"></i>Talk to Freya</button>
        ${kbd()}
      </section>
      ${due.length ? `<button class="fx-due" id="fx-due"><b>${due.length}</b><span>${due.length === 1 ? 'future is' : 'futures are'} due a check-in<small>${esc(due[0].question)}</small></span><i aria-hidden="true">›</i></button>` : ''}
      ${resumeCard()}
      <section class="fx-bank" aria-label="Your Futures Bank"><div class="fx-h"><h3>Your Futures</h3><span class="fx-slots">${S.bank ? `${S.bank.active.length} of ${S.bank.max} active` : ''}</span></div><div id="fx-bankl">${S.bank ? bankList(S.bank) : '<p class="nx-load">Loading…</p>'}</div></section>
      <section class="fx-recent"><div class="fx-h"><h3>Explored</h3>${items.length > 3 ? '<button class="link" id="fx-all">See all</button>' : ''}</div><div id="fx-recent">${L ? recentList(items.slice(0, 3)) : '<p class="nx-load">Loading…</p>'}</div></section>`;
    $('fx-talk').onclick = () => startVoice('');
    el.querySelectorAll('[data-sg]').forEach(b => b.onclick = () => { const t = "Let's look at " + b.dataset.sg + '.'; if (voiceLive() && window.freyaSendText) freyaSendText(t); else startVoice("I'd like to explore " + b.dataset.sg); });
    bindKbd(el);
    if ($('fx-all')) $('fx-all').onclick = () => { S.stage = 'history'; show(); };
    if ($('fx-due')) $('fx-due').onclick = () => startVoice('', { checkin: true });
    bindRecent(el); bindBank(el);
    if (!S.opener) loadOpener();
    if (!S.bank && !S.bankLoading) loadBank();
    if (S.sess === undefined) { S.sess = null; get('?view=session').then(x => { S.sess = x.session; if (S.stage === 'home' && resumable()) show(); }).catch(() => {}); }
  }
  // Futures Bank: up to 3 active futures (a slot each), with real progress; exploring never takes a slot.
  async function loadBank() { S.bankLoading = true; try { S.bank = await get('?view=bank'); } catch (e) { S.bank = null; } S.bankLoading = false; if (S.stage === 'home') show(); }
  const resumable = () => { const x = S.sess; return x && x.question && ['presenting', 'building', 'ready', 'stalled', 'gathering'].includes(x.stage) && (x.stage !== 'gathering' || (x.answers || []).length) && !(S.res && S.res.id === x.future_id); };
  function resumeCard() {
    if (!resumable()) return ''; const x = S.sess;
    const where = x.stage === 'presenting' ? `slide ${x.slide + 1} of ${Math.max(1, x.slides)}` : x.stage === 'building' ? 'analysis in progress' : `${(x.answers || []).length} answer${(x.answers || []).length === 1 ? '' : 's'} kept`;
    return `<button class="fx-resume" id="fx-resume"><span><small>Pick up where you left off</small><b>${esc(x.question)}</b><em>${esc(where)}</em></span><i aria-hidden="true">›</i></button>`;
  }
  async function resume() {
    const x = S.sess; if (!x) return;
    if (x.stage === 'presenting' && x.future_id) { await openFuture(x.future_id); goSlide(x.slide || 0, false); if (voiceLive() && window.freyaCue) freyaCue(`He resumed the Futures presentation at slide ${x.slide}. Carry on from that slide; do not restart.`); return; }
    S.q = x.question; mergeAnswers(x.answers || []); (x.asked || []).forEach(q => { if (!wasAsked(q)) S.asked.push(q); });
    if (x.stage === 'building' && x.task_id) { const t = await get('?view=task&id=' + encodeURIComponent(x.task_id)).catch(() => null); if (t && !t.error && t.status !== 'cancelled') return build(x.question, [], { task: t }); }
    build(x.question, []);
  }
  const pct = f => f.progress && f.progress.total ? Math.round(100 * f.progress.done / f.progress.total) : 0;
  function bankList(B) {
    const slots = B.active.map(f => `<li class="fx-slot on"><button data-bk="${esc(f.id)}" aria-expanded="false"><span class="fx-ring" style="--p:${pct(f)}" aria-label="${pct(f)}% of steps done"><i>${pct(f)}%</i></span><span class="fx-bt"><strong>${esc(f.objective)}</strong><small>${esc(f.pathway || '')}${f.next_checkin ? ' · review ' + ukDate(f.next_checkin) : ''}</small>${f.attention ? `<em class="warn">${esc(f.attention)}</em>` : ''}${(f.conflicts || []).length ? `<em class="clash">Possible clash with “${esc(f.conflicts[0].with)}”</em>` : ''}</span></button>
      <div class="fx-bdet" hidden>${f.reasoning ? `<p>${esc(f.reasoning)}</p>` : ''}
        ${(f.commitments || []).length ? `<p class="fx-k2">Steps</p><ul class="fx-steps">${f.commitments.map(c => `<li class="${esc(c.status)}">${esc(c.what)}<small>${c.status === 'done' ? 'Done' : c.status === 'missed' ? 'Missed' : c.status === 'dropped' ? 'Dropped' : c.due_at ? 'Due ' + ukDate(c.due_at) : 'Open'}</small></li>`).join('')}</ul>` : ''}
        ${(f.assumptions || []).length ? `<p class="fx-k2">Assumptions</p><ul>${f.assumptions.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${(f.risks || []).length ? `<p class="fx-k2">Risks</p><ul>${f.risks.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${(f.conflicts || []).map(c => `<p class="fx-clash"><b>Clash with “${esc(c.with)}”:</b> ${esc(c.issue)}${c.suggestion ? ' <span>' + esc(c.suggestion) + '</span>' : ''}</p>`).join('')}
        ${(f.changes || []).length ? `<p class="fx-k2">History</p><ul class="fx-log">${f.changes.slice(-4).reverse().map(c => `<li><small>${ukDate(c.at)}</small> ${esc(c.what)}</li>`).join('')}</ul>` : ''}
        <div class="fx-brow"><button class="ghost sm" data-bko="${esc(f.id)}">Open analysis</button><button class="ghost sm" data-bka="${esc(f.id)}" data-out="achieved">Completed</button><button class="ghost sm" data-bka="${esc(f.id)}" data-out="archived">Move to Vault</button></div></div></li>`);
    for (let i = B.active.length; i < B.max; i++) slots.push(`<li class="fx-slot"><span class="fx-ring empty" aria-hidden="true"></span><span class="fx-bt"><strong>Free slot</strong><small>Explore a decision with Freya, then add the route you choose.</small></span></li>`);
    return `<ul class="fx-bankl">${slots.join('')}</ul>${B.vault.length ? `<p class="fx-small">${B.vault.length} earlier ${B.vault.length === 1 ? 'future is' : 'futures are'} kept in your Vault.</p>` : ''}`;
  }
  function bindBank(el) {
    if ($('fx-resume')) $('fx-resume').onclick = resume;
    el.querySelectorAll('[data-bk]').forEach(b => b.onclick = () => { const d = b.nextElementSibling; d.hidden = !d.hidden; b.setAttribute('aria-expanded', String(!d.hidden)); });
    el.querySelectorAll('[data-bko]').forEach(b => b.onclick = () => openFuture(b.dataset.bko));
    el.querySelectorAll('[data-bka]').forEach(b => b.onclick = async () => {
      const out = b.dataset.out; if (!confirm(out === 'achieved' ? 'Mark this future as completed and move it to your Vault?' : 'Move this future to your Vault? It is kept there and frees a slot.')) return;
      b.disabled = true; try { await post('archive', { id: b.dataset.bka, outcome: out }); say(out === 'achieved' ? 'Completed · kept in your Vault' : 'Moved to your Vault'); S.bank = null; loadBank(); } catch (e) { say(e.message); b.disabled = false; }
    });
  }
  async function loadOpener() {
    try { S.opener = await get('?view=opener'); } catch (e) { S.opener = { line: 'What decision is on your mind? Tell me and I will look across the futures with you.' }; }
    const l = $('fx-line'); if (l && S.stage === 'home') show();
  }
  // Optional, unobtrusive text alternative (accessibility): a small keyboard toggle, not a form to fill in.
  const kbd = () => `<div class="fx-kbd"><button class="link sm" id="fx-kbdb" aria-expanded="false" aria-controls="fx-kbdf">⌨ Type instead</button><form id="fx-kbdf" hidden><input id="fx-kbdi" maxlength="400" aria-label="Type to Freya" placeholder="Type to Freya"></form></div>`;
  function bindKbd(el) {
    const b = el.querySelector('#fx-kbdb'), f = el.querySelector('#fx-kbdf'); if (!b || !f) return;
    b.onclick = () => { f.hidden = !f.hidden; b.setAttribute('aria-expanded', String(!f.hidden)); if (!f.hidden) f.querySelector('input').focus(); };
    f.onsubmit = e => { e.preventDefault(); const i = f.querySelector('input'), t = i.value.trim(); if (!t) return; i.value = '';
      if (voiceLive()) { window.freyaSendText && freyaSendText(t); } else startVoice(t); };
  }
  const statusChip = i => i.status === 'tracking' ? `<i class="fx-st track">Tracking</i>` : i.status === 'achieved' ? `<i class="fx-st good">Achieved</i>` : i.status === 'abandoned' ? `<i class="fx-st">Abandoned</i>` : '';
  const recentList = items => items.length ? `<ul class="fx-list">${items.map(i => `<li><button data-fid="${esc(i.id)}"><strong>${esc(i.question)}</strong><small>${ukDate(i.created_at)}${i.verdict ? ' · ' + esc(i.verdict) : ''}${i.simulated ? ' · ' + fmtN(i.simulated) + ' futures' : ''}</small>${statusChip(i)}${i.due ? '<i class="fx-st due">Check-in due</i>' : ''}</button></li>`).join('')}</ul>` : '<p class="nx-empty">No futures yet. Your first decision starts here.</p>';
  const bindRecent = el => el.querySelectorAll('[data-fid]').forEach(b => b.onclick = () => openFuture(b.dataset.fid));

  // ---------------- text path: questions, then the futures ----------------
  async function ask(q) { // (kept for "run it again" on old futures): Freya takes it from here by voice
    q = String(q || '').trim(); if (q.length < 6) return; startVoice(q);
  }
  // While Freya gathers: what she already knows and what she is asking, read-only (she asks out loud).
  function clarifyView(el) {
    const c = S.clar || { questions: [] };
    const canShow = !!(S.q && S.q.length >= 6);
    el.innerHTML = `<section class="fx-panel fx-gather"><button class="link fx-gback" id="fx-back" aria-label="Back to Futures">‹ Futures</button><p class="fx-k">Freya is gathering</p><h2>${esc(c.framing || S.q)}</h2>
      ${(c.known || []).length ? `<div class="fx-known"><p class="fx-k2">Already known from your data</p><ul>${c.known.map(k => `<li>${esc(String(k).replace(/\s*\((?:F\d+[,\s]*)+\)/g, ''))}</li>`).join('')}</ul></div>` : ''}
      ${(c.questions || []).length ? `<div class="fx-known asking"><p class="fx-k2">What Freya still needs</p><ul>${c.questions.map(x => `<li>${esc(x.q)}</li>`).join('')}</ul><p class="fx-small">Just answer her out loud.</p></div>` : '<p class="fx-small">Your data covers what she needs.</p>'}
      ${(c.missing || []).length ? `<p class="fx-miss">Not available: ${c.missing.map(esc).join('; ')}</p>` : ''}
      ${c.stalled ? '<p class="fx-small fx-stall">The engine is taking longer than usual. Your answers are kept.</p>' : ''}
      ${canShow ? `<button id="fx-ready" class="fx-primary fx-ready"><i aria-hidden="true"></i>${c.stalled ? 'Try again' : "I've got enough, show me"}</button>` : ''}
      ${voiceLive() ? '' : `<button id="fx-cvoice" class="${canShow ? 'ghost' : 'fx-primary'}"><i aria-hidden="true"></i>Talk to Freya</button>`}${kbd()}</section>`;
    if ($('fx-ready')) $('fx-ready').onclick = readyNow;
    if ($('fx-cvoice')) $('fx-cvoice').onclick = () => startVoice(S.q);
    $('fx-back').onclick = () => { S.stage = 'home'; show(); };
    bindKbd(el);
  }
  function buildingView(el) {
    el.innerHTML = `<section class="fx-panel fx-building" role="status"><div class="fx-scan" aria-hidden="true"><i></i><i></i><i></i></div><p class="fx-k">Looking across the futures</p><h2>${esc(S.q)}</h2><p id="fx-bmsg">${esc(S.buildMsg || 'Starting the analysis…')}</p><div class="fx-pbar" aria-hidden="true"><i id="fx-bar" style="width:${S.pct || 0}%"></i></div><p class="fx-small">Real progress from the engine. You can keep talking to Freya meanwhile.</p></section>`;
    const cv = $('fx-canvas'); if (cv) fracture(cv, 'scan');
  }
  // Server session (persistent): what was asked/answered, the build task and the slide. Best effort, never blocks.
  const sess = (op, b = {}) => post('session', { op, question: S.q, ...b }).then(x => { S.sess = x.session; return x; }).catch(() => null);
  let slideT = 0; const saveSlide = i => { clearTimeout(slideT); slideT = setTimeout(() => sess('slide', { index: i }), 700); };
  // Live Engagement: the analysis runs as a background task on the server. Progress shown is the task's own (real)
  // progress; Freya gets it as silent context, so she can keep him company without inventing anything.
  async function build(q, answers, opts = {}) {
    if (S.busy) return null; S.busy = true;
    newDecision(q); mergeAnswers(answers); S.stage = 'building';
    S.buildMsg = 'Starting the analysis…'; S.pct = 0; show();
    try {
      sess('answer', { answers: S.answers });
      let t = opts.task || null;
      for (let i = 0; i < 2 && !t; i++) { try { t = await post('analyse_start', { question: q, answers: S.answers }); } catch (e) { if (e.locked) throw e; } }
      if (!t || !t.id) throw new Error('start');
      S.task = t.id; sess('building', { task_id: t.id });
      if (t.status !== 'done') post('task_run', { id: t.id }).catch(() => {}); // runs server-side; we only watch
      let last = '', r = null, runs = 1; const t0 = Date.now();
      while (Date.now() - t0 < 150000) {
        const v = t.status === 'done' || t.status === 'failed' || t.status === 'cancelled' ? t : await get('?view=task&id=' + encodeURIComponent(t.id)).catch(() => null);
        if (v) { t = v; const pg = v.progress || {};
          if (pg.step && pg.step !== last && pg.step !== 'queued') { last = pg.step; S.buildMsg = pg.step; S.pct = +pg.pct || 0; const m = $('fx-bmsg'); if (m) m.textContent = pg.step; const b = $('fx-bar'); if (b) b.style.width = S.pct + '%'; ctx(`Futures analysis progress (real): ${pg.step}${pg.pct ? ' (' + pg.pct + '%)' : ''}. Do not read this out unless he asks how it is going.`); }
          if (v.status === 'done') { r = v.result; break; }
          if (v.status === 'failed' || v.status === 'cancelled') break;
          // the server handed over to the next phase (e.g. full model -> brief model): run it, bounded by the attempt limit
          if (v.status === 'queued' && v.error && runs < 3) { runs++; post('task_run', { id: t.id }).catch(() => {}); }
          // the run call died (app backgrounded, network): pick it back up, bounded by the server's attempt limit
          if (v.status === 'running' && Date.now() - Date.parse(v.updated_at) > 80000) post('task_run', { id: t.id }).catch(() => {});
        }
        await new Promise(res => setTimeout(res, Date.now() - t0 < 4000 ? 700 : 2000));
      }
      if (!r || !r.routes) { const f = await sess('failed'); S.fails++; S.stage = 'clarify'; S.clar = S.clar || { framing: q, questions: [], known: [] }; S.clar.questions = []; S.clar.stalled = true; show();
        return { ok: false, unreachable: true, retry: f ? f.retry : S.fails < 2 }; }
      S.fails = 0; load(r); addRuns(r.simulated_futures || 0); S.list = null; loadList();
      return r;
    } catch (e) { S.stage = S.clar ? 'clarify' : 'home'; show(); return { ok: false, unreachable: true, locked: !!e.locked }; }
    finally { S.busy = false; S.task = null; const cv = $('fx-canvas'); if (cv) fracture(cv); }
  }
  // "I've got enough, show me": the visible way through. In a call Freya presents (with everything he told her);
  // otherwise build straight away from what is known.
  function readyNow() {
    if (S.busy) return;
    if (voiceLive() && window.freyaCue) { freyaCue("He tapped \"I've got enough, show me\". Say \"I've got enough, let me show you\" and call futures_build now with every answer he has given. Ask nothing more."); const b = $('fx-ready'); if (b) { b.disabled = true; b.textContent = 'Freya is building it…'; } return; }
    build(S.q, []);
  }
  // ---------------- the deck ----------------
  function load(r) {
    S.res = r; S.levers = FM.normLevers(r.levers || (r.sim && r.sim.levers), r.defaults);
    S.sim = FM.simulate(r.routes, S.levers, { runs: (r.sim && r.sim.runs_per_route) || 2000, defaults: r.defaults, seed: FM.hash(r.question) });
    S.prevSim = null; S.slide = 0; S.slides = slidesFor(r); S.stage = 'deck'; show();
    if (r.id && !r.saved) sess('presenting', { future_id: r.id, slides: S.slides.length });
  }
  function slidesFor(r) {
    const n = r.narration || {}, out = [];
    out.push({ k: 'scan', title: 'Scanning the possibilities', say: n.scan });
    out.push({ k: 'narrow', title: `The ${r.routes.length} strongest routes`, say: n.narrowing });
    // Portrait deck: each route is two slides (the outcome, then what it takes and why) so nothing is crammed.
    r.routes.forEach((x, i) => { out.push({ k: 'route', i, title: `Route ${i + 1}: ${x.name}`, say: x.say }); out.push({ k: 'routewhy', i, title: `Route ${i + 1}: what it takes` }); });
    out.push({ k: 'compare', title: 'Side by side', say: n.comparison });
    out.push({ k: 'evidence', title: 'The evidence', say: n.evidence });
    out.push({ k: 'evidence2', title: 'Assumptions and opinion' });
    if (!r.qualitative) out.push({ k: 'levers', title: 'What if…', say: n.levers });
    out.push({ k: 'verdict', title: 'The strongest route on the evidence', say: (r.verdict || {}).why && n.verdict });
    return out;
  }
  const Q = () => !!(S.res && S.res.qualitative);
  const lvl = v => v < 34 ? 'Low' : v < 67 ? 'Medium' : 'High';
  const simOf = name => S.sim && S.sim.routes.find(x => x.name === name);
  function deckView(el) {
    const r = S.res, N = S.slides.length;
    el.innerHTML = `<section class="fx-deck" aria-roledescription="presentation">
      <div class="fx-dhead"><div class="fx-drow"><button class="link" id="fx-back" aria-label="Back to Futures">‹ Futures</button>${r.saved ? `<button class="ghost sm" id="fx-ck">Check in</button>` : ''}</div><p class="fx-dtitle">${esc(r.framing || r.question)}</p></div>
      <div class="fx-prog" role="tablist">${S.slides.map((s, i) => `<button role="tab" data-go="${i}" aria-label="Slide ${i + 1}: ${esc(s.title)}"><i></i></button>`).join('')}</div>
      <div class="fx-track" id="fx-track">${S.slides.map((s, i) => `<article class="fx-slide" data-k="${s.k}" id="fx-s${i}" aria-label="${esc(s.title)}"></article>`).join('')}</div>
      <div class="fx-ctl"><button class="ghost" id="fx-prev" aria-label="Previous slide">‹</button><span id="fx-pos">1 / ${N}</span><button class="ghost" id="fx-narr" aria-label="${voiceLive() ? 'Freya is presenting' : 'Have Freya present this'}">${voiceLive() ? 'Presenting' : 'Present'}</button><button class="ghost" id="fx-next" aria-label="Next slide">›</button></div>
    </section>`;
    S.slides.forEach((s, i) => fillSlide(i));
    $('fx-back').onclick = () => { S.stage = 'home'; show(); };
    if ($('fx-ck')) $('fx-ck').onclick = checkinSheet;
    $('fx-prev').onclick = () => goSlide(S.slide - 1, true);
    $('fx-next').onclick = () => goSlide(S.slide + 1, true);
    $('fx-narr').onclick = () => { if (!voiceLive()) startVoice(r.question, { present: true }); else if (window.freyaStopSession) freyaStopSession(); };
    syncVoice();
    el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => goSlide(+b.dataset.go, true));
    const tr = $('fx-track');
    // Swipe left/right: only the slide on screen exists visually, so nothing bleeds through.
    let sx = 0, sy = 0, tracking = false;
    const down = (x, y) => { sx = x; sy = y; tracking = true; };
    const up = (x, y) => { if (!tracking) return; tracking = false; const dx = x - sx, dy = y - sy; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) goSlide(S.slide + (dx < 0 ? 1 : -1), true); };
    tr.addEventListener('touchstart', e => { if (e.target.closest('input[type=range]')) return; const t = e.changedTouches[0]; down(t.clientX, t.clientY); }, { passive: true });
    tr.addEventListener('touchend', e => { const t = e.changedTouches[0]; up(t.clientX, t.clientY); }, { passive: true });
    tr.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !e.target.closest('input,button,select,textarea,label,a,summary')) down(e.clientX, e.clientY); });
    tr.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') up(e.clientX, e.clientY); });
    el.addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return; if (e.key === 'ArrowRight') goSlide(S.slide + 1, true); if (e.key === 'ArrowLeft') goSlide(S.slide - 1, true); });
    requestAnimationFrame(() => goSlide(S.slide, false, true));
  }
  function mark() {
    document.querySelectorAll('.fx-prog [data-go]').forEach((b, i) => { b.classList.toggle('on', i === S.slide); b.classList.toggle('done', i < S.slide); i === S.slide ? b.setAttribute('aria-selected', 'true') : b.removeAttribute('aria-selected'); });
    const p = $('fx-pos'); if (p) p.textContent = `${S.slide + 1} / ${S.slides.length}`;
    const pv = $('fx-prev'), nx = $('fx-next'); if (pv) pv.disabled = S.slide === 0; if (nx) nx.disabled = S.slide === S.slides.length - 1;
    document.querySelectorAll('.fx-slide').forEach((s, i) => s.classList.toggle('on', i === S.slide));
    if (window.freyaNeuro && freyaNeuro.screenChanged) freyaNeuro.screenChanged();
  }
  function goSlide(i, byUser, instant) {
    i = Math.max(0, Math.min(S.slides.length - 1, i)); const tr = $('fx-track'); if (!tr) return;
    const changed = i !== S.slide, dir = i < S.slide ? 'back' : 'fwd'; S.slide = i; if (changed && S.res && !S.res.saved) saveSlide(i);
    tr.dataset.dir = dir; mark();
    // keep the progress bar in view: bring the deck to the top if he had scrolled down a long slide
    const m = tr.closest('main'), pg = document.querySelector('.fx-prog');
    if (changed && m && pg) { const off = tr.getBoundingClientRect().top - pg.getBoundingClientRect().bottom; if (off < 0) m.scrollTop += off - 8; }

    if (byUser && changed) userMoved();
  }
  let mvT = 0; const userMoved = () => { clearTimeout(mvT); mvT = setTimeout(() => { const s = S.slides[S.slide]; ctx(`He moved to slide ${S.slide} "${s.title}" himself. Follow him: narrate this slide next.`); }, 500); };

  const sayLine = s => s && s.say ? `<p class="fx-say"><b>Freya</b>${esc(s.say)}</p>` : '';
  function fillSlide(i) {
    const s = S.slides[i], el = $('fx-s' + i); if (!el) return; const r = S.res;
    el.innerHTML = `<p class="fx-k">${i + 1} · ${esc(s.title)}</p>` + ({ scan: slScan, narrow: slNarrow, route: slRoute, routewhy: slRouteWhy, compare: slCompare, evidence: slEvidence, evidence2: slEvidence2, levers: slLevers, verdict: slVerdict })[s.k](r, s) + sayLine(s);
    if (s.k === 'verdict') bindVerdict(el);
    el.querySelectorAll('[data-ev]').forEach(b => b.onclick = () => { const d = b.nextElementSibling; d.hidden = !d.hidden; b.setAttribute('aria-expanded', String(!d.hidden)); });
  }
  function slScan(r) {
    const sc = r.scanned || [], kept = sc.filter(x => x.kept).length;
    if (Q()) return `<h2>${fmtN(sc.length)} possible routes considered</h2><p class="fx-stat"><b>${kept}</b> worth a closer look · <span class="fx-qual">Qualitative read</span></p><p class="fx-small">${esc(r.disclaimer)}</p>
      ${tree(sc)}`;
    return `<h2>${fmtN(sc.length)} possible routes scanned</h2><p class="fx-stat"><b>${kept}</b> survived · <b>${fmtN(r.simulated_futures)}</b> futures simulated${r.bank_runs ? ` (incl. ${fmtN(r.bank_runs)} replays of your bank history)` : ''} · <b>${fmtN(r.facts_considered)}</b> facts from your data</p>
      ${tree(sc)}`;
  }
  const tree = sc => `<ul class="fx-tree">${sc.map(x => `<li class="${x.kept ? 'kept' : 'drop'}"><svg viewBox="0 0 28 28" aria-hidden="true"><path d="M2 0 V14 Q2 20 10 20 H26"/><circle cx="24" cy="20" r="3.4"/></svg><div><strong>${esc(x.name)}</strong><small>${x.kept ? 'Kept · ' : 'Dropped · '}${esc(x.reason)}</small></div></li>`).join('')}</ul>`;
  function slNarrow(r) {
    if (Q()) return `<h2>The ${r.routes.length} routes worth weighing</h2><ol class="fx-leg fx-path">${r.routes.map((x, i) => `<li class="${x.name === (r.verdict || {}).route ? 'win' : ''}"><b>${i + 1}</b><div><strong>${esc(x.name)}</strong><small>Risk ${lvl(x.risk).toLowerCase()} · upside ${lvl(x.reward).toLowerCase()} · ${esc(x.time_label || '')}</small></div></li>`).join('')}</ol>`;
    const W = 320, H = 220, P = 30, win = (r.verdict || {}).route;
    const dots = r.routes.map((x, i) => { const sm = simOf(x.name) || {}; const cx = P + (W - 2 * P) * x.risk / 100, cy = H - P - (H - 2 * P) * x.reward / 100, rr = 9 + 14 * (sm.p_success || 50) / 100; return `<g class="${x.name === win ? 'win' : ''}"><circle cx="${cx}" cy="${cy}" r="${rr}"/><text x="${cx}" y="${cy + 4}">${i + 1}</text></g>`; }).join('');
    return `<h2>Risk against reward</h2><svg class="fx-bub" viewBox="0 0 ${W} ${H}" role="img" aria-label="Routes plotted by risk and reward"><rect x="${P}" y="${P / 2}" width="${W - 1.5 * P}" height="${H - 1.5 * P}" rx="10"/><text class="ax" x="${W / 2}" y="${H - 6}">risk →</text><text class="ax" x="10" y="${H / 2}" transform="rotate(-90 10 ${H / 2})">reward →</text><text class="q" x="${P + 8}" y="${P + 6}">low risk · high reward</text>${dots}</svg>
      <ol class="fx-leg fx-path">${r.routes.map((x, i) => { const sm = simOf(x.name) || {}; return `<li class="${x.name === win ? 'win' : ''}"><b>${i + 1}</b><div><strong>${esc(x.name)}</strong><small>Risk ${x.risk} · reward ${x.reward} · ${sm.p_success != null ? sm.p_success + '% chance' : ''} · ${esc(x.time_label)}</small></div></li>`; }).join('')}</ol><p class="fx-small">Bubble size = chance it works for you, from ${fmtN(S.sim.runs_per_route)} simulated futures per route.</p>`;
  }
  const domain = () => { const a = S.sim.routes; let lo = Math.min(...a.map(x => x.p10)), hi = Math.max(...a.map(x => x.p90)); if (hi - lo < 1) { hi += 1; lo -= 1; } const pad = (hi - lo) * .06; return [lo - pad, hi + pad]; };
  function rangeBar(sm, unit, win) {
    const [lo, hi] = domain(), x = v => ((v - lo) / (hi - lo) * 100).toFixed(2);
    const zero = lo < 0 && hi > 0 ? `<i class="z" style="left:${x(0)}%"></i>` : '';
    return `<div class="fx-range${win ? ' win' : ''}" role="img" aria-label="Likely ${fmtV(sm.p50, unit)}, range ${fmtV(sm.p10, unit)} to ${fmtV(sm.p90, unit)}">${zero}<span class="band" style="left:${x(sm.p10)}%;width:${Math.max(1, x(sm.p90) - x(sm.p10))}%"></span><span class="mid" style="left:${x(sm.p50)}%"></span></div>`;
  }
  function hist(sm) { const m = Math.max(...sm.hist) || 1; return `<div class="fx-hist" aria-hidden="true">${sm.hist.map(h => `<i style="height:${Math.max(4, h / m * 100)}%"></i>`).join('')}</div>`; }
  const KIND = { fact: ['Fact', 'From your data'], assumption: ['Assumption', 'Not shown by your data'], opinion: ['Opinion', "Freya's judgement"], general: ['General', 'General knowledge'] };
  function claimCard(c, idx) {
    const k = KIND[c.kind] || KIND.assumption;
    return `<li class="fx-claim ${esc(c.kind)}"><div class="fx-ch"><i class="fx-kind">${k[0]}</i><span class="fx-conf ${esc(c.confidence)}">${esc(c.confidence)} confidence</span></div><p>${esc(c.text)}</p>
      ${c.sources && c.sources.length ? `<p class="fx-src">${c.sources.map(s => `<span>${esc(s)}</span>`).join('')}</p>` : `<p class="fx-src"><span class="none">${esc(k[1])}</span></p>`}
      ${c.note ? `<p class="fx-small">${esc(c.note)}</p>` : ''}
      ${(c.evidence || []).length || c.would_change ? `<button class="link sm" data-ev aria-expanded="false">Show evidence</button><div hidden class="fx-evd">${(c.evidence || []).map(e => `<blockquote><b>${esc(e.label)}</b>${esc(e.text)}</blockquote>`).join('')}${c.would_change ? `<p><b>Would change my mind:</b> ${esc(c.would_change)}</p>` : ''}</div>` : ''}</li>`;
  }
  function slRoute(r, s) {
    if (Q()) { const x = r.routes[s.i], win = (r.verdict || {}).route === x.name;
      return `<h2>${esc(x.name)}${win ? '<em>Freya’s pick</em>' : ''}</h2><p class="fx-lead">${esc(x.summary)}</p>
      <div class="fx-tiles q"><div><small>Risk</small><b class="t">${lvl(x.risk)}</b></div><div><small>Upside</small><b class="t">${lvl(x.reward)}</b></div><div><small>Time</small><b class="t">${esc(x.time_label || '–')}</b></div></div>
      <div class="fx-ud"><p><b>Likely</b>${esc(x.likely)}</p><p><b>Best case</b>${esc(x.upside)}</p><p><b>Worst case</b>${esc(x.downside)}</p></div>`; }
    const x = r.routes[s.i], sm = simOf(x.name) || {}, u = r.metric.unit, win = (r.verdict || {}).route === x.name;
    const bar = v => `<span class="fx-meter"><i style="width:${v}%"></i></span>`;
    return `<h2>${esc(x.name)}${win ? '<em>Freya’s pick</em>' : ''}</h2><p class="fx-lead">${esc(x.summary)}</p>
      <div class="fx-tiles"><div><small>Risk</small><b>${x.risk}<span>/100</span></b>${bar(x.risk)}</div><div><small>Reward</small><b>${x.reward}<span>/100</span></b>${bar(x.reward)}</div><div><small>Time</small><b class="t">${esc(x.time_label || Math.round(x.months_to_result) + ' months')}</b></div><div><small>Runs that work</small><b>${sm.p_success != null ? sm.p_success : '–'}<span>%</span></b>${bar(sm.p_success || 0)}</div></div>
      ${x.p_basis ? `<p class="fx-small"><b>That chance rests on:</b> ${esc(x.p_basis)}</p>` : ''}
      <p class="fx-k2">Likely outcome · ${esc(r.metric.label)}</p>
      <div class="fx-out"><div class="fx-nums"><span><small>Bad case</small>${fmtV(sm.p10, u)}</span><span class="m"><small>Likely</small>${fmtV(sm.p50, u)}</span><span><small>Good case</small>${fmtV(sm.p90, u)}</span></div>${rangeBar(sm, u, win)}${hist(sm)}<p class="fx-small">${fmtN(sm.runs)} simulated futures · 10th to 90th percentile shown. ${esc(x.likely)}</p></div>
      <div class="fx-ud"><p><b>Upside</b>${esc(x.upside)}</p><p><b>Downside</b>${esc(x.downside)}</p></div>`;
  }
  function slRouteWhy(r, s) {
    const x = r.routes[s.i], win = (r.verdict || {}).route === x.name;
    return `<h2>${esc(x.name)}${win ? '<em>Freya’s pick</em>' : ''}</h2>
      <p class="fx-k2">What it ${Q() ? 'asks of' : 'demands from'} you</p><ul class="fx-dem">${x.demands.map(d => `<li>${esc(d)}</li>`).join('')}${!Q() && x.hours_per_week ? `<li>About ${fmtN(x.hours_per_week)} hours a week</li>` : ''}${!Q() && x.savings_per_month ? `<li>About £${fmtN(x.savings_per_month)} a month</li>` : ''}</ul>
      <p class="fx-k2">Why · claim by claim</p><ul class="fx-claims">${x.claims.map(claimCard).join('')}</ul>`;
  }
  function slCompare(r) {
    if (Q()) { const win = (r.verdict || {}).route;
      return `<h2>Side by side</h2><p class="fx-small">A qualitative comparison: not enough of your data yet for reliable numbers.</p><ul class="fx-cmp q">${r.routes.map(x => `<li class="${x.name === win ? 'win' : ''}"><div class="fx-cr"><strong>${esc(x.name)}</strong><span>Risk ${lvl(x.risk).toLowerCase()} · upside ${lvl(x.reward).toLowerCase()}</span></div><p class="fx-small">${esc(x.likely)}</p></li>`).join('')}</ul>`; }
    const u = r.metric.unit, ranked = S.sim.routes.slice().sort((a, b) => a.rank - b.rank), win = (r.verdict || {}).route;
    return `<h2>Side by side</h2><p class="fx-small">${esc(r.metric.label)} · same scale for every route</p>
      <ul class="fx-cmp">${ranked.map(sm => { const x = r.routes.find(y => y.name === sm.name); return `<li class="${sm.name === win ? 'win' : ''}"><div class="fx-cr"><strong>${sm.rank}. ${esc(sm.name)}</strong><span>${sm.p_success}% · likely ${fmtV(sm.p50, u)}</span></div>${rangeBar(sm, u, sm.name === win)}<small>Risk ${x.risk} · reward ${x.reward} · ${esc(x.time_label)} · range ${fmtV(sm.p10, u)} to ${fmtV(sm.p90, u)}</small></li>`; }).join('')}</ul>
      <p class="fx-small">Ranked by the simulation at your current risk appetite (${S.levers.risk_appetite}%). ${S.sim.winner === win ? 'The simulation agrees with Freya’s pick.' : `The simulation currently ranks ${esc(S.sim.winner)} first; Freya’s verdict explains why she backs ${esc(win)}.`}</p>`;
  }
  function slEvidence(r) {
    const all = r.routes.flatMap(x => x.claims.map(c => ({ ...c, route: x.name })));
    const grp = k => all.filter(c => c.kind === k);
    const facts = r.facts || [];
    const sec = (k, title, items) => items.length ? `<div class="fx-eg ${k}"><p class="fx-k2"><i class="fx-kind">${KIND[k][0]}</i>${title} · ${items.length}</p><ul>${items.map(c => `<li><span>${esc(c.text)}</span><small>${esc(c.route)}${c.sources && c.sources.length ? ' · ' + c.sources.map(esc).join(', ') : ''}</small></li>`).join('')}</ul></div>` : '';
    return `<h2>What your data shows</h2>
      <p class="fx-srcline">${(r.sources_used || []).length ? `<b>Drawn from</b> ${(r.sources_used || []).map(esc).join(' · ')}` : 'No personal data connected'}</p>
      ${sec('fact', 'Facts from your data', grp('fact'))}
      ${facts.length ? `<details class="fx-facts"><summary>The ${facts.length} data points used</summary><ul>${facts.map(f => `<li><b>${esc(f.id)}</b> ${esc(f.text)}<small>${esc(f.source)}</small></li>`).join('')}</ul></details>` : ''}
      <p class="fx-small">${esc(r.disclaimer)}</p>`;
  }
  function slEvidence2(r) {
    const all = r.routes.flatMap(x => x.claims.map(c => ({ ...c, route: x.name }))), grp = k => all.filter(c => c.kind === k);
    const sec = (k, title, items) => items.length ? `<div class="fx-eg ${k}"><p class="fx-k2"><i class="fx-kind">${KIND[k][0]}</i>${title} · ${items.length}</p><ul>${items.map(c => `<li><span>${esc(c.text)}</span><small>${esc(c.route)}${c.sources && c.sources.length ? ' · ' + c.sources.map(esc).join(', ') : ''}</small></li>`).join('')}</ul></div>` : '';
    const body = sec('assumption', 'Assumptions', grp('assumption')) + sec('opinion', 'Freya’s opinion', grp('opinion')) + sec('general', 'General knowledge', grp('general'));
    return `<h2>What I assume and think</h2>${body || '<p class="fx-small">No assumptions or opinions: every claim here comes from your data.</p>'}
      ${(r.missing || []).length ? `<div class="fx-eg miss"><p class="fx-k2">Not available (so not used)</p><ul>${r.missing.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>` : ''}`;
  }
  function slLevers(r) {
    const kv = r.key_variables || [];
    return `<h2>What would change the picture</h2><p class="fx-small">Ask Freya “what if…” and she re-runs ${fmtN(S.sim.runs_total)} futures live.</p>
      ${kv.length ? `<ul class="fx-kv">${kv.map(k => `<li><strong>${esc(k.label)}</strong><span>${esc(fmtL(k.from, k.unit))} → ${esc(fmtL(k.to, k.unit))}: ${k.p_low}% → ${k.p_high}% of runs work</span></li>`).join('')}</ul>` : ''}
      <p class="fx-k2">Now · at your numbers</p><div id="fx-lvout" class="fx-lvout">${leverBars()}</div><p class="fx-explain" id="fx-explain" aria-live="polite">${esc(S.lastExplain || '')}</p>`;
  }
  const lvTxt = (L, v) => L.unit === '£' ? '£' + fmtN(v) + '/mo' : L.unit === '%' ? (v < 34 ? 'Careful · ' : v > 66 ? 'Bold · ' : 'Balanced · ') + v + '%' : v + (L.unit === 'h' ? ' h/week' : ' months');
  function leverBars() {
    const u = S.res.metric.unit, win = S.sim.winner;
    return `<ul class="fx-cmp">${S.sim.routes.map(sm => `<li class="${sm.name === win ? 'win' : ''}"><div class="fx-cr"><strong>${esc(sm.name)}</strong><span>${sm.p_success}% · ${fmtV(sm.p50, u)}</span></div>${rangeBar(sm, u, sm.name === win)}</li>`).join('')}</ul>`;
  }
  function rerun(levers, announce) {
    const before = S.sim;
    S.levers = FM.normLevers(levers, S.res.defaults);
    S.sim = FM.simulate(S.res.routes, S.levers, { runs: S.sim.runs_per_route, defaults: S.res.defaults, seed: FM.hash(S.res.question) });
    const out = $('fx-lvout'); if (out) out.innerHTML = leverBars();
    FM.LEVERS.forEach(L => { const o = $('fx-o-' + L.key), i = document.querySelector(`[data-lv="${L.key}"]`); if (o) o.textContent = lvTxt(L, S.levers[L.key]); if (i && +i.value !== S.levers[L.key]) i.value = S.levers[L.key]; });
    if (announce) {
      const ex = FM.explain(announce === true ? before : announce, S.sim, S.res.metric.unit); S.lastExplain = ex;
      const e = $('fx-explain'); if (e) e.textContent = ex;
      // other slides re-render with the new numbers (route slides, comparison, verdict)
      S.slides.forEach((s, i) => { if (s.k !== 'levers' && s.k !== 'scan') fillSlide(i); });
      return ex;
    }
  }

  const fmtL = (v, u) => u === '£' ? '£' + fmtN(v) : u === '%' ? Math.round(v) + '%' : fmtN(v) + (u === 'h' ? 'h/wk' : u === 'mo' ? ' mo' : '');
  function slVerdict(r) {
    const v = r.verdict || {}, sm = simOf(v.route) || {}, u = r.metric.unit;
    return `<div class="fx-win"><p class="fx-k">The strongest route on the evidence</p><h2>${esc(v.route)}</h2><p class="fx-stat">${Q() ? '<span class="fx-qual">Qualitative read</span> · ' : ''}${!Q() && sm.p_success != null ? `<b>${sm.p_success}%</b> of simulated runs work out · likely <b>${fmtV(sm.p50, u)}</b> · ` : ''}${esc(v.confidence)} confidence</p></div>
      <p class="fx-lead">${esc(v.why)}</p>
      ${!Q() && S.sim.winner !== v.route ? `<p class="fx-warn">At these lever settings the simulation ranks ${esc(S.sim.winner)} first. That is the honest model result; Freya’s pick weighs things the numbers can’t.</p>` : ''}
      ${r.reality_check ? `<p class="fx-warn"><b>Reality check:</b> ${esc(r.reality_check)}</p>` : ''}
      ${(r.key_variables || []).length ? `<p class="fx-k2">What moves this most</p><ul class="fx-kv">${r.key_variables.map(k => `<li><strong>${esc(k.label)}</strong><span>${esc(fmtL(k.from, k.unit))} → ${esc(fmtL(k.to, k.unit))}: ${k.p_low}% → ${k.p_high}% of runs work</span></li>`).join('')}</ul><p class="fx-small">Measured by re-running the simulation with each lever lower and higher.</p>` : ''}
      <p class="fx-k2">First three steps</p><ol class="fx-steps">${(v.steps || []).map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      <p class="fx-small"><b>Would change my mind:</b> ${esc(v.would_change)}</p>
      <div class="fx-save" id="fx-save">${saveBlock()}</div>`;
  }
  function saveBlock() {
    const r = S.res, v = r.verdict || {};
    if (r.saved) return `<div class="fx-live-st"><p class="fx-tracking"><i></i>Freya is tracking ${esc(r.chosen || v.route)}</p>
      <ul class="fx-st-l">${r.next_checkin ? `<li><span>Next check-in</span><b>${ukDate(r.next_checkin + 'T12:00:00Z')}</b></li>` : ''}${(r.commitments || []).length ? `<li><span>Steps set up</span><b>${r.commitments.length} with reminders</b></li>` : ''}${!Q() && r.prediction ? `<li><span>Predicted at save</span><b>${r.prediction.p_success}% · likely ${fmtV(r.prediction.p50, r.prediction.unit)}</b></li>` : ''}</ul>
      ${v.would_change ? `<p class="fx-small"><b>Freya re-thinks this if:</b> ${esc(v.would_change)}</p>` : ''}<button class="link" id="fx-ck2">Tell Freya how it's going</button></div>`;
    if (!r.id) return '';
    return `<p class="fx-small fx-go">Say “let’s go with it” and Freya turns it into steps, reminders and a weekly check-in.</p><button class="ghost sm" id="fx-savebtn">Go with ${esc(v.route || 'this route')}</button>`;
  }
  function bindVerdict(el) {
    const b = el.querySelector('#fx-savebtn'); if (b) b.onclick = () => saveFuture((S.res.verdict || {}).route).catch(e => say(e.message));
    const c = el.querySelector('#fx-ck2'); if (c) c.onclick = checkinSheet;
  }
  async function saveFuture(route) {
    const r = S.res; if (!r.id) throw new Error('This future was not stored, so it can’t be tracked.');
    let x; try { x = await post('save', { id: r.id, chosen: route || (r.verdict || {}).route, levers: S.levers }); }
    catch (e) { if (e.data && e.data.bank_full) { S.bankFull = e.data; return e.data; } throw e; }
    sess('done'); S.bank = null;
    Object.assign(r, { saved: true, chosen: x.chosen, next_checkin: x.next_checkin, prediction: x.prediction, status: 'tracking', commitments: x.commitments || [] });
    const s = $('fx-save'); if (s) { s.innerHTML = saveBlock(); bindVerdict(s.parentElement); }
    say('Added to your Futures Bank'); S.list = null; loadList();
    return x;
  }
  // Check-ins are a conversation too: Freya asks how it's going and records it (futures_checkin).
  function checkinSheet() { startVoice('', { checkin: true }); }
  async function checkin(a) {
    let id = S.res && S.res.saved ? S.res.id : null;
    if (!id) { const L = S.list || await get(''); const d = (L.items || []).find(i => i.due) || (L.items || []).find(i => i.status === 'tracking'); id = d && d.id; }
    if (!id) throw new Error('No saved future to check in on yet.');
    const x = await post('checkin', { id, ...a });
    if (S.res && S.res.id === id) { S.res.checkins = [{ status: x.status, actual_value: a.actual_value === '' ? null : a.actual_value, note: a.note, created_at: new Date().toISOString() }].concat(S.res.checkins || []); S.res.next_checkin = x.next_checkin; if (['achieved', 'abandoned'].includes(x.status)) S.res.status = x.status; }
    S.list = null; loadList(); return x;
  }

  // ---------------- history & legacy ----------------
  function historyView(el) {
    const items = (S.list && S.list.items) || [];
    el.innerHTML = `<section class="fx-panel"><div class="fx-h"><button class="link" id="fx-hback">‹ Futures</button><span></span></div><h2>Every future you've weighed</h2>${recentList(items)}</section>`;
    $('fx-hback').onclick = () => { S.stage = 'home'; show(); }; bindRecent(el);
  }
  async function openFuture(id, checkNow) {
    try {
      const r = await get('?view=get&id=' + encodeURIComponent(id));
      if (r.v === 2) { load(r); if (checkNow && r.saved) setTimeout(checkinSheet, 300); }
      else { S.legacy = r; S.stage = 'legacy'; show(); }
    } catch (e) { say(e.message); }
  }
  function legacyView(el) {
    const r = S.legacy;
    el.innerHTML = `<section class="fx-panel"><div class="fx-h"><button class="link" id="fx-lback">‹ Futures</button><span class="fx-small">${ukDate(r.created_at)} · earlier format</span></div><h2>${esc(r.question)}</h2>
      <ul class="fx-list">${(r.routes || []).map(x => `<li><div class="fx-lg"><strong>${esc(x.name)}${x.name === r.recommended ? ' · Freya’s pick' : ''}</strong><small>risk ${esc(x.risk)} · reward ${esc(x.reward)} · likelihood ${esc(x.likelihood)}</small><p>${esc(x.summary)}</p></div></li>`).join('')}</ul>
      ${r.why ? `<p class="fx-lead">${esc(r.why)}</p>` : ''}<button id="fx-redo">Run it again in the new Futures</button></section>`;
    $('fx-lback').onclick = () => { S.stage = 'home'; show(); };
    $('fx-redo').onclick = () => { S.q = r.question; ask(r.question); };
  }

  // ---------------- voice: Futures mode with Freya as strategist ----------------
  function startVoice(q, opts = {}) {
    if (!window.freyaStartSpecial) return say('Voice is not ready yet.');
    if (window.freyaSalah && freyaSalah.on && freyaSalah.on()) return say('Salah mode is on. Freya stays silent.');
    S.q = q || S.q;
    const present = opts.present && S.res ? deckBrief() : null;
    if (voiceLive() && window.freyaCue && (opts.checkin || present)) { // already talking: steer her, don't restart the call
      freyaCue(opts.checkin ? 'Open the check-in now: ask briefly how the saved future is going, then call futures_checkin.' : present); return;
    }
    freyaStartSpecial({ mode: 'futures', q: present ? '' : (q || ''), present, checkin: !!opts.checkin });
    voiceBar();
  }
  function deckBrief() {
    const r = S.res;
    return `The futures for "${r.question}" are already on his screen (slide ${S.slide} now). Present them: ` + JSON.stringify({ slides: S.slides.map((s, i) => ({ index: i, title: s.title, say: s.say || '' })), winner: (r.verdict || {}).route }).slice(0, 5000);
  }
  function voiceBar() {
    const v = $('fx-voice'); if (!v) return;
    const on = !!(window.freyaSpecial && window.freyaSpecial.mode === 'futures');
    v.hidden = !on; body.classList.toggle('fx-live', on);
    if (!on) return;
    if (!v.dataset.built) {
      v.dataset.built = '1';
      v.innerHTML = `<i class="fx-dot" aria-hidden="true"></i><span id="fx-vs">Futures mode · connecting…</span><button class="ghost sm" id="fx-vend">End</button>`;
      $('fx-vend').onclick = () => { window.freyaStopSession && freyaStopSession(); };
    }
    syncVoice();
  }
  function syncVoice() {
    const s = $('fx-vs'), orb = $('orb'); if (!s || !orb) return;
    const st = orb.dataset.state; s.textContent = st === 'speaking' ? 'Freya is speaking' : st === 'listening' ? 'Freya is listening' : st === 'connecting' ? 'Freya is joining…' : 'Freya is thinking…';
    $('fx-voice').dataset.state = st;
    // In the deck the live status lives in the control bar (one compact line), not in a separate bar above the slide.
    const n = $('fx-narr'); if (n && voiceLive()) { const w = { speaking: 'Speaking', listening: 'Listening', connecting: 'Joining…' }[st] || 'Thinking…'; n.textContent = w; n.setAttribute('aria-label', `Freya is ${w.toLowerCase()}. Tap to end the presentation`); n.dataset.live = st; }
  }
  new MutationObserver(syncVoice).observe(document.getElementById('orb') || document.body, { attributes: true, attributeFilter: ['data-state'] });

  // Tool calls from the Futures-mode voice session.
  async function tool(name, a) {
    a = a || {};
    const page = window.freyaNeuro && freyaNeuro.page && freyaNeuro.page();
    if (page !== 'futures' && window.freyaNeuro) freyaNeuro.go('futures');
    try {
      if (name === 'futures_prepare') {
        newDecision(String(a.question || S.q || '')); S.stage = 'building'; S.buildMsg = 'Reading what your data already says…'; show();
        const b0 = await sess('begin');
        if (b0 && b0.session) { (b0.session.answers || []).forEach(x => mergeAnswers([x])); (b0.session.asked || []).forEach(q => { if (!wasAsked(q)) S.asked.push(q); }); }
        const c = await post('clarify', { question: S.q }); c.questions = freshQs(c.questions);
        const g = await sess('ask', { questions: c.questions }); if (g && Array.isArray(g.questions)) c.questions = g.questions; // the server is the source of truth
        S.clar = c; S.stage = 'clarify'; show();
        c.questions.forEach(x => { if (!wasAsked(x.q)) S.asked.push(x.q); });
        if (b0 && b0.resumed && b0.session && b0.session.stage === 'presenting' && b0.session.future_id) { await openFuture(b0.session.future_id); goSlide(b0.session.slide || 0, false); return JSON.stringify({ resumed: true, note: `This decision was already analysed; it is back on screen at slide ${b0.session.slide || 0}. Carry on presenting from there.` }); }
        return JSON.stringify({ framing: c.framing, questions: c.questions, already_known: c.known, already_answered: S.answers.map(x => x.q + ' → ' + x.a), missing_data: c.missing, facts_available: c.facts,
          rule: c.questions.length ? `Ask only these (${c.questions.length}), one at a time, never anything already answered. Then say "I've got enough, let me show you" and call futures_build with every answer.` : `You have enough. Say "I've got enough, let me show you" and call futures_build now. Ask nothing more.` });
      }
      if (name === 'futures_build') {
        if (S.busy) return 'Already building in the background. Keep him company (see the earlier rule); do not start another and ask nothing.';
        const p = build(String(a.question || S.q), Array.isArray(a.answers) ? a.answers : []);
        p.then(async r => { if (!voiceLive() || !window.freyaCue) return;
          for (let i = 0; i < 40 && document.getElementById('orb') && document.getElementById('orb').dataset.state === 'speaking'; i++) await new Promise(x => setTimeout(x, 500)); // let her finish her sentence
          if (!r) return;
          if (r.unreachable) return freyaCue(r.locked ? 'The app locked during the analysis; ask him to unlock it.' : r.retry ? 'The analysis did not finish. Say in one line it is taking longer and call futures_build again now. Ask nothing.' : 'The engine is unavailable right now. Tell him plainly in one line; his answers are kept and the "Try again" button will build it. Ask NO questions.');
          freyaCue('The analysis is ready and on screen now. Present it from slide 0 (say "Here is what I found"). After the verdict slide, ask whether he agrees with your recommendation; only call futures_save once he clearly says yes. DATA: ' + brief(r));
        });
        return JSON.stringify({ started: true, background: true, shown_on_screen: 'progress only',
          rule: 'The analysis is running in the background (about 30 to 60 seconds) and you will get a cue the moment it is ready. Meanwhile: say one short line that you are building it, then keep him company naturally: one relevant, true insight about this kind of decision or an easy question about how he feels about it. Never invent progress or results, never ask a gathering question, never call futures_build again. If he goes quiet, stay quiet.' });
      }
      if (name === 'futures_slide') {
        if (S.stage !== 'deck') return 'No presentation on screen yet; call futures_build first.';
        const i = Math.max(0, Math.min(S.slides.length - 1, parseInt(a.index, 10) || 0)); goSlide(i, false);
        return `Showing slide ${i} of ${S.slides.length - 1}: ${S.slides[i].title}.`;
      }
      if (name === 'futures_lever') {
        if (S.stage !== 'deck') return 'No presentation on screen yet.';
        const L = FM.LEVERS.find(x => x.key === a.lever); if (!L) return 'Unknown lever.';
        const li = S.slides.findIndex(s => s.k === 'levers'); if (li >= 0) goSlide(li, false);
        const ex = rerun({ ...S.levers, [L.key]: +a.value }, true);
        return JSON.stringify({ changed: ex, levers: S.levers, routes: S.sim.routes.map(x => ({ name: x.name, chance_pct: x.p_success, likely: Math.round(x.p50) })), simulation_ranks_first: S.sim.winner, futures_simulated_now: S.sim.runs_total });
      }
      if (name === 'futures_save') {
        if (!S.res) return 'Nothing to save yet.';
        const route = a.route && S.res.routes.some(x => x.name === a.route) ? a.route : (S.res.verdict || {}).route;
        const x = await saveFuture(route);
        if (x.bank_full) return JSON.stringify({ saved: false, bank_full: true, active: x.active, say_this: x.say, rule: 'Not saved. Read say_this, then if he picks one, call futures_bank with action archive and that id, then call futures_save again.' });
        const vi = S.slides.findIndex(s => s.k === 'verdict'); if (vi >= 0) goSlide(vi, false);
        return JSON.stringify({ saved: true, already: !!x.already, say_this: x.say, slots_used: x.slots_used, conflicts_with_other_futures: x.conflicts || [], route: x.chosen, next_checkin: x.next_checkin, prediction: S.res.qualitative ? null : x.prediction, steps_created_with_reminders: x.commitments || [], monitoring: 'Weekly check-in, nudges on each step, and Freya flags it if the plan slips.' });
      }
      if (name === 'futures_bank') {
        if (a.action === 'archive') { const x = await post('archive', { id: a.id, outcome: a.outcome, note: a.note }); S.bank = null; if (S.stage === 'home') show(); return JSON.stringify(x); }
        const B = await get('?view=bank'); S.bank = B; return JSON.stringify({ free_slots: B.free, max: B.max, active: B.active.map(f => ({ id: f.id, objective: f.objective, pathway: f.pathway, progress: f.progress, attention: f.attention, conflicts: f.conflicts, next_review: f.next_checkin, open_steps: f.commitments.filter(c => c.status === 'open').map(c => c.what) })), in_vault: B.vault.length }).slice(0, 6000);
      }
      if (name === 'futures_checkin') { const x = await checkin({ status: a.status, actual_value: a.actual_value, note: a.note }); return JSON.stringify(x); }
      if (name === 'futures_history') { const L = await get(''); S.list = L; return JSON.stringify({ items: L.items.slice(0, 10).map(i => ({ question: i.question, date: i.created_at.slice(0, 10), verdict: i.verdict, chosen: i.chosen, status: i.status, due: i.due, prediction: i.prediction, last_checkin: i.checkins[0] || null })) }).slice(0, 6000); }
      return 'Unknown futures tool.';
    } catch (e) { return 'Futures error: ' + (e.message || e); }
  }
  function brief(r) {
    if (r.qualitative) return JSON.stringify({ shown_on_screen: true, ...(r.quick ? { QUICK_READ: 'The full engine did not finish, so this is a quick read from what they told you. Say so in one line, present it, and offer to run the full version later.' } : {}), QUALITATIVE: 'Not enough of their own data for reliable numbers: say this early, and never state a percentage, chance or figure.', slides: S.slides.map((s, i) => ({ index: i, title: s.title, say: s.say || '' })), routes: r.routes.map(x => ({ name: x.name, risk: lvl(x.risk), upside: lvl(x.reward), time: x.time_label, likely: x.likely, best: x.upside, worst: x.downside })), recommended: r.verdict, missing: r.missing }).slice(0, 7000);
    return JSON.stringify({ shown_on_screen: true, slides: S.slides.map((s, i) => ({ index: i, title: s.title, say: s.say || '' })), metric: r.metric, reality_check: r.reality_check || '', key_variables: (r.key_variables || []).map(k => k.label + ': ' + k.p_low + '% to ' + k.p_high + '% of runs work'), routes: r.routes.map(x => { const sm = simOf(x.name) || {}; return { name: x.name, risk: x.risk, reward: x.reward, time: x.time_label, demands: x.demands, chance_pct: sm.p_success, likely: Math.round(sm.p50), bad_case: Math.round(sm.p10), good_case: Math.round(sm.p90), facts: x.claims.filter(c => c.kind === 'fact').length, assumptions: x.claims.filter(c => c.kind === 'assumption').length }; }), verdict: r.verdict, simulation_ranks_first: S.sim.winner, routes_scanned: r.scanned_count, futures_simulated: r.simulated_futures, missing_data: r.missing, sources_used: r.sources_used }).slice(0, 9000);
  }
  // Screen awareness: the slide he is looking at, not the whole deck.
  function screen() {
    if (S.stage === 'deck') { const s = S.slides[S.slide], el = $('fx-s' + S.slide); return { label: `Futures presentation, slide ${S.slide} of ${S.slides.length - 1}: ${s.title}`, el }; }
    return { label: 'Futures (' + ({ home: 'ask a decision', clarify: "Freya's questions", building: 'looking across the futures', history: 'history', legacy: 'an earlier future' }[S.stage] || S.stage) + ')', el: $('fx-body') };
  }
  window.freyaFutures = {
    render, tool, startVoice, screen,
    voiceStarted: () => { voiceBar(); const t = $('fx-talk'); if (t) t.hidden = true; const c = $('fx-cvoice'); if (c) c.hidden = true; },
    voiceEnded: () => { S.autoDone = true; const v = $('fx-voice'); if (v) { v.hidden = true; delete v.dataset.built; v.innerHTML = ''; } body.classList.remove('fx-live'); const n = $('fx-narr'); if (n) { n.textContent = 'Present'; n.setAttribute('aria-label', 'Have Freya present this'); delete n.dataset.live; } },
    open: (q, opts) => { if (window.freyaNeuro) freyaNeuro.go('futures'); if (q) S.q = q; if (opts && opts.voice) startVoice(q); else if (q && opts && opts.ask) ask(q); },
    showResult: r => { if (window.freyaNeuro) freyaNeuro.go('futures'); load(r); },
    state: () => S
  };
})();
