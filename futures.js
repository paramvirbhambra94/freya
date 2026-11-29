// FUTURES: the standalone Doctor Strange section. Talk (or type) a decision, Freya asks the sharp questions, scans the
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
    if (!r.ok || j.ok === false) throw new Error(j.error || 'That did not work.'); return j;
  }

  // ---------------- state ----------------
  const S = { stage: 'home', q: '', clar: null, answers: [], res: null, levers: null, sim: null, prevSim: null, slide: 0, slides: [], voice: false, list: null, counted: 0, root: null, entered: false, busy: false };
  const voiceLive = () => !!(window.freyaSpecial && window.freyaSpecial.mode === 'futures' && window.freyaIsActive && freyaIsActive());
  const ctx = t => { if (voiceLive() && window.freyaContext) freyaContext(t); };

  // ---------------- the fracture: the orb splits into branching filaments ----------------
  let raf = 0;
  function fracture(cv, mode) {
    cancelAnimationFrame(raf);
    const c = cv.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1);
    const W = cv.clientWidth, H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; c.scale(dpr, dpr);
    const ox = W / 2, oy = Math.min(110, H * 0.3), paths = [];
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const branch = (x, y, ang, len, depth, t0) => {
      const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
      paths.push({ x, y, x2, y2, cx: x + Math.cos(ang + (rnd() - .5) * .8) * len * .5, cy: y + Math.sin(ang + (rnd() - .5) * .8) * len * .5, d: depth, t0 });
      if (depth < 5) { const k = depth < 2 ? 3 : 2; for (let i = 0; i < k; i++) branch(x2, y2, ang + (rnd() - .5) * 1.1, len * (.62 + rnd() * .2), depth + 1, t0 + 140 + rnd() * 120); }
    };
    const N = 9; for (let i = 0; i < N; i++) branch(ox, oy, Math.PI * (.05 + .9 * i / (N - 1)) + (rnd() - .5) * .2, Math.min(W, H) * .2, 0, 250 + i * 40);
    const start = performance.now(), fast = mode === 'scan';
    const draw = now => {
      const t = (now - start) * (fast ? 1.6 : 1); c.clearRect(0, 0, W, H);
      const g = c.createRadialGradient(ox, oy, 0, ox, oy, 46); g.addColorStop(0, '#e9fffd'); g.addColorStop(.25, '#37D6CF'); g.addColorStop(.7, '#47318e88'); g.addColorStop(1, '#08101d00');
      const pulse = 1 + Math.sin(t / 420) * .05; c.fillStyle = g; c.beginPath(); c.arc(ox, oy, 40 * pulse, 0, 7); c.fill();
      c.lineCap = 'round';
      for (const p of paths) {
        const k = reduce ? 1 : Math.max(0, Math.min(1, (t - p.t0) / 520)); if (!k) continue;
        const flick = fast ? .5 + .5 * Math.sin(t / 90 + p.t0) : 1;
        c.strokeStyle = p.d < 2 ? `rgba(55,214,207,${.75 * flick})` : `rgba(${p.d % 2 ? '148,117,245' : '55,214,207'},${(.5 - p.d * .07) * flick})`;
        c.lineWidth = Math.max(.6, 2.2 - p.d * .35);
        c.beginPath(); c.moveTo(p.x, p.y);
        const ex = p.x + (p.x2 - p.x) * k, ey = p.y + (p.y2 - p.y) * k; c.quadraticCurveTo(p.x + (p.cx - p.x) * k, p.y + (p.cy - p.y) * k, ex, ey); c.stroke();
        if (k === 1 && p.d === 5) { c.fillStyle = 'rgba(216,231,243,.55)'; c.beginPath(); c.arc(p.x2, p.y2, 1.4, 0, 7); c.fill(); }
      }
      if (!reduce && (fast || t < 2600) && document.body.contains(cv)) raf = requestAnimationFrame(draw);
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
    S.root = root;
    const first = !S.entered; S.entered = true;
    root.innerHTML = `<section class="fx ${first ? 'enter' : ''}" id="fx" aria-label="Futures">
      <div class="fx-hero"><canvas id="fx-canvas" aria-hidden="true"></canvas></div>
      <header class="fx-title"><p class="fx-k">The Doctor Strange view</p><h1>Futures</h1>
        <p class="fx-count"><b id="fx-count">${fmtN(S.counted)}</b><span id="fx-count-l">futures simulated from your data so far</span></p></header>
      <div id="fx-voice" class="fx-voice" hidden></div>
      <div id="fx-body"></div></section>`;
    fracture($('fx-canvas'));
    voiceBar();
    show();
    if (S.list == null || S.stage === 'home') loadList();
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
    const L = S.list, items = (L && L.items) || [], due = items.filter(i => i.due);
    el.innerHTML = `${due.length ? `<button class="fx-due" id="fx-due"><b>${due.length}</b><span>${due.length === 1 ? 'future is' : 'futures are'} due a check-in<small>${esc(due[0].question)}</small></span><i aria-hidden="true">›</i></button>` : ''}
      <section class="fx-ask">
        <h2>What decision are you facing?</h2>
        <p class="fx-sub">Say it out loud. Freya maps your possible futures and shows you the strongest route on the evidence.</p>
        <button id="fx-talk" class="fx-primary"><i aria-hidden="true"></i>Talk it through with Freya</button>
        <form id="fx-form" class="fx-type"><label for="fx-q" class="fx-or"><span>or type it</span></label>
          <textarea id="fx-q" rows="2" maxlength="600" placeholder="e.g. Should I go full-time on my business by summer?">${esc(S.q)}</textarea>
          <button type="submit" class="ghost">Weigh it</button></form>
      </section>
      <section class="fx-recent"><div class="fx-h"><h3>Your futures</h3>${items.length ? '<button class="link" id="fx-all">See all</button>' : ''}</div><div id="fx-recent">${L ? recentList(items.slice(0, 3)) : '<p class="nx-load">Loading…</p>'}</div></section>
      <p class="fx-note">Scenario modelling from your own data, not a prediction.</p>`;
    $('fx-talk').onclick = () => startVoice(($('fx-q').value || '').trim());
    $('fx-form').onsubmit = e => { e.preventDefault(); ask($('fx-q').value); };
    if ($('fx-all')) $('fx-all').onclick = () => { S.stage = 'history'; show(); };
    if ($('fx-due')) $('fx-due').onclick = () => openFuture(due[0].id, true);
    bindRecent(el);
  }
  const statusChip = i => i.status === 'tracking' ? `<i class="fx-st track">Tracking</i>` : i.status === 'achieved' ? `<i class="fx-st good">Achieved</i>` : i.status === 'abandoned' ? `<i class="fx-st">Abandoned</i>` : '';
  const recentList = items => items.length ? `<ul class="fx-list">${items.map(i => `<li><button data-fid="${esc(i.id)}"><strong>${esc(i.question)}</strong><small>${ukDate(i.created_at)}${i.verdict ? ' · ' + esc(i.verdict) : ''}${i.simulated ? ' · ' + fmtN(i.simulated) + ' futures' : ''}</small>${statusChip(i)}${i.due ? '<i class="fx-st due">Check-in due</i>' : ''}</button></li>`).join('')}</ul>` : '<p class="nx-empty">No futures yet. Your first decision starts here.</p>';
  const bindRecent = el => el.querySelectorAll('[data-fid]').forEach(b => b.onclick = () => openFuture(b.dataset.fid));

  // ---------------- text path: questions, then the futures ----------------
  async function ask(q) {
    q = String(q || '').trim(); S.q = q;
    if (q.length < 6) { say('Tell me the decision in a sentence.'); return; }
    S.stage = 'building'; S.buildMsg = 'Reading what your data already says…'; show();
    try { S.clar = await post('clarify', { question: q }); S.answers = []; S.stage = 'clarify'; show(); }
    catch (e) { S.stage = 'home'; show(); say(e.message); }
  }
  function clarifyView(el) {
    const c = S.clar || { questions: [] };
    el.innerHTML = `<section class="fx-panel"><p class="fx-k">Before I look</p><h2>${esc(c.framing || S.q)}</h2>
      ${(c.known || []).length ? `<div class="fx-known"><p class="fx-k2">What your data already tells me</p><ul>${c.known.map(k => `<li>${esc(k)}</li>`).join('')}</ul></div>` : ''}
      <form id="fx-cf">${(c.questions || []).map((x, i) => `<label class="fx-qa"><span>${esc(x.q)}<small>${esc(x.why)}</small></span><input data-i="${i}" maxlength="400" placeholder="Your answer" aria-label="${esc(x.q)}"></label>`).join('') || '<p class="nx-empty">Your data covers what I need.</p>'}
      ${(c.missing || []).length ? `<p class="fx-miss">Not available: ${c.missing.map(esc).join('; ')}</p>` : ''}
      <div class="nx-row2"><button type="button" class="ghost" id="fx-skip">Skip</button><button type="submit">See the futures</button></div></form>
      <button class="link" id="fx-cvoice">Answer by voice instead</button></section>`;
    const collect = () => [...el.querySelectorAll('[data-i]')].map(i => ({ q: c.questions[+i.dataset.i].q, a: i.value.trim() })).filter(x => x.a);
    $('fx-cf').onsubmit = e => { e.preventDefault(); build(S.q, collect()); };
    $('fx-skip').onclick = () => build(S.q, []);
    $('fx-cvoice').onclick = () => startVoice(S.q);
    const f = el.querySelector('[data-i]'); if (f && !voiceLive()) setTimeout(() => f.focus(), 100);
  }
  function buildingView(el) {
    el.innerHTML = `<section class="fx-panel fx-building" role="status"><div class="fx-scan" aria-hidden="true"><i></i><i></i><i></i></div><p class="fx-k">Looking across the futures</p><h2>${esc(S.q)}</h2><p id="fx-bmsg">${esc(S.buildMsg || 'Scanning the possible routes…')}</p></section>`;
    const cv = $('fx-canvas'); if (cv) fracture(cv, 'scan');
  }
  async function build(q, answers) {
    if (S.busy) return null; S.busy = true;
    S.q = q; S.answers = answers || []; S.stage = 'building';
    S.buildMsg = 'Scanning the possible routes, then simulating the strongest…'; show();
    const msgs = ['Weighing each route against your own data…', 'Running the simulations…', 'Separating facts from assumptions…', 'Narrowing to the one that wins…'];
    let mi = 0; const mt = setInterval(() => { const m = $('fx-bmsg'); if (m) m.textContent = msgs[mi++ % msgs.length]; }, 3500);
    try {
      const r = await post('analyse', { question: q, answers: S.answers });
      load(r); addRuns(r.simulated_futures || 0); S.list = null; loadList();
      return r;
    } catch (e) { S.stage = S.clar ? 'clarify' : 'home'; show(); say(e.message); throw e; }
    finally { clearInterval(mt); S.busy = false; const cv = $('fx-canvas'); if (cv) fracture(cv); }
  }

  // ---------------- the deck ----------------
  function load(r) {
    S.res = r; S.levers = FM.normLevers(r.levers || (r.sim && r.sim.levers), r.defaults);
    S.sim = FM.simulate(r.routes, S.levers, { runs: (r.sim && r.sim.runs_per_route) || 2000, defaults: r.defaults, seed: FM.hash(r.question) });
    S.prevSim = null; S.slide = 0; S.slides = slidesFor(r); S.stage = 'deck'; show();
  }
  function slidesFor(r) {
    const n = r.narration || {}, out = [];
    out.push({ k: 'scan', title: 'Scanning the possibilities', say: n.scan });
    out.push({ k: 'narrow', title: `The ${r.routes.length} strongest routes`, say: n.narrowing });
    r.routes.forEach((x, i) => out.push({ k: 'route', i, title: `Route ${i + 1}: ${x.name}`, say: x.say }));
    out.push({ k: 'compare', title: 'Side by side', say: n.comparison });
    out.push({ k: 'evidence', title: 'The evidence', say: n.evidence });
    out.push({ k: 'levers', title: 'What if…', say: n.levers });
    out.push({ k: 'verdict', title: 'The strongest route on the evidence', say: (r.verdict || {}).why && n.verdict });
    return out;
  }
  const simOf = name => S.sim && S.sim.routes.find(x => x.name === name);
  function deckView(el) {
    const r = S.res, N = S.slides.length;
    el.innerHTML = `<section class="fx-deck" aria-roledescription="presentation">
      <div class="fx-dhead"><div class="fx-drow"><button class="link" id="fx-back" aria-label="Back to Futures">‹ Futures</button>${r.saved ? `<button class="ghost sm" id="fx-ck">Check in</button>` : ''}</div><p class="fx-dtitle">${esc(r.framing || r.question)}</p></div>
      <div class="fx-prog" role="tablist">${S.slides.map((s, i) => `<button role="tab" data-go="${i}" aria-label="Slide ${i + 1}: ${esc(s.title)}"><i></i></button>`).join('')}</div>
      <div class="fx-track" id="fx-track">${S.slides.map((s, i) => `<article class="fx-slide" data-k="${s.k}" id="fx-s${i}" aria-label="${esc(s.title)}"></article>`).join('')}</div>
      <div class="fx-ctl"><button class="ghost" id="fx-prev" aria-label="Previous slide">‹</button><span id="fx-pos">1 / ${N}</span><button class="ghost" id="fx-narr">${voiceLive() ? 'Freya is presenting' : 'Have Freya present'}</button><button class="ghost" id="fx-next" aria-label="Next slide">›</button></div>
    </section>`;
    S.slides.forEach((s, i) => fillSlide(i));
    $('fx-back').onclick = () => { S.stage = 'home'; show(); };
    if ($('fx-ck')) $('fx-ck').onclick = checkinSheet;
    $('fx-prev').onclick = () => goSlide(S.slide - 1, true);
    $('fx-next').onclick = () => goSlide(S.slide + 1, true);
    $('fx-narr').onclick = () => { if (!voiceLive()) startVoice(r.question, { present: true }); };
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
    const changed = i !== S.slide, dir = i < S.slide ? 'back' : 'fwd'; S.slide = i;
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
    el.innerHTML = `<p class="fx-k">${i + 1} · ${esc(s.title)}</p>` + ({ scan: slScan, narrow: slNarrow, route: slRoute, compare: slCompare, evidence: slEvidence, levers: slLevers, verdict: slVerdict })[s.k](r, s) + sayLine(s);
    if (s.k === 'levers') bindLevers(el);
    if (s.k === 'verdict') bindVerdict(el);
    el.querySelectorAll('[data-ev]').forEach(b => b.onclick = () => { const d = b.nextElementSibling; d.hidden = !d.hidden; b.setAttribute('aria-expanded', String(!d.hidden)); });
  }
  function slScan(r) {
    const sc = r.scanned || [], kept = sc.filter(x => x.kept).length;
    return `<h2>${fmtN(sc.length)} possible routes scanned</h2><p class="fx-stat"><b>${kept}</b> survived · <b>${fmtN(r.simulated_futures)}</b> futures simulated${r.bank_runs ? ` (incl. ${fmtN(r.bank_runs)} replays of your bank history)` : ''} · <b>${fmtN(r.facts_considered)}</b> facts from your data</p>
      <ul class="fx-tree">${sc.map(x => `<li class="${x.kept ? 'kept' : 'drop'}"><svg viewBox="0 0 28 28" aria-hidden="true"><path d="M2 0 V14 Q2 20 10 20 H26"/><circle cx="24" cy="20" r="3.4"/></svg><div><strong>${esc(x.name)}</strong><small>${x.kept ? 'Kept · ' : 'Dropped · '}${esc(x.reason)}</small></div></li>`).join('')}</ul>`;
  }
  function slNarrow(r) {
    const W = 320, H = 220, P = 30, win = (r.verdict || {}).route;
    const dots = r.routes.map((x, i) => { const sm = simOf(x.name) || {}; const cx = P + (W - 2 * P) * x.risk / 100, cy = H - P - (H - 2 * P) * x.reward / 100, rr = 9 + 14 * (sm.p_success || 50) / 100; return `<g class="${x.name === win ? 'win' : ''}"><circle cx="${cx}" cy="${cy}" r="${rr}"/><text x="${cx}" y="${cy + 4}">${i + 1}</text></g>`; }).join('');
    return `<h2>Risk against reward</h2><svg class="fx-bub" viewBox="0 0 ${W} ${H}" role="img" aria-label="Routes plotted by risk and reward"><rect x="${P}" y="${P / 2}" width="${W - 1.5 * P}" height="${H - 1.5 * P}" rx="10"/><text class="ax" x="${W / 2}" y="${H - 6}">risk →</text><text class="ax" x="10" y="${H / 2}" transform="rotate(-90 10 ${H / 2})">reward →</text><text class="q" x="${P + 8}" y="${P + 6}">low risk · high reward</text>${dots}</svg>
      <ol class="fx-leg">${r.routes.map((x, i) => { const sm = simOf(x.name) || {}; return `<li class="${x.name === win ? 'win' : ''}"><b>${i + 1}</b><div><strong>${esc(x.name)}</strong><small>Risk ${x.risk} · reward ${x.reward} · ${sm.p_success != null ? sm.p_success + '% chance' : ''} · ${esc(x.time_label)}</small></div></li>`; }).join('')}</ol><p class="fx-small">Bubble size = chance it works for you, from ${fmtN(S.sim.runs_per_route)} simulated futures per route.</p>`;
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
    const x = r.routes[s.i], sm = simOf(x.name) || {}, u = r.metric.unit, win = (r.verdict || {}).route === x.name;
    const bar = v => `<span class="fx-meter"><i style="width:${v}%"></i></span>`;
    return `<h2>${esc(x.name)}${win ? '<em>Freya’s pick</em>' : ''}</h2><p class="fx-lead">${esc(x.summary)}</p>
      <div class="fx-tiles"><div><small>Risk</small><b>${x.risk}<span>/100</span></b>${bar(x.risk)}</div><div><small>Reward</small><b>${x.reward}<span>/100</span></b>${bar(x.reward)}</div><div><small>Time</small><b class="t">${esc(x.time_label || Math.round(x.months_to_result) + ' months')}</b></div><div><small>Runs that work</small><b>${sm.p_success != null ? sm.p_success : '–'}<span>%</span></b>${bar(sm.p_success || 0)}</div></div>
      ${x.p_basis ? `<p class="fx-small"><b>That chance rests on:</b> ${esc(x.p_basis)}</p>` : ''}
      <p class="fx-k2">What it demands from you</p><ul class="fx-dem">${x.demands.map(d => `<li>${esc(d)}</li>`).join('')}${x.hours_per_week ? `<li>About ${fmtN(x.hours_per_week)} hours a week</li>` : ''}${x.savings_per_month ? `<li>About £${fmtN(x.savings_per_month)} a month</li>` : ''}</ul>
      <p class="fx-k2">Likely outcome · ${esc(r.metric.label)}</p>
      <div class="fx-out"><div class="fx-nums"><span><small>Bad case</small>${fmtV(sm.p10, u)}</span><span class="m"><small>Likely</small>${fmtV(sm.p50, u)}</span><span><small>Good case</small>${fmtV(sm.p90, u)}</span></div>${rangeBar(sm, u, win)}${hist(sm)}<p class="fx-small">${fmtN(sm.runs)} simulated futures · 10th to 90th percentile shown. ${esc(x.likely)}</p></div>
      <div class="fx-ud"><p><b>Upside</b>${esc(x.upside)}</p><p><b>Downside</b>${esc(x.downside)}</p></div>
      <p class="fx-k2">Why · claim by claim</p><ul class="fx-claims">${x.claims.map(claimCard).join('')}</ul>`;
  }
  function slCompare(r) {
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
    return `<h2>What I know, assume and think</h2>
      <p class="fx-srcline">${(r.sources_used || []).length ? `<b>Drawn from</b> ${(r.sources_used || []).map(esc).join(' · ')}` : 'No personal data connected'}</p>
      ${sec('fact', 'Facts from your data', grp('fact'))}${sec('assumption', 'Assumptions', grp('assumption'))}${sec('opinion', 'Freya’s opinion', grp('opinion'))}${sec('general', 'General knowledge', grp('general'))}
      ${facts.length ? `<details class="fx-facts"><summary>The ${facts.length} data points used</summary><ul>${facts.map(f => `<li><b>${esc(f.id)}</b> ${esc(f.text)}<small>${esc(f.source)}</small></li>`).join('')}</ul></details>` : ''}
      ${(r.missing || []).length ? `<div class="fx-eg miss"><p class="fx-k2">Not available (so not used)</p><ul>${r.missing.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>` : ''}
      <p class="fx-small">${esc(r.disclaimer)}</p>`;
  }
  function slLevers(r) {
    return `<h2>Move the levers</h2><p class="fx-small">Every change re-runs ${fmtN(S.sim.runs_total)} futures on your phone, live.</p>
      <div class="fx-levers">${FM.LEVERS.map(L => `<label class="fx-lever"><span><b>${esc(L.label)}</b><output id="fx-o-${L.key}">${lvTxt(L, S.levers[L.key])}</output></span><input type="range" min="${L.min}" max="${L.max}" step="${L.step}" value="${S.levers[L.key]}" data-lv="${L.key}" aria-label="${esc(L.label)}"></label>`).join('')}</div>
      <div id="fx-lvout" class="fx-lvout">${leverBars()}</div><p class="fx-explain" id="fx-explain" aria-live="polite">${esc(S.lastExplain || 'Drag a lever to see the futures shift.')}</p>
      <button class="link" id="fx-lvreset">Reset to your numbers</button>`;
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
  function bindLevers(el) {
    let startSim = null, t = 0;
    el.querySelectorAll('[data-lv]').forEach(inp => {
      inp.addEventListener('pointerdown', () => { startSim = S.sim; });
      inp.addEventListener('input', () => { cancelAnimationFrame(t); t = requestAnimationFrame(() => rerun({ ...S.levers, [inp.dataset.lv]: +inp.value }, false)); });
      inp.addEventListener('change', () => {
        const ex = rerun({ ...S.levers, [inp.dataset.lv]: +inp.value }, startSim || true); startSim = null;
        if (voiceLive() && window.freyaCue) freyaCue(`He moved a what-if lever on screen. What changed (from the live simulation, use only these numbers): ${ex} Explain it in one or two short sentences.`);
      });
    });
    el.querySelector('#fx-lvreset').onclick = () => rerun(S.res.defaults, true);
  }
  const fmtL = (v, u) => u === '£' ? '£' + fmtN(v) : u === '%' ? Math.round(v) + '%' : fmtN(v) + (u === 'h' ? 'h/wk' : u === 'mo' ? ' mo' : '');
  function slVerdict(r) {
    const v = r.verdict || {}, sm = simOf(v.route) || {}, u = r.metric.unit;
    return `<div class="fx-win"><p class="fx-k">The strongest route on the evidence</p><h2>${esc(v.route)}</h2><p class="fx-stat">${sm.p_success != null ? `<b>${sm.p_success}%</b> of simulated runs work out · likely <b>${fmtV(sm.p50, u)}</b> · ` : ''}${esc(v.confidence)} confidence</p></div>
      <p class="fx-lead">${esc(v.why)}</p>
      ${S.sim.winner !== v.route ? `<p class="fx-warn">At these lever settings the simulation ranks ${esc(S.sim.winner)} first. That is the honest model result; Freya’s pick weighs things the numbers can’t.</p>` : ''}
      ${r.reality_check ? `<p class="fx-warn"><b>Reality check:</b> ${esc(r.reality_check)}</p>` : ''}
      ${(r.key_variables || []).length ? `<p class="fx-k2">What moves this most</p><ul class="fx-kv">${r.key_variables.map(k => `<li><strong>${esc(k.label)}</strong><span>${esc(fmtL(k.from, k.unit))} → ${esc(fmtL(k.to, k.unit))}: ${k.p_low}% → ${k.p_high}% of runs work</span></li>`).join('')}</ul><p class="fx-small">Measured by re-running the simulation with each lever lower and higher.</p>` : ''}
      <p class="fx-k2">First three steps</p><ol class="fx-steps">${(v.steps || []).map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      <p class="fx-small"><b>Would change my mind:</b> ${esc(v.would_change)}</p>
      <div class="fx-save" id="fx-save">${saveBlock()}</div>`;
  }
  function saveBlock() {
    const r = S.res;
    if (r.saved) return `<p class="fx-tracking"><i></i>Tracking ${esc(r.chosen || (r.verdict || {}).route)}${r.next_checkin ? ` · next check-in ${ukDate(r.next_checkin + 'T12:00:00Z')}` : ''}</p>${r.prediction ? `<p class="fx-small">Predicted at save: ${r.prediction.p_success}% chance, likely ${fmtV(r.prediction.p50, r.prediction.unit)} (${fmtV(r.prediction.p10, r.prediction.unit)} to ${fmtV(r.prediction.p90, r.prediction.unit)}) in ${r.prediction.months} months.</p>` : ''}<button class="ghost" id="fx-ck2">Check in now</button>`;
    if (!r.id) return '';
    return `<fieldset class="fx-choose" id="fx-route"><legend>Route you're going with</legend>${r.routes.map(x => `<label><input type="radio" name="fxroute" value="${esc(x.name)}" ${x.name === (r.verdict || {}).route ? 'checked' : ''}><span>${esc(x.name)}${x.name === (r.verdict || {}).route ? '<small>Freya’s pick</small>' : ''}</span></label>`).join('')}</fieldset><button id="fx-savebtn">Save &amp; track this future</button><p class="fx-small">Freya checks in weekly and compares what happens with what was predicted, so her futures learn from your real outcomes.</p>`;
  }
  function bindVerdict(el) {
    const b = el.querySelector('#fx-savebtn'); if (b) b.onclick = () => saveFuture((el.querySelector('#fx-route input:checked') || {}).value).catch(e => say(e.message));
    const c = el.querySelector('#fx-ck2'); if (c) c.onclick = checkinSheet;
  }
  async function saveFuture(route) {
    const r = S.res; if (!r.id) throw new Error('This future was not stored, so it can’t be tracked.');
    const x = await post('save', { id: r.id, chosen: route || (r.verdict || {}).route, levers: S.levers });
    Object.assign(r, { saved: true, chosen: x.chosen, next_checkin: x.next_checkin, prediction: x.prediction, status: 'tracking' });
    const s = $('fx-save'); if (s) { s.innerHTML = saveBlock(); bindVerdict(s.parentElement); }
    say('Saved · Freya will track it'); S.list = null; loadList();
    return x;
  }
  function checkinSheet() {
    const r = S.res, p = r.prediction, u = p ? p.unit : (r.metric || {}).unit;
    const host = document.createElement('div'); host.className = 'fx-sheet'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-label', 'Check in');
    host.innerHTML = `<form class="fx-sheet-in"><div class="fx-h"><h3>How is it going?</h3><button type="button" class="link" data-x>Close</button></div><p class="fx-small">${esc(r.question)}${p ? ` · predicted likely ${fmtV(p.p50, u)} (${fmtV(p.p10, u)} to ${fmtV(p.p90, u)})` : ''}</p>
      <div class="fx-stbtns">${[['ahead', 'Ahead'], ['on_track', 'On track'], ['behind', 'Behind'], ['off_track', 'Off track'], ['achieved', 'Achieved'], ['abandoned', 'Abandoned']].map(([k, l], i) => `<label><input type="radio" name="st" value="${k}" ${i === 1 ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <label class="fx-qa"><span>Where are you now? <small>${esc((p && p.metric) || (r.metric || {}).label || '')}${u ? ' · ' + esc(u) : ''} (optional)</small></span><input type="number" inputmode="decimal" name="v" placeholder="e.g. 1200"></label>
      <label class="fx-qa"><span>Anything Freya should know?</span><input name="n" maxlength="600" placeholder="Optional"></label>
      <button>Save check-in</button><p class="err" data-e></p>${(r.checkins || []).length ? `<p class="fx-k2">Earlier check-ins</p><ul class="fx-list sm">${r.checkins.map(c => `<li>${ukDate(c.created_at)} · ${esc(String(c.status).replace('_', ' '))}${c.actual_value != null ? ' · ' + fmtV(c.actual_value, u) : ''}${c.note ? ' · ' + esc(c.note) : ''}</li>`).join('')}</ul>` : ''}</form>`;
    document.body.appendChild(host);
    const close = () => host.remove();
    host.querySelector('[data-x]').onclick = close; host.addEventListener('click', e => { if (e.target === host) close(); });
    host.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      try { const x = await checkin({ status: f.st.value, actual_value: f.v.value, note: f.n.value }); close(); say(x.vs ? `Logged · you're ${x.vs.position}` : 'Check-in logged'); }
      catch (err) { host.querySelector('[data-e]').textContent = err.message; }
    };
  }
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
    freyaStartSpecial({ mode: 'futures', q: present ? '' : (q || ''), present });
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
      v.innerHTML = `<i class="fx-dot" aria-hidden="true"></i><span id="fx-vs">Futures mode · connecting…</span><form id="fx-vt"><input id="fx-vin" maxlength="400" placeholder="Type to Freya" aria-label="Type to Freya"></form><button class="ghost sm" id="fx-vend">End</button>`;
      $('fx-vend').onclick = () => { window.freyaStopSession && freyaStopSession(); };
      $('fx-vt').onsubmit = e => { e.preventDefault(); const t = $('fx-vin').value.trim(); if (!t) return; window.freyaSendText && freyaSendText(t); $('fx-vin').value = ''; };
    }
    syncVoice();
  }
  function syncVoice() {
    const s = $('fx-vs'), orb = $('orb'); if (!s || !orb) return;
    const st = orb.dataset.state; s.textContent = st === 'speaking' ? 'Freya is speaking' : st === 'listening' ? 'Listening · speak or type' : st === 'connecting' ? 'Futures mode · connecting…' : 'Freya is thinking…';
    $('fx-voice').dataset.state = st;
  }
  new MutationObserver(syncVoice).observe(document.getElementById('orb') || document.body, { attributes: true, attributeFilter: ['data-state'] });

  // Tool calls from the Futures-mode voice session.
  async function tool(name, a) {
    a = a || {};
    const page = window.freyaNeuro && freyaNeuro.page && freyaNeuro.page();
    if (page !== 'futures' && window.freyaNeuro) freyaNeuro.go('futures');
    try {
      if (name === 'futures_prepare') {
        S.q = String(a.question || S.q || ''); S.stage = 'building'; S.buildMsg = 'Reading what your data already says…'; show();
        const c = await post('clarify', { question: S.q }); S.clar = c; S.stage = 'clarify'; show();
        return JSON.stringify({ framing: c.framing, questions: c.questions, already_known: c.known, missing_data: c.missing, facts_available: c.facts });
      }
      if (name === 'futures_build') {
        const answers = Array.isArray(a.answers) ? a.answers : [];
        const r = await build(String(a.question || S.q), answers);
        if (!r) return 'Already building; wait for it.';
        return JSON.stringify({ shown_on_screen: true, slides: S.slides.map((s, i) => ({ index: i, title: s.title, say: s.say || '' })), metric: r.metric, reality_check: r.reality_check || '', key_variables: (r.key_variables || []).map(k => k.label + ': ' + k.p_low + '% to ' + k.p_high + '% of runs work'), routes: r.routes.map(x => { const sm = simOf(x.name) || {}; return { name: x.name, risk: x.risk, reward: x.reward, time: x.time_label, demands: x.demands, chance_pct: sm.p_success, likely: Math.round(sm.p50), bad_case: Math.round(sm.p10), good_case: Math.round(sm.p90), facts: x.claims.filter(c => c.kind === 'fact').length, assumptions: x.claims.filter(c => c.kind === 'assumption').length }; }), verdict: r.verdict, simulation_ranks_first: S.sim.winner, routes_scanned: r.scanned_count, futures_simulated: r.simulated_futures, missing_data: r.missing, sources_used: r.sources_used }).slice(0, 9000);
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
        const x = await saveFuture(route); const vi = S.slides.findIndex(s => s.k === 'verdict'); if (vi >= 0) goSlide(vi, false);
        return JSON.stringify({ saved: true, route: x.chosen, next_checkin: x.next_checkin, prediction: x.prediction });
      }
      if (name === 'futures_checkin') { const x = await checkin({ status: a.status, actual_value: a.actual_value, note: a.note }); return JSON.stringify(x); }
      if (name === 'futures_history') { const L = await get(''); S.list = L; return JSON.stringify({ items: L.items.slice(0, 10).map(i => ({ question: i.question, date: i.created_at.slice(0, 10), verdict: i.verdict, chosen: i.chosen, status: i.status, due: i.due, prediction: i.prediction, last_checkin: i.checkins[0] || null })) }).slice(0, 6000); }
      return 'Unknown futures tool.';
    } catch (e) { return 'Futures error: ' + (e.message || e); }
  }
  // Screen awareness: the slide he is looking at, not the whole deck.
  function screen() {
    if (S.stage === 'deck') { const s = S.slides[S.slide], el = $('fx-s' + S.slide); return { label: `Futures presentation, slide ${S.slide} of ${S.slides.length - 1}: ${s.title}`, el }; }
    return { label: 'Futures (' + ({ home: 'ask a decision', clarify: "Freya's questions", building: 'looking across the futures', history: 'history', legacy: 'an earlier future' }[S.stage] || S.stage) + ')', el: $('fx-body') };
  }
  window.freyaFutures = {
    render, tool, startVoice, screen,
    voiceStarted: () => voiceBar(),
    voiceEnded: () => { const v = $('fx-voice'); if (v) { v.hidden = true; delete v.dataset.built; v.innerHTML = ''; } body.classList.remove('fx-live'); const n = $('fx-narr'); if (n) n.textContent = 'Have Freya present'; },
    open: (q, opts) => { if (window.freyaNeuro) freyaNeuro.go('futures'); if (q) S.q = q; if (opts && opts.voice) startVoice(q); else if (q && opts && opts.ask) ask(q); },
    showResult: r => { if (window.freyaNeuro) freyaNeuro.go('futures'); load(r); },
    state: () => S
  };
})();
