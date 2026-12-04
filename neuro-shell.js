// NEURO shell: pages, life spaces, futures, approvals, modes, learning, guest chat, Sleep Focus and screen awareness.
// Builds on app.js (voice session, orb, history), sections.js (growth spaces) and eyes.js (camera). Event IDs are preserved.
(() => {
  const $ = id => document.getElementById(id);
  const body = document.body;
  if (body.classList.contains('mini') || new URLSearchParams(location.search).has('mini')) return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = m => { try { window.toast ? window.toast(m) : console.log(m); } catch (e) {} };
  async function api(q) {
    const r = await fetch('/api/state?' + q, { cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) throw Object.assign(new Error('Unlock NEURO to see this.'), { locked: true });
    if (r.status === 503) throw new Error('Memory is not connected on this deployment.');
    if (!r.ok) throw new Error(j.error || 'Unavailable right now.');
    return j;
  }
  async function act(action, b = {}) {
    const r = await fetch('/api/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...b }) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) throw Object.assign(new Error('Unlock NEURO first.'), { locked: true });
    if (!r.ok) throw new Error(j.error || 'That did not work.');
    return j;
  }
  const fail = (el, e) => { el.innerHTML = `<p class="nx-empty">${esc(e.message || e)}</p>`; };
  const lvl = v => `<i class="nx-chip ${esc(v)}">${esc(v)}</i>`;
  const ukTime = t => new Date(t).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  let prefs = { islamicMode: null, learning: {}, mode: { mode: 'available' } };
  let page = 'home';

  // ---------------- header ----------------
  const now = new Date(), hr = now.getHours();
  $('n-date').textContent = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const U = () => window.freyaUser || null, isOwner = () => !U() || U().owner !== false;
  const greet = () => { $('n-greeting').textContent = (hr < 5 ? 'Still up' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening') + ', ' + ((U() && U().first) || 'Eesah') + '.'; };
  greet();
  window.addEventListener('freya:user', () => { greet(); if (page === 'settings' || page === 'life') setPage(page); });
  const sub = document.querySelector('#n-home .n-muted'); if (sub) sub.textContent = 'Your day, decisions and progress in one place.';
  // One app bar: brand left; salah status, volume and settings right. Existing controls are moved in (their handlers stay).
  const actions = $('nx-actions');
  ['vol', 'sbtn'].forEach(id => { const e = $(id); if (e && actions) actions.insertBefore(e, actions.firstChild); });
  const brand = document.querySelector('.nx-brand'); if (brand) brand.addEventListener('click', e => { e.preventDefault(); setPage('home'); });
  // App prompts (reminders, Google) sit in the Home flow instead of floating over content.
  ['notify', 'gchip'].forEach(id => { const e = $(id); if (e && $('nx-prompts')) $('nx-prompts').appendChild(e); });
  const APPX = window.FreyaAndroid && typeof FreyaAndroid.sleepStart === 'function';
  const native = (fn, ...a) => { try { return window.FreyaAndroid && typeof FreyaAndroid[fn] === 'function' ? FreyaAndroid[fn](...a) : null; } catch (e) { return null; } };

  // ---------------- navigation ----------------
  const root = $('nx-root');
  function go(p) {
    if ((p === 'islamic' || p === 'deen') && prefs.islamicMode) return setPage('deen');
    const spaces = { physical: 'physical', finance: 'finance', mind: 'mind', islamic: 'mind', connect: 'connect', work: 'work' };
    if (spaces[p]) { setPage('life'); return openSpace(spaces[p]); }
    if (p === 'learned') { setPage('vault'); setTimeout(() => openCat('obs'), 50); return; }
    if (p === 'approvals') { setPage('home'); return; }
    setPage(p);
  }
  function setPage(p) {
    if (!['home', 'chat', 'futures', 'las', 'life', 'vault', 'settings', 'deen'].includes(p) || (p === 'deen' && !prefs.islamicMode)) p = 'home';
    page = p; body.dataset.neuroPage = p; closeSheet(true);
    document.querySelectorAll('#n-nav button').forEach(b => b.dataset.page === p ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    $('textbar').hidden = p !== 'chat';
    const m = document.querySelector('main'); if (m) m.scrollTop = 0;
    render();
    screenChanged();
  }
  document.querySelectorAll('#n-nav button').forEach(b => b.addEventListener('click', () => setPage(b.dataset.page)));
  $('n-settings').addEventListener('click', () => setPage('settings'));
  $('nx-voice').addEventListener('click', () => $('orb').click());
  $('nx-text').addEventListener('click', () => { setPage('chat'); setTimeout(() => $('textin').focus(), 50); });

  function render() {
    if (page === 'home') return renderHome();
    if (page === 'chat') return renderChat();
    if (page === 'futures') return window.freyaFutures ? freyaFutures.render(root) : (root.innerHTML = '<p class="nx-empty">Futures is loading…</p>');
    if (page === 'las') return window.freyaLAS ? freyaLAS.render(root) : (root.innerHTML = '<p class="nx-empty">LAS is loading…</p>');
    if (page === 'deen') return window.freyaDeen ? freyaDeen.render(root) : (root.innerHTML = '<p class="nx-empty">Deen is loading…</p>');
    if (page === 'life') return renderLife();
    if (page === 'vault') return renderVault();
    if (page === 'settings') return renderSettings();
  }
  const card = (id, title, extra = '') => `<section class="nx-card" id="${id}"><div class="nx-card-h"><h2>${title}</h2>${extra}</div><div class="nx-card-b"><p class="nx-load">Loading…</p></div></section>`;
  const cb = id => document.querySelector('#' + id + ' .nx-card-b');

  // ---------------- modes ----------------
  const MODES = [
    ['available', 'Available', 'Normal. Freya can reach you.'],
    ['focus', 'Focus', 'Short replies, notifications held (except critical).'],
    ['private', 'Private', 'Freya stands down; no insights on screen.'],
    ['salah', 'Salah', 'Camera-Assisted Record: silent camera, she only watches.'],
    ['standby', 'Standby', 'Quiet and dim; notifications held.'],
    ['sleep', 'Sleep', 'Wind down; notifications held until morning.'],
    ['emergency', 'Emergency', 'Your emergency contacts and support, fast.']
  ];
  function renderModeBar() {
    const m0 = prefs.mode || { mode: 'available' }, m = (window.freyaSalah && freyaSalah.on() && m0.mode === 'available') ? { mode: 'salah', until: null } : m0, cur = MODES.find(x => x[0] === m.mode) || MODES[0];
    body.dataset.mode = m.mode; native('setNeuroMode', m.mode);
    $('nx-modebar').innerHTML = `<button id="nx-mode" class="nx-mode ${esc(m.mode)}" aria-haspopup="dialog"><i></i>${esc(cur[1])}${m.until ? ' · until ' + new Date(m.until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''}</button>`;
    $('nx-mode').onclick = modeSheet;
  }
  function modeSheet() {
    openSheet('Mode', `<div class="nx-modes">${MODES.filter(x => x[0] !== 'salah' || prefs.islamicMode).map(x => `<button data-m="${x[0]}" class="${prefs.mode.mode === x[0] ? 'on' : ''}"><strong>${x[1]}</strong><small>${x[2]}</small></button>`).join('')}</div>`, el => {
      el.querySelectorAll('[data-m]').forEach(b => b.onclick = async () => {
        const m = b.dataset.m;
        if (m === 'salah') { closeSheet(); if (window.freyaEyes) freyaEyes.open({ salah: true }); return; }
        try { const r = await act('neuro_mode', { mode: m }); prefs.mode = { mode: r.mode, until: r.until }; renderModeBar(); closeSheet(); say('Mode · ' + b.querySelector('strong').textContent); if (m === 'emergency') emergencySheet(r.contacts); if (window.freyaContext) freyaContext('He switched NEURO to ' + m + ' mode.'); } catch (e) { say(e.message); }
      });
    });
  }
  function emergencySheet(contacts) {
    const list = (contacts || []).map(c => `<a class="nx-big" href="tel:${esc(String(c.phone || '').replace(/[^\d+]/g, ''))}">Call ${esc(c.name)}<small>${esc(c.relation || '')} · ${esc(c.phone || '')}</small></a>`).join('');
    openSheet('Emergency', `<p class="nx-lead">You're not alone. Pick one.</p><a class="nx-big danger" href="tel:999">Call 999<small>Emergency services (UK)</small></a>${list || '<p class="nx-empty">No emergency contacts saved yet (set them in your plan).</p>'}<a class="nx-big" href="tel:111">NHS 111<small>Urgent medical advice</small></a><a class="nx-big" href="tel:116123">Samaritans 116 123<small>Free, 24/7, to talk</small></a>${prefs.islamicMode ? '<button class="nx-big" id="nx-em-deen">Spiritual support<small>Verified words of comfort and Freya by your side</small></button>' : ''}<button class="nx-big" id="nx-em-talk">Talk to Freya now</button><button class="link" id="nx-em-off">I'm OK · leave emergency mode</button>`, el => {
      const d = el.querySelector('#nx-em-deen'); if (d) d.onclick = () => { closeSheet(); deenSheet(); };
      el.querySelector('#nx-em-talk').onclick = () => { closeSheet(); window.freyaCue && freyaCue('He opened emergency mode and wants to talk. Be calm, warm and practical. Ask what is happening in one short line.'); };
      el.querySelector('#nx-em-off').onclick = async () => { try { const r = await act('neuro_mode', { mode: 'available' }); prefs.mode = { mode: r.mode, until: null }; renderModeBar(); closeSheet(); } catch (e) { say(e.message); } };
    });
  }

  // ---------------- home ----------------
  function renderHome() {
    root.innerHTML = card('nx-approvals', 'Waiting for you') + (isOwner() ? '' : '<section class="nx-card nx-start" id="nx-start" hidden></section>') + card('nx-brief', 'Today', '<span class="nx-live"><i></i>Live</span>') +
      `<section class="nx-card nx-slcard" id="nx-slhome"><div class="nx-card-h"><h2><span aria-hidden="true">☾ </span>Sleep Focus</h2><span class="nx-tag">On this phone</span></div><p class="nx-small" id="nx-slh-t">Freya listens while you sleep and shows you the patterns in the morning.</p><div class="nx-row2"><button id="nx-slh-go">${sleep.on ? 'Open Sleep Focus' : 'Start Sleep Focus'}</button><button class="ghost" id="nx-slh-last" hidden>Last night</button></div></section>` +
      `<section class="nx-card nx-futcta" id="nx-futures"><div class="nx-card-h"><h2>Futures</h2><span class="nx-tag" id="nx-futdue">Freya looks ahead</span></div><p class="nx-small">Facing a decision? Talk it through. Freya looks across the possible futures from your own data and shows you the strongest route on the evidence, and how sure it can be.</p><div class="nx-row2"><button id="nx-fut-talk">Talk it through</button><button class="ghost" id="nx-fut-open">Open Futures</button></div></section>` +
      '';
    $('nx-approvals').hidden = true;
    $('nx-slh-go').onclick = () => sleep.open(); loadSleepHome(); loadApprovals(); loadBrief(); if (!isOwner()) loadStart(); futuresDue(futDue); fetch('/api/futures?view=due', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => j && futuresDue(j.due)).catch(() => {});
    $('nx-fut-talk').onclick = () => { setPage('futures'); window.freyaFutures && freyaFutures.startVoice(''); };
    $('nx-fut-open').onclick = () => setPage('futures');
  }
  async function loadBrief() {
    const el = cb('nx-brief'); if (!el) return;
    try {
      const d = await api('neuro=briefing');
      if (d.private) { el.innerHTML = '<p class="nx-empty">Private mode · your briefing is hidden.</p>'; return; }
      const icon = { deen: '☾', work: '▤', finance: '£', physical: '＋', mind: '◈', assistant: '✓', commit: '◷' };
      // Home is a glance: the top three things, then Life (priorities, commitments, attention) has the rest.
      const rank = { watch: 0, info: 1, good: 2 }; d.items = d.items.slice().sort((a, b) => (rank[a.level] ?? 1) - (rank[b.level] ?? 1)).slice(0, 3); d.links = (d.links || []).slice(0, 1);
      el.innerHTML = (d.items.length ? `<ul class="nx-brief">${d.items.map(i => `<li class="${esc(i.level)}"><b>${icon[i.domain] || '•'}</b><div class="tx">${esc(i.text)}<small>${esc(i.evidence)}</small></div>${whyBtn(i.why, i.text, i.domain === 'commit' ? 'commitment' : 'brief_' + i.domain, i.why && i.why.ref)}</li>`).join('')}</ul>` : '<p class="nx-empty">Nothing to brief yet. Connect your calendar, bank or phone awareness and Freya will join the dots.</p>') +
        (d.links && d.links.length ? `<div class="nx-links"><p class="nx-k">Connected</p>${d.links.map(l => `<p class="nx-wrow"><span class="tx">${esc(l.text)}<small>${esc(l.evidence)}</small></span>${whyBtn(l.why, l.text, 'brief_link')}</p>`).join('')}</div>` : '') +
        `<div class="nx-row2"><button class="ghost" id="nx-brief-life">Open Life</button><button class="link" id="nx-brief-talk">Walk me through it</button></div>`;
      $('nx-brief-life').onclick = () => setPage('life');
      $('nx-brief-talk').onclick = () => window.freyaCue && freyaCue('He asked you to walk him through his day from the briefing on screen: prayers (if relevant), commitments, money, anything at risk, and the one thing that matters most. Keep it short.');
    } catch (e) { fail(el, e); }
  }
  async function loadApprovals() {
    const sec = $('nx-approvals'); if (!sec) return;
    try {
      const d = await api('neuro=actions&status=pending');
      const live = d.actions.filter(a => new Date(a.expires_at) > new Date());
      sec.hidden = !live.length; if (!live.length) return;
      cb('nx-approvals').innerHTML = live.map(a => `<button class="nx-row" data-id="${esc(a.id)}"><strong>${esc(a.label)}</strong><small>${esc(a.kind === 'plan_adjust' ? (a.why || '') : (a.params.to || a.params.to_name || a.params.phone || ''))} · expires ${a.kind === 'plan_adjust' ? new Date(a.expires_at).toLocaleDateString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : new Date(a.expires_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</small></button>`).join('');
      cb('nx-approvals').querySelectorAll('[data-id]').forEach(b => b.onclick = () => { const a = live.find(x => x.id === b.dataset.id); approvalCard({ id: a.id, hash: a.params_hash, kind: a.kind, label: a.label, params: a.params, risk: a.risk, expires_at: a.expires_at, why: a.why }); });
    } catch (e) { sec.hidden = true; }
  }
  async function loadPriorities() {
    const el = cb('nx-prio'); if (!el) return;
    try {
      const d = await api('neuro=daily');
      el.innerHTML = `<div class="nx-goals">${d.goals.map(g => `<div class="nx-goal ${g.done ? 'done' : ''}"><button data-t="${g.id}" aria-label="${g.done ? 'Reopen' : 'Mark done'}">${g.done ? '✓' : '○'}</button><span>${esc(g.title)}</span><button class="x" data-x="${g.id}" aria-label="Remove">✕</button></div>`).join('') || '<p class="nx-empty">No priorities yet. Add up to five.</p>'}</div>` +
        (d.insights.length ? `<div class="nx-links">${d.insights.map(i => `<p class="nx-wrow"><span class="tx">${esc(i.text)}<small>${esc(i.evidence)}</small></span>${whyBtn(i.why, i.text, 'insight')}</p>`).join('')}</div>` : '') +
        `<form id="nx-pf" class="nx-inline"><input maxlength="180" placeholder="Add a priority" aria-label="Add a priority" required><button>Add</button></form>`;
      el.querySelectorAll('[data-t]').forEach(b => b.onclick = async () => { const g = d.goals.find(x => String(x.id) === b.dataset.t); try { await act('neuro_goal', { id: g.id, done: !g.done }); loadPriorities(); } catch (e) { say(e.message); } });
      el.querySelectorAll('[data-x]').forEach(b => b.onclick = async () => { try { await act('neuro_goal', { id: +b.dataset.x, remove: true }); loadPriorities(); } catch (e) { say(e.message); } });
      $('nx-pf').onsubmit = async e => { e.preventDefault(); const i = e.target.querySelector('input'); try { await act('neuro_goal', { title: i.value }); loadPriorities(); } catch (x) { say(x.message); } };
    } catch (e) { fail(el, e); }
  }

  // ---------------- futures ----------------
  async function runFutures(q) {
    q = String(q || '').trim(); const out = $('nx-fout'); if (!out) return;
    if (q.length < 6) { out.innerHTML = '<p class="nx-empty">Tell me the decision in a sentence.</p>'; return; }
    const btn = document.querySelector('#nx-ff button'); btn.disabled = true;
    out.innerHTML = '<div class="nx-thinking"><i></i><p>Looking across possible futures from your own data…</p></div>'; body.classList.add('tooling');
    try { showFutures(await act('neuro_futures', { question: q })); }
    catch (e) { fail(out, e); }
    finally { btn.disabled = false; body.classList.remove('tooling'); }
  }
  async function loadLastFuture() {
    try { const d = await api('neuro=futures'); if (d.runs && d.runs[0] && $('nx-fout') && !$('nx-fout').innerHTML) showFutures({ ...d.runs[0].result, id: d.runs[0].id, chosen: d.runs[0].chosen, old: d.runs[0].created_at }, true); } catch (e) {}
  }
  // Legacy entry (old run_futures results): everything now lives in the Futures section.
  function showFutures(r) { if (r && r.v === 2 && window.freyaFutures) return freyaFutures.showResult(r); setPage('futures'); }
  let futDue = 0;
  function futuresDue(n) { futDue = +n || 0; const t = $('nx-futdue'); if (t) { t.textContent = futDue ? futDue + ' check-in' + (futDue > 1 ? 's' : '') + ' due' : 'Freya looks ahead'; t.classList.toggle('due', !!futDue); } }
  function showFuturesOld(r, quiet) {
    if (!quiet && page !== 'home') setPage('home');
    const out = $('nx-fout'); if (!out) return;
    if (!quiet && $('nx-fq')) $('nx-fq').value = r.question || '';
    const L = { low: 0, medium: 1, high: 2 }, routes = r.routes || [];
    const cells = [...Array(9)].map((_, i) => { const rw = 2 - Math.floor(i / 3), rk = i % 3; const here = routes.map((x, n) => [x, n]).filter(([x]) => L[x.reward] === rw && L[x.risk] === rk); return `<div class="c${rw === 2 && rk === 0 ? ' best' : ''}${rw === 0 && rk === 2 ? ' worst' : ''}">${here.map(([x, n]) => `<b class="${x.name === r.recommended ? 'rec' : ''}" title="${esc(x.name)}">${n + 1}</b>`).join('')}</div>`; }).join('');
    out.innerHTML = `${r.old ? `<p class="nx-k">Last run · ${ukTime(r.old)}</p>` : ''}<p class="nx-fsum"><strong>${routes.length} routes</strong>${r.simulated_futures ? ` · <strong>${Number(r.simulated_futures).toLocaleString('en-GB')}</strong> simulated money futures` : ''}</p>
      <div class="nx-matrix" aria-label="Risk and reward of each route"><span class="ax y">reward ↑</span><div class="g">${cells}</div><span class="ax x">risk →</span></div>
      <div class="nx-routes">${routes.map((x, n) => `<article class="nx-route${x.name === r.recommended ? ' rec' : ''}"><h3><b>${n + 1}</b>${esc(x.name)}${x.name === r.recommended ? '<em>Freya\'s pick</em>' : ''}</h3><p>${esc(x.summary)}</p><p class="nx-chips">risk ${lvl(x.risk)} reward ${lvl(x.reward)} likelihood ${lvl(x.likelihood)}</p>
        ${x.simulation ? `<p class="nx-sim">${x.simulation.runs.toLocaleString('en-GB')} simulated futures over ${x.simulation.months} months: ${Math.round(x.simulation.p_never_below_zero || 0)}% never go below £0${x.simulation.expected_savings != null ? `, expected saved ~£${Math.round(x.simulation.expected_savings).toLocaleString('en-GB')}` : ''}${x.simulation.end_p10 != null ? `, end balance £${Math.round(x.simulation.end_p10).toLocaleString('en-GB')}–£${Math.round(x.simulation.end_p90).toLocaleString('en-GB')}` : ''}.</p>` : ''}
        <details><summary>Supporting Evidence and Assumptions</summary><p><b>Upside:</b> ${esc(x.upside)}</p><p><b>Downside:</b> ${esc(x.downside)}</p>${(x.evidence || []).length ? `<p class="nx-k">From your data</p><ul>${x.evidence.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : '<p class="nx-k">No Observed Data Supports This</p>'}<p class="nx-k">Assumptions</p><ul>${(x.assumptions || []).map(e => `<li>${esc(e)}</li>`).join('')}</ul></details>
        <p class="nx-first">First step: ${esc(x.first_step)}</p>${r.id ? `<button class="ghost sm" data-choose="${esc(x.name)}">${r.chosen === x.name ? '✓ Chosen' : 'Choose this route'}</button>` : ''}</article>`).join('')}</div>
      ${r.why ? `<p class="nx-why"><b>Why:</b> ${esc(r.why)}</p>` : ''}${(r.unknowns || []).length ? `<p class="nx-k">Unknowns</p><ul class="nx-unk">${r.unknowns.map(u => `<li>${esc(u)}</li>`).join('')}</ul>` : ''}${r.would_change ? `<p class="nx-small">Would change my mind: ${esc(r.would_change)}</p>` : ''}<p class="nx-small">${esc(r.disclaimer || '')}</p>`;
    out.querySelectorAll('[data-choose]').forEach(b => b.onclick = async () => { try { await act('neuro_futures_choose', { id: r.id, chosen: b.dataset.choose }); r.chosen = b.dataset.choose; showFutures(r, true); say('Route chosen · Freya will hold you to it'); window.freyaContext && freyaContext('He chose the route "' + b.dataset.choose + '" for: ' + r.question); } catch (e) { say(e.message); } });
    screenChanged();
  }

  // ---------------- approvals ----------------
  function approvalCard(a) {
    const p = a.params || {};
    const plan = a.kind === 'plan_adjust';
    const what = plan ? `<p class="nx-small">${esc(a.why || '')}</p><dl class="nx-dl"><dt>Steps</dt><dd>${esc(String(p.ids || '').split(',').filter(Boolean).length)} overdue</dd><dt>Move by</dt><dd>${esc(p.days || 7)} days</dd></dl>` : a.kind === 'email_send' ? `<dl class="nx-dl"><dt>To</dt><dd>${esc(p.to)}</dd><dt>Subject</dt><dd>${esc(p.subject)}</dd><dt>Message</dt><dd class="pre">${esc(p.body)}</dd></dl>` : `<dl class="nx-dl"><dt>To</dt><dd>${esc(p.to_name || p.phone || 'you choose in ' + (p.channel === 'sms' ? 'Messages' : 'WhatsApp'))}</dd><dt>Via</dt><dd>${p.channel === 'sms' ? 'SMS' : 'WhatsApp'} (you press send)</dd><dt>Message</dt><dd class="pre">${esc(p.text)}</dd></dl>`;
    openSheet('Approve?', `<p class="nx-lead">${esc(a.label)}</p>${what}<p class="nx-small">Risk ${esc(a.risk)} · this exact ${plan ? 'change' : a.kind === 'email_send' ? 'email' : 'message'} only · expires ${new Date(a.expires_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</p><div class="nx-row2"><button class="ghost" id="nx-ap-no">Cancel</button><button id="nx-ap-yes">${plan ? 'Approve & move' : a.kind === 'email_send' ? 'Approve & send' : 'Approve & open ' + (p.channel === 'sms' ? 'Messages' : 'WhatsApp')}</button></div><p class="err" id="nx-ap-err"></p>`, el => {
      el.querySelector('#nx-ap-no').onclick = async () => { try { await act('action_deny', { id: a.id }); } catch (e) {} closeSheet(); window.freyaContext && freyaContext('He cancelled the ' + a.label.toLowerCase() + '. Nothing was sent.'); loadApprovals(); };
      el.querySelector('#nx-ap-yes').onclick = async ev => {
        ev.target.disabled = true;
        try {
          const r = await act('action_approve', { id: a.id, hash: a.hash });
          if (!r.ok) throw new Error(r.error || 'Not approved');
          closeSheet(); loadApprovals();
          if (plan) { say('Moved ' + ((r.result && r.result.moved) || 0) + ' step(s) by ' + ((r.result && r.result.days) || 7) + ' days'); window.freyaContext && freyaContext('He approved moving ' + ((r.result && r.result.moved) || 0) + ' overdue plan steps a week later (executed).'); return; }
          if (r.result && r.result.handoff) { window.freyaContext && freyaContext('He approved the message; WhatsApp/SMS is opening with the text for him to press send.'); location.href = r.result.url; }
          else { say('Sent · ' + (p.subject || 'email')); window.freyaContext && freyaContext('He approved it and the email to ' + p.to + ' was sent (executed).'); }
        } catch (e) { el.querySelector('#nx-ap-err').textContent = e.message; ev.target.disabled = false; }
      };
    });
  }

  // ---------------- chat ----------------
  function renderChat() {
    // Calm by design: the orb, her live state, and three controls. History · Mic · Camera. Text is always below.
    root.innerHTML = `<p class="nx-vstate" id="nx-vstate" role="status" aria-live="polite"><i></i><span>Standby</span></p>
      <section class="nx-ctl" aria-label="Voice controls"><button id="nx-hist" class="nx-side"><b aria-hidden="true">◷</b><span>History</span></button>
      <button id="nx-mic" class="nx-mic" aria-pressed="false" aria-label="Microphone"><svg viewBox="0 0 24 24" aria-hidden="true" class="on"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></svg><svg viewBox="0 0 24 24" aria-hidden="true" class="off"><path d="M15 10V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 4.6 2.5M5.5 11a6.5 6.5 0 0 0 10.4 5.2M18.5 11a6.5 6.5 0 0 1-.6 2.7M12 17.5V21M8.5 21h7M4 4l16 16"/></svg><span>Mute</span></button>
      <button id="nx-cam" class="nx-side"><b aria-hidden="true">◎</b><span>Camera</span></button></section>`;
    $('nx-hist').onclick = () => { if (!$('hist').hidden) $('hist').click(); else say('History appears once you are unlocked.'); };
    $('nx-cam').onclick = () => { if (window.freyaEyes && $('eye')) $('eye').click(); };
    $('nx-mic').onclick = async () => { if (!window.freyaMic) return; const m = await freyaMic.toggle(); say(m ? 'Mic off. Nothing is being heard. Type any time.' : 'Mic on.'); vstate(); };
    if (window.freyaMic) { const b = $('nx-mic'); b.classList.toggle('off', freyaMic.muted()); b.setAttribute('aria-pressed', String(freyaMic.muted())); b.querySelector('span').textContent = freyaMic.muted() ? 'Unmute' : 'Mute'; }
    vstate();
  }
  // Sign-in: passkeys on this account, add one on this device (any provider), and a verified email for new devices/recovery.
  async function secCard() {
    const el = $('n-sec-b'); if (!el || !window.freyaAuth) return;
    let st = {}; try { st = await freyaAuth.status(); } catch (e) {}
    const u = st.user || {}, caps = await freyaAuth.pkCaps();
    el.innerHTML = `<div class="nx-secrow"><span><strong>Passkey</strong><small>${u.passkeys ? u.passkeys + (u.passkeys === 1 ? ' passkey' : ' passkeys') + ' on your account' : 'None yet'}</small></span>${caps.webauthn ? '<button class="ghost" id="n-addpk">Add on this device</button>' : ''}</div>
      ${st.email_ready ? `<div class="nx-secrow"><span><strong>Email</strong><small>${u.email ? esc(u.email) + ' · verified' : 'Add one to sign in on new devices and to recover your account'}</small></span>${u.email ? '' : '<button class="ghost" id="n-addem">Add email</button>'}</div><div id="n-emf" hidden><div class="nx-emrow"><input id="n-em" type="email" autocomplete="email" placeholder="you@example.com" aria-label="Email"><button id="n-emgo">Send code</button></div><div class="nx-emrow" id="n-emc" hidden><input id="n-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit code" aria-label="Code"><button id="n-emok">Verify</button></div></div>` : ''}
      <p class="nx-small" id="n-sec-s"></p>`;
    const msg = t => { $('n-sec-s').textContent = t; };
    if ($('n-addpk')) $('n-addpk').onclick = async e => { e.target.disabled = true; try { await freyaAuth.addPasskey(); msg('Passkey added. Next time just tap Unlock.'); secCard(); } catch (x) { msg(x.name === 'NotAllowedError' ? 'Cancelled. You can try again any time.' : x.name === 'InvalidStateError' ? 'This device already has a passkey for your account.' : (x.message || 'Could not add a passkey.')); } finally { e.target.disabled = false; } };
    if ($('n-addem')) $('n-addem').onclick = () => { $('n-emf').hidden = false; $('n-addem').hidden = true; $('n-em').focus(); };
    if ($('n-emgo')) $('n-emgo').onclick = async () => { const r = await freyaAuth.emailStart($('n-em').value.trim().toLowerCase()); if (!r.ok) return msg(r.error || 'Could not send the code.'); $('n-emc').hidden = false; $('n-code').focus(); msg('Code sent. Check your inbox (and spam).'); };
    if ($('n-emok')) $('n-emok').onclick = async () => { const r = await freyaAuth.emailVerify($('n-em').value.trim().toLowerCase(), $('n-code').value); if (!r.ok) return msg(r.error || 'That code isn\'t right.'); msg('Email verified.'); setTimeout(secCard, 600); };
  }

  // One honest word for what she is doing right now.
  function vstate() {
    const el = $('nx-vstate'); if (!el) return;
    const st = ($('orb') && $('orb').dataset.state) || 'idle', busy = body.classList.contains('busy');
    const k = st === 'reconnecting' ? 'reconnecting' : st === 'connecting' ? 'connecting' : st === 'speaking' ? 'speaking' : st === 'muted' ? (busy ? 'processing' : 'muted') : st === 'listening' ? (busy ? 'processing' : 'listening') : 'standby';
    el.dataset.k = k; el.querySelector('span').textContent = { reconnecting: 'Reconnecting', connecting: 'Connecting', speaking: 'Speaking', muted: 'Muted', processing: 'Thinking', listening: 'Listening', standby: 'Standby' }[k];
  }
  window.addEventListener('freya-state', vstate);

  // ---------------- life spaces ----------------
  const SPACES = () => [
    ['physical', '＋', 'Physical', 'Trainer · nutrition · recovery'],
    ...(isOwner() ? [['finance', '£', 'Finance', 'Saver · accountant · decisions']] : []),
    ['mind', prefs.islamicMode ? '☾' : '◈', prefs.islamicMode ? 'Mind & Deen' : 'Mind', prefs.islamicMode ? 'Salah · wisdom · wellbeing' : 'Wellbeing · sleep · habits'],
    ['connect', '◎', 'Connect', 'Communication coach'],
    ['work', '▤', 'Work', 'Today · decisions · focus']
  ]; // Vault lives in the bottom bar only (no duplicate tile here)
  // Unified Life: Freya's one read across every area, one accountability list (commitments, Futures steps, LAS
  // reviews), then the spaces. Same data the areas already share; no new dashboard.
  // Life · personal command centre: Freya's short briefing, today's priorities, what needs attention, what's coming up,
  // real progress, then conversation. Ranked on the server from evidence, urgency and goals (no AI call to render).
  function renderLife() {
    root.innerHTML = `<section class="lf-read" aria-live="polite"><p class="nx-fp-k"><i aria-hidden="true"></i>Freya · today</p><p class="lf-brief" id="lf-brief"><span class="nx-shimmer">Looking across your life…</span></p>
        <div class="lf-cta"><button id="lf-talk">Talk it through</button><button class="ghost" id="lf-plan">Plan my day</button></div>
        <details class="lf-x" id="lf-xa"><summary>Across your life</summary><div id="lf-areas"></div></details></section>
      <section class="lf-sec" id="lf-prio"><div class="lf-h"><h3>Today's priorities</h3><span class="nx-tag" id="lf-prio-n"></span></div><div id="lf-prio-l"><p class="nx-load">Loading…</p></div></section>
      <section class="lf-sec" id="lf-att" hidden><div class="lf-h"><h3>Needs attention</h3></div><div id="lf-att-l"></div></section>
      <section class="lf-sec nx-card" id="nx-commit"><div class="lf-h"><h3>Coming up</h3><span class="nx-tag" id="nx-cmtag">Freya keeps track</span></div><div class="nx-card-b"></div></section>
      <section class="lf-sec" id="lf-prog" hidden><div class="lf-h"><h3>Progress</h3><button class="link sm" id="lf-prog-v">More in Vault</button></div><div id="lf-prog-l"></div></section>
      <section class="lf-sp"><h3 class="lf-h3">Areas</h3><div class="nx-spaces">${SPACES().map(s => `<button data-space="${s[0]}"><i>${s[1]}</i><strong>${esc(s[2])}</strong><small>${esc(s[3])}</small></button>`).join('')}</div></section>`;
    root.querySelectorAll('[data-space]').forEach(b => b.onclick = () => openSpace(b.dataset.space));
    $('lf-talk').onclick = () => window.freyaCue && freyaCue('They opened Life and want to talk it through. Using the command centre on screen (priorities, needs attention, coming up), take the single most important item first, ask one short question about it, and record outcomes with the commitment tools. Keep it short.');
    $('lf-plan').onclick = () => window.freyaCue && freyaCue('They tapped "Plan my day" in Life. Propose a short order for today from the priorities and commitments on screen (most urgent first), one line each, then ask if that works. Never invent items.');
    $('lf-prog-v').onclick = () => setPage('vault');
    loadLife();
  }
  const lfRow = (x, i) => `<li class="lf-it${x.overdue ? ' od' : ''}"><button class="lf-row" aria-expanded="false" aria-controls="lf-m${i}"><span><strong>${esc(x.title)}</strong><small>${esc(x.sub || '')}</small></span><b aria-hidden="true">›</b></button>
    <div class="lf-more" id="lf-m${i}" hidden>${x.why ? `<p class="nx-small">${esc(x.why)}</p>` : ''}<div class="lf-btns">${x.kind === 'commit' ? `<button class="ghost sm" data-cs="${x.id}" data-st="done">Done</button><button class="ghost sm" data-co="${x.id}">Reschedule or reply</button>` : x.kind === 'review' ? `<button class="ghost sm" data-lr="${esc(x.ref)}">Start review</button>` : x.kind === 'future' ? `<button class="ghost sm" data-lf="1">Open Futures</button>` : x.domain ? `<button class="ghost sm" data-la="${esc(x.domain === 'deen' ? 'mind' : x.domain)}">Open ${esc(x.domain)}</button>` : ''}<button class="link sm" data-ask="${esc(x.title)}">Ask Freya</button></div></div></li>`;
  let lfN = 0;
  function bindLf(el) {
    el.querySelectorAll('.lf-row').forEach(b => b.onclick = () => { const m = $(b.getAttribute('aria-controls')), o = m.hidden; m.hidden = !o; b.setAttribute('aria-expanded', String(o)); });
    el.querySelectorAll('[data-cs]').forEach(b => b.onclick = async () => { b.disabled = true; try { await act('commit_update', { id: +b.dataset.cs, status: b.dataset.st }); say('Kept ✓'); loadLife(); } catch (e) { say(e.message); b.disabled = false; } });
    el.querySelectorAll('[data-co]').forEach(b => b.onclick = () => commitSheet(+b.dataset.co));
    el.querySelectorAll('[data-lr]').forEach(b => b.onclick = () => { const [p, l] = b.dataset.lr.split('|'); window.freyaLAS && freyaLAS.openReview(p, l); });
    el.querySelectorAll('[data-lf]').forEach(b => b.onclick = () => setPage('futures'));
    el.querySelectorAll('[data-la]').forEach(b => b.onclick = () => openSpace(b.dataset.la));
    el.querySelectorAll('[data-ask]').forEach(b => b.onclick = () => window.freyaCue && freyaCue(`They asked about "${b.dataset.ask.slice(0, 160)}" from Life. Say in one or two lines why it matters now and the next small step, then ask if they want you to track it.`));
  }
  async function loadLife() {
    try {
      const d = await api('neuro=life'); if (page !== 'life') return;
      const C = d.command || { priorities: [], attention: [], upcoming: [], progress: [], shown: [] };
      $('lf-brief').textContent = d.private ? 'Private mode · your briefing is hidden.' : C.brief;
      const names = Object.fromEntries(SPACES().map(x => [x[0], [x[1], x[2]]]));
      const ar = Object.entries(d.areas || {}).filter(([k]) => names[k]);
      $('lf-areas').innerHTML = ar.length ? `<ul class="lf-areas">${ar.map(([k, v]) => `<li><button data-la="${esc(k)}"><i aria-hidden="true">${esc(names[k][0])}</i><span><strong>${esc(names[k][1])}</strong><small>${esc(v.line || '')}</small></span><b aria-hidden="true">›</b></button></li>`).join('')}</ul>` : '<p class="nx-small">Freya is still getting to know your days. Talk to her and this fills in.</p>';
      $('lf-areas').querySelectorAll('[data-la]').forEach(b => b.onclick = () => openSpace(b.dataset.la));
      // priorities: the ones he set (tick / remove / add, max five) plus anything due today Freya ranked first
      const goals = d.goals || [];
      $('lf-prio-n').textContent = goals.filter(g => !g.done).length + C.priorities.length ? (goals.filter(g => !g.done).length + C.priorities.length) + ' open' : '';
      $('lf-prio-l').innerHTML = `<ul class="lf-list">${goals.map(g => `<li class="lf-goal ${g.done ? 'done' : ''}"><button class="tick" data-t="${g.id}" aria-label="${g.done ? 'Reopen' : 'Mark done'}: ${esc(g.title)}">${g.done ? '✓' : '○'}</button><span>${esc(g.title)}</span><button class="link sm x" data-x="${g.id}" aria-label="Remove ${esc(g.title)}">✕</button></li>`).join('')}${C.priorities.map(x => lfRow(x, ++lfN)).join('')}</ul>${!goals.length && !C.priorities.length ? '<p class="nx-empty">No priorities yet. Add one, or tell Freya what matters today.</p>' : ''}${goals.length < 5 ? '<form id="nx-pf" class="nx-inline"><input maxlength="180" placeholder="Add a priority" aria-label="Add a priority" required><button>Add</button></form>' : ''}`;
      const pl = $('lf-prio-l');
      pl.querySelectorAll('[data-t]').forEach(b => b.onclick = async () => { const g = goals.find(x => String(x.id) === b.dataset.t); try { await act('neuro_goal', { id: g.id, done: !g.done }); loadLife(); } catch (e) { say(e.message); } });
      pl.querySelectorAll('[data-x]').forEach(b => b.onclick = async () => { try { await act('neuro_goal', { id: +b.dataset.x, remove: true }); loadLife(); } catch (e) { say(e.message); } });
      const pf = $('nx-pf'); if (pf) pf.onsubmit = async e => { e.preventDefault(); const i = e.target.querySelector('input'); try { await act('neuro_goal', { title: i.value }); loadLife(); } catch (x) { say(x.message); } };
      bindLf(pl);
      $('lf-att').hidden = !C.attention.length; $('lf-att-l').innerHTML = `<ul class="lf-list">${C.attention.map(x => lfRow(x, ++lfN)).join('')}</ul>`; bindLf($('lf-att-l'));
      commitList(cb('nx-commit'), { exclude: C.shown || [] });
      $('lf-prog').hidden = !C.progress.length; $('lf-prog-l').innerHTML = `<ul class="lf-prog">${C.progress.map(x => `<li><strong>${esc(x.title)}</strong><small>${esc(x.sub)}</small></li>`).join('')}</ul>`;
    } catch (e) { const el = $('lf-brief'); if (el) el.textContent = e.message; const a = $('lf-prio-l'); if (a) a.innerHTML = ''; }
  }
  const openSec = k => { closeSheet(); if (window.freyaSections) freyaSections.open(k); };
  function openSpace(k) {
    const s = SPACES().find(x => x[0] === k); if (!s) return;
    openSheet(s[2], '<p class="nx-load">Loading…</p>', el => ({ physical: spacePhysical, finance: spaceFinance, mind: spaceMind, connect: spaceConnect, work: spaceWork })[k](el));
    sheetKey = k;
  }
  let sheetKey = null;
  function refresh(k) { if (sheetKey === k && !$('nx-sheet').hidden) openSpace(k); }

  async function spacePhysical(el) {
    try {
      const d = await api('neuro=trainer'), p = d.plan, today = new Date().toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 3);
      el.innerHTML = `<p class="nx-lead">Your all-in-one trainer.</p>` + (p ? `<p class="nx-k">${esc(p.goal)}</p><p class="nx-small">${esc(p.level)}</p><div class="nx-week">${(p.week || []).map(w => `<details ${String(w.day).slice(0, 3) === today ? 'open class="today"' : ''}><summary><b>${esc(w.day)}</b> ${esc(w.focus)}${w.minutes ? ` · ${w.minutes} min` : ''}</summary><ul>${(w.exercises || []).map(x => `<li><strong>${esc(x.name)}</strong> ${esc(x.sets)}×${esc(x.reps)}<small>${esc(x.notes)}</small></li>`).join('') || '<li>Rest and recover.</li>'}</ul></details>`).join('')}</div>
        <div class="nx-row2"><button id="nx-wo-done">Session done</button><button class="ghost" id="nx-wo-skip">Skipped</button></div>
        <p class="nx-k">Nutrition</p><ul>${(p.nutrition || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="nx-k">Recovery</p><ul>${(p.recovery || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="nx-small">Next week: ${esc(p.progression)} · ${esc(p.caution)}</p>` : '<p class="nx-empty">No plan yet. Freya builds one from your Body space, metrics and steps.</p>') +
        (d.log.length ? `<p class="nx-k">Recent sessions</p><ul class="nx-log">${d.log.slice(0, 7).map(l => `<li>${esc(l.day)} · ${esc(l.focus)} · ${l.done ? 'done' : 'skipped'}</li>`).join('')}</ul>` : '') +
        `<form id="nx-tp" class="nx-inline"><input maxlength="300" placeholder="Changes (optional)" aria-label="Changes to your plan (optional)"><button>${p ? 'New plan' : 'Build my plan'}</button></form><button class="link" id="nx-body">Open Body space</button>`;
      const todays = p && (p.week || []).find(w => String(w.day).slice(0, 3) === today);
      const log = async done => { try { await act('neuro_trainer_log', { focus: todays ? todays.focus : 'Workout', done }); say(done ? 'Logged · nice work' : 'Logged as skipped'); spacePhysical(el); } catch (e) { say(e.message); } };
      if ($('nx-wo-done')) { $('nx-wo-done').onclick = () => log(true); $('nx-wo-skip').onclick = () => log(false); }
      $('nx-tp').onsubmit = async e => { e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Building…'; body.classList.add('tooling'); try { await act('neuro_trainer_plan', { request: e.target.querySelector('input').value }); spacePhysical(el); } catch (x) { say(x.message); b.disabled = false; b.textContent = 'Try again'; } finally { body.classList.remove('tooling'); } };
      $('nx-body').onclick = () => openSec('body');
    } catch (e) { fail(el, e); }
    planTop(el, 'physical');
    screenChanged();
  }
  async function spaceFinance(el) {
    try {
      const d = await api('neuro=finance'), g = n => '£' + Math.round(n).toLocaleString('en-GB');
      if (!d.connected) { el.innerHTML = '<p class="nx-empty">Your bank is not connected on this deployment. Finance stays read-only either way.</p>' + jib(); return; }
      const pace = d.this_month && d.this_month.usual_spend_to_date ? d.this_month.spent - d.this_month.usual_spend_to_date : null;
      el.innerHTML = `<div class="nx-stats"><div><small>Balance</small><strong>${g(d.balance)}</strong></div><div><small>Spent this month</small><strong>${g(d.this_month.spent)}</strong></div><div><small>Usual net / month</small><strong>${g(d.usual.monthly_net)}</strong></div></div>${pace != null ? `<p class="nx-small">${pace > 0 ? g(pace) + ' ahead of' : g(-pace) + ' under'} your usual pace${d.as_of ? ' · updated ' + ukTime(d.as_of) : ''}</p>` : ''}${d.feed_stale || d.feed_error ? `<p class="nx-small nx-warn">Bank feed: latest transaction ${d.latest_tx ? fmtDay(d.latest_tx) : 'unknown'}${d.feed_error ? ' · ' + esc(d.feed_error.replace(/(\d{4}-\d{2}-\d{2})/, m => fmtDay(m))) : ''}. Spending figures may be incomplete.</p>` : ''}
        ${d.savers && d.savers.levers && d.savers.levers.length ? `<p class="nx-k">Money saver</p><ul class="nx-brief">${d.savers.levers.map(l => `<li class="good"><b>£</b><div>${esc(l.action)}: ~${g(l.monthly_saving)}/month (${g(l.over_period)} over ${d.savers.months} months)<small>from your usual ${g(l.usual_monthly)}/month</small></div></li>`).join('')}</ul>${d.savers.combined ? `<p class="nx-small">All three together, simulated on your real months: +${g(d.savers.combined.expected_savings || 0)} expected.</p>` : ''}` : ''}
        ${d.upcoming.length ? `<p class="nx-k">Coming up</p><ul>${d.upcoming.map(u => `<li>${esc(u.name)} ${g(u.amount)} · ${/^\d{4}-\d{2}-\d{2}$/.test(u.due) ? fmtDay(u.due) : esc(u.due)}</li>`).join('')}</ul>` : ''}
        ${d.subscriptions.length ? `<p class="nx-k">Subscriptions</p><ul>${d.subscriptions.map(s => `<li>${esc(s.name)} ~${g(s.monthly)}/month</li>`).join('')}</ul>` : ''}
        ${d.insights.length ? `<p class="nx-k">Accountant's notes</p><ul>${d.insights.map(i => `<li>${esc(i.text)}</li>`).join('')}</ul>` : ''}
        <div class="nx-row2"><button id="nx-fin-full">Money view</button><button class="ghost" id="nx-fin-fut">Weigh a decision</button></div>${jib()}`;
      $('nx-fin-full').onclick = () => { closeSheet(); if (typeof window.openMoney === 'function') openMoney(); else $('mbtn').click(); };
      $('nx-fin-fut').onclick = () => { go('futures'); };
    } catch (e) { fail(el, e); el.innerHTML += jib(); }
    planTop(el, 'finance');
    screenChanged();
  }
  const jib = () => `<div class="nx-planned"><strong>Jibreel</strong><p>Future fund concept. Planned only: no trading, investing or moving money is built or allowed.</p></div>`;

  // Spiritual Support (replaces Emergency Deen): opens the Deen screen's support view (verified ayat, Freya, people to call).
  function deenSheet() { if (window.freyaDeen && prefs.islamicMode) { go('deen'); setTimeout(() => freyaDeen.open('support'), 30); } }
  async function spaceMind(el) {
    el.innerHTML = (prefs.islamicMode ? `<div class="nx-row2 nx-keep"><button id="nx-salah">Open Deen</button><button class="ghost" id="nx-deen">Spiritual support</button></div>
      <p class="nx-k">Prayer times where you are</p><div id="nx-times"><button class="ghost" id="nx-here">Use my location</button></div>
      <p class="nx-small">Works anywhere in the world. Records are honest: camera-assisted (live camera or masjid photo) or self-reported, and a prayer with no record is never called missed.</p>` : '') +
      `<p class="nx-k">Check in</p><div class="nx-row2"><button class="ghost" id="nx-checkin">Check in now</button><button class="ghost" id="nx-sleep">${sleep.on ? 'Stop Sleep Focus' : 'Sleep Focus'}</button></div>
      <p class="nx-small">Sleep Focus listens only while it's on, with an indicator and Stop. It works out loud sounds and snore-like minutes on your phone${APPX ? ', with the screen off' : ''}, and keeps no audio.</p>
      <button class="link" id="nx-mindsec">Open ${prefs.islamicMode ? 'Mind & Deen' : 'Mind'} space</button>`;
    const S = id => el.querySelector('#' + id);
    if (S('nx-salah')) {
      S('nx-salah').onclick = () => { closeSheet(); window.freyaSalahPanel ? $('sbtn').click() : say('Salah tracker unavailable'); };
      S('nx-deen').onclick = deenSheet;
      S('nx-here').onclick = () => {
        const box = S('nx-times'); box.innerHTML = '<p class="nx-load">Finding you…</p>';
        if (!navigator.geolocation) { box.innerHTML = '<p class="nx-empty">Location is not available on this device.</p>'; return; }
        navigator.geolocation.getCurrentPosition(async pos => {
          try {
            const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
            const d = await api(`neuro=salah_times&lat=${pos.coords.latitude.toFixed(4)}&lng=${pos.coords.longitude.toFixed(4)}&tz=${encodeURIComponent(tz)}`);
            if (!d.ok) throw new Error(d.error);
            const t = d.times; box.innerHTML = `<div class="nx-times">${[['Fajr', t.fajr], ['Sunrise', t.sunrise], ['Dhuhr', t.dhuhr], ['Asr', t.asr], ['Maghrib', t.maghrib], ['Isha', t.isha]].map(x => `<div><small>${x[0]}</small><strong>${esc(x[1])}</strong></div>`).join('')}</div><p class="nx-small">${esc(d.tz)} · ${esc(d.method)}</p>`;
          } catch (e) { fail(box, e); }
        }, () => { box.innerHTML = '<p class="nx-empty">Location permission was declined. You can choose a city in Deen instead.</p>'; }, { timeout: 15000, maximumAge: 6e5 });
      };
    }
    S('nx-checkin').onclick = () => { if (!prefs.learning.checkins && !prefs.learning.conversations) say('Check-in starts. Turn on learning in Settings if you want Freya to remember patterns.'); closeSheet(); window.freyaCheckin && freyaCheckin(); };
    S('nx-sleep').onclick = () => { sleep.on ? sleep.stop() : sleep.open(); };
    S('nx-mindsec').onclick = () => openSec('mind');
    planTop(el, 'mind');
    screenChanged();
  }
  async function spaceConnect(el) {
    let last = null; try { last = (await api('neuro=connect')).last; } catch (e) {}
    el.innerHTML = `<p class="nx-lead">Share a conversation. Freya strips it down to how you communicate, then you practise out loud.</p>
      <form id="nx-cf"><textarea id="nx-ct" rows="6" maxlength="30000" placeholder="Paste a chat, or import a WhatsApp export. Only your messages are judged; the chat isn't stored."></textarea><div class="nx-inline"><input id="nx-cme" maxlength="60" value="Eesah" aria-label="Your name in the chat"><label class="nx-file">Import .txt<input type="file" id="nx-cfile" accept=".txt,text/plain" hidden></label></div><button>Analyse</button></form><div id="nx-cout"></div>
      <p class="nx-k">Speaking practice</p><div class="nx-practice">${['Difficult family talk', 'Asking for my worth', 'Setting a boundary', 'Confident sales call'].map(s => `<button class="ghost" data-pr="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <button class="link" id="nx-consec">Open Connections space</button>`;
    const out = el.querySelector('#nx-cout');
    const show = r => { out.innerHTML = `<p class="nx-k">${r.analysed_at ? 'Analysed ' + ukTime(r.analysed_at) : ''}</p><p>${esc(r.summary)}</p><p class="nx-small">Tone: ${esc(r.tone)} · ${esc(r.confidence)}</p>${(r.strengths || []).length ? `<p class="nx-k">Strengths</p><ul>${r.strengths.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${(r.flaws || []).map(f => `<article class="nx-flaw"><strong>${esc(f.pattern)}</strong><p class="q">"${esc(f.quote)}"</p><p>${esc(f.why)}</p><p class="better">Try: ${esc(f.better)}</p></article>`).join('')}${(r.practice || []).length ? `<div class="nx-practice">${r.practice.map(p => `<button data-pr="${esc(p.title + ': ' + p.brief)}">Practise · ${esc(p.title)}</button>`).join('')}</div>` : ''}`; bindPractice(); screenChanged(); };
    const bindPractice = () => el.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => { closeSheet(); window.freyaStartSpecial && freyaStartSpecial({ mode: 'practice', scenario: b.dataset.pr }); });
    if (last) show(last); bindPractice();
    el.querySelector('#nx-cfile').onchange = async e => { const f = e.target.files[0]; if (f) { el.querySelector('#nx-ct').value = (await f.text()).slice(-30000); } };
    el.querySelector('#nx-cf').onsubmit = async e => { e.preventDefault(); const b = e.target.querySelector('button:last-child'); b.disabled = true; out.innerHTML = '<div class="nx-thinking"><i></i><p>Reading how you communicate…</p></div>'; body.classList.add('tooling'); try { show(await act('neuro_connect', { text: el.querySelector('#nx-ct').value, me: el.querySelector('#nx-cme').value })); el.querySelector('#nx-ct').value = ''; } catch (x) { fail(out, x); } finally { b.disabled = false; body.classList.remove('tooling'); } };
    el.querySelector('#nx-consec').onclick = () => openSec('connections');
    planTop(el, 'connect');
    screenChanged();
  }
  async function spaceWork(el) {
    el.innerHTML = `<p class="nx-lead">Your working day, commitments, decisions and focus.</p><p class="nx-k">Commitments</p><div id="nx-wcm"><p class="nx-load">Loading…</p></div><p class="nx-k">Today</p><div id="nx-wb"><p class="nx-load">Loading…</p></div>
      <p class="nx-k">Actions</p><div class="nx-list">
        <button data-w="focus"><strong>Focus for 90 minutes</strong><small>Notifications held, short replies</small></button>
        <button data-w="fut"><strong>Weigh a work decision</strong><small>Routes scored for risk and reward</small></button>
        <button data-w="email"><strong>Draft an email with Freya</strong><small>Nothing is sent without your approval</small></button>
        <button data-w="sec"><strong>Work &amp; Ambition space</strong><small>Goals, projects and her questions</small></button></div>`;
    el.querySelectorAll('[data-w]').forEach(b => b.onclick = async () => {
      const w = b.dataset.w;
      if (w === 'sec') return openSec('work');
      if (w === 'fut') return go('futures');
      if (w === 'email') { closeSheet(); return window.freyaCue && freyaCue('He wants to draft a work email. Ask who it is to and what it needs to say, then propose it with propose_action so he can approve it.'); }
      if (w === 'focus') { try { const r = await act('neuro_mode', { mode: 'focus', minutes: 90 }); prefs.mode = { mode: r.mode, until: r.until }; renderModeBar(); say('Focus on for 90 minutes'); closeSheet(); } catch (e) { say(e.message); } }
    });
    commitList(el.querySelector('#nx-wcm'), { all: true });
    try { const d = await api('neuro=briefing'); const w = (d.items || []).filter(i => i.domain === 'work'); el.querySelector('#nx-wb').innerHTML = w.length ? `<ul class="nx-brief">${w.map(i => `<li><b>▤</b><div class="tx">${esc(i.text)}<small>${esc(i.evidence)}</small></div>${whyBtn(i.why, i.text, 'brief_work')}</li>`).join('')}</ul>` : '<p class="nx-empty">No work commitments found today. Connect Google (JSE) to see your calendar here.</p>'; } catch (e) { fail(el.querySelector('#nx-wb'), e); }
    planTop(el, 'work');
    screenChanged();
  }


  // ---------------- Freya runs the area: her plan first, manual controls tucked away ----------------
  const MANUAL = { physical: 'Your week, logging and plan changes', finance: 'Full money breakdown', mind: 'Prayer times, Sleep Focus and more', connect: 'Share a chat or practise a scenario', work: 'All commitments and actions' };
  const KEEP = { finance: '.nx-stats', mind: '.nx-wis, .nx-keep' };
  function planTop(el, k) {
    if (!el || el.querySelector(':scope > .nx-fplan')) return;
    const keep = KEEP[k], det = document.createElement('details'); det.className = 'nx-manual';
    det.innerHTML = `<summary><span>${esc(MANUAL[k] || 'Do it yourself')}</span><i aria-hidden="true">›</i></summary>`;
    const box = document.createElement('div'); box.className = 'nx-manual-in'; det.appendChild(box);
    [...el.childNodes].forEach(n => { if (n.nodeType === 1 && n.classList.contains('nx-lead')) return n.remove(); if (keep && n.nodeType === 1 && n.matches(keep)) return; box.appendChild(n); });
    const card = document.createElement('section'); card.className = 'nx-fplan'; card.setAttribute('aria-live', 'polite');
    card.innerHTML = '<p class="nx-fp-k"><i aria-hidden="true"></i>Freya</p><p class="nx-fp-line nx-shimmer">Looking across your day…</p>';
    el.prepend(card); if (box.childNodes.length) el.appendChild(det);
    fillPlan(card, k);
  }
  async function fillPlan(card, k) {
    let d; try { d = await api('neuro=area&k=' + k); } catch (e) { d = null; }
    if (!d || !d.ok) { card.querySelector('.nx-fp-line').textContent = 'Ask me anything about this area.'; card.querySelector('.nx-fp-line').classList.remove('nx-shimmer'); return; }
    const acts = [];
    const btn = (a, i) => { if (!a) return ''; acts[i] = a; return `<button class="nx-fp-act" data-fa="${i}">${esc(a.label)}</button>`; };
    card.innerHTML = `<p class="nx-fp-k"><i aria-hidden="true"></i>Freya${(d.shared_from || []).length ? `<small>using ${esc(d.shared_from.join(' · '))}</small>` : ''}</p><p class="nx-fp-line">${esc(d.line)}</p>
      ${(d.did || []).map(x => `<div class="nx-fp-did"><b aria-hidden="true">✓</b><span>${esc(x.text)}</span>${x.undo ? `<button class="link" data-undo="${esc(x.undo)}">Undo</button>` : ''}</div>`).join('')}
      ${(d.items || []).length ? `<ul class="nx-fp-items">${d.items.slice(0, 5).map((x, i) => `<li class="lv-${esc(x.level || 'info')}"><div class="tx"><span>${esc(x.text)}</span>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}${x.act ? `<div class="a">${btn(x.act, i)}</div>` : ''}</div>${whyBtn(x.why, x.text, 'area_' + k)}</li>`).join('')}</ul>` : ''}
      <button class="nx-fp-talk" data-ft="1">Talk it through with Freya</button>`;
    card.querySelectorAll('[data-fa]').forEach(b => b.onclick = async () => {
      const a = acts[+b.dataset.fa];
      if (a.type === 'cue') { closeSheet(); return window.freyaCue && freyaCue(a.cue); }
      if (a.type === 'practice') { closeSheet(); return window.freyaStartSpecial && freyaStartSpecial({ mode: 'practice', scenario: a.scenario }); }
      if (a.type === 'checkin') { closeSheet(); return window.freyaCheckin && freyaCheckin(); }
      if (a.type === 'routine') { b.disabled = true; try { const r = await act('area_act', { kind: a.kind, params: a.params, why: 'Tapped on Freya\'s ' + k + ' plan' }); say(r.ok ? 'Done · you can undo it' : (r.error || 'Not done')); refresh(k); } catch (e) { say(e.message); b.disabled = false; } }
    });
    card.querySelectorAll('[data-undo]').forEach(b => b.onclick = async () => { try { await act('area_act', { kind: b.dataset.undo, params: {} }); say('Put back'); refresh(k); } catch (e) { say(e.message); } });
    card.querySelector('[data-ft]').onclick = () => { closeSheet(); window.freyaCue && freyaCue(`He opened ${k} and wants you to take it from here. Your plan for it: "${String(d.line).replace(/"/g, "'")}". Items: ${(d.items || []).slice(0, 4).map(x => x.text).join(' | ').replace(/"/g, "'")}. Lead with the single most useful step in one or two sentences, then ask if he wants you to do it.`); };
    screenChanged();
  }

  // ---------------- "Why?" on everything (reasoning, sources with dates, confidence, correct it) ----------------
  const WHY = new Map(); let whyN = 0;
  function whyBtn(w, item, kind, ref) {
    if (!w) return '';
    const k = 'w' + (++whyN); WHY.set(k, { w, item, kind, ref }); if (WHY.size > 400) WHY.delete(WHY.keys().next().value);
    return `<button class="nx-whyb" data-why="${k}" aria-label="Why? ${esc(String(item || '').slice(0, 60))}">Why</button>`;
  }
  const whenOf = t => { const d = new Date(t); return isNaN(d) ? String(t || '') : (/^\d{4}-\d\d-\d\d$/.test(String(t)) ? fmtDay(t) : ukTime(d)); };
  function whySheet(k) {
    const x = WHY.get(k); if (!x) return;
    const w = x.w || {}, src = [].concat(w.sources || []);
    const html = `<p class="nx-k">About</p><p class="nx-lead">${esc(x.item || '')}</p>
      <p class="nx-k">Her reasoning</p><p>${esc(w.reason || 'Read directly from your records.')}</p>
      <p class="nx-k">Supporting Evidence</p>${src.length ? `<ul class="nx-ledger">${src.map(s => `<li><strong>${esc(s.label)}</strong><small>${s.at ? 'as of ' + esc(whenOf(s.at)) : ''}</small></li>`).join('')}</ul>` : '<p class="nx-small">No stored evidence for this item.</p>'}
      <p class="nx-k">Confidence Level</p><p><i class="nx-conf ${esc(w.confidence || 'medium')}">${esc(window.NL ? NL.conf(w.confidence || 'medium') : w.confidence || 'medium' + ' confidence')}</i></p>
      <p class="nx-k">Not right?</p><form class="nx-inline" id="nx-whyf"><input maxlength="600" placeholder="Tell Freya what is wrong" aria-label="Correct it" required><button>Correct it</button></form>
      <p class="nx-small">Your correction is saved to her memory so she gets it right next time.</p>`;
    const back = sheetKey;
    openSheet('Why?', html, el => {
      el.querySelector('#nx-whyf').onsubmit = async e => { e.preventDefault(); const i = e.target.querySelector('input'); try { await act('why_correct', { kind: x.kind || 'item', ref: x.ref != null ? String(x.ref) : null, item: x.item, correction: i.value }); say('Thanks. Freya will remember that.'); closeSheet(); if (back) openSpace(back); else render(); } catch (er) { say(er.message); } };
    });
  }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-why]'); if (!b) return; e.preventDefault(); e.stopPropagation(); whySheet(b.dataset.why); }, true);

  // ---------------- commitments ("I'll send that email on Thursday") ----------------
  function cmRow(c) {
    return `<div class="nx-cm ${c.overdue ? 'over' : ''} ${c.status !== 'open' ? 'closed ' + esc(c.status) : ''}" data-cid="${c.id}">
      <button class="tick" data-cd="${c.id}" aria-label="${c.status === 'open' ? 'Mark done' : 'Reopen'}">${c.status === 'done' ? '✓' : c.status === 'open' ? '○' : '·'}</button>
      <div class="t"><span>${esc(c.what)}</span><small>${c.due_label ? (c.overdue ? 'Overdue · ' : '') + esc(c.due_label) : 'No date'}${c.who ? ' · ' + esc(c.who) : ''}${c.status !== 'open' ? ' · ' + esc(c.status) : ''}</small></div>
      <div class="a">${whyBtn(c.why, c.what, 'commitment', c.id)}<button class="more" data-co="${c.id}" aria-label="Options">⋯</button></div></div>`;
  }
  let cmCache = { open: [], closed: [] };
  async function commitList(el, opts = {}) {
    if (!el) return;
    try {
      const d = await api('neuro=commitments'); cmCache = d;
      const pool = opts.exclude ? d.open.filter(c => !opts.exclude.includes(c.id)) : d.open, open = opts.all ? d.open : pool.slice(0, 5);
      const t = $('nx-cmtag'); if (t && !opts.all) t.textContent = d.counts.overdue ? d.counts.overdue + ' overdue' : d.counts.open ? d.counts.open + ' open' : 'Freya keeps track';
      el.innerHTML = (open.length ? open.map(cmRow).join('') : d.open.length ? '<p class="nx-small">Everything open is listed above.</p>' : `<p class="nx-empty">Nothing tracked yet. Say or type what you'll do ("I'll send that email on Thursday") and Freya keeps track, nudges you before it's due and checks after.</p>`) +
        (opts.all && d.closed.length ? `<p class="nx-k">Recently</p>${d.closed.slice(0, 10).map(cmRow).join('')}` : '') +
        `<form class="nx-inline nx-cmf"><input maxlength="300" placeholder="I'll… e.g. call mum tomorrow" aria-label="Add a commitment" required><button>Track</button></form>` +
        (!opts.all && d.open.length > 5 ? `<button class="link" data-cmall>All ${d.open.length} commitments</button>` : (!opts.all && d.open.length ? '<button class="link" data-cmall>All commitments</button>' : ''));
      el.querySelector('.nx-cmf').onsubmit = async e => { e.preventDefault(); const i = e.target.querySelector('input'); try { const r = await act('commit_add', { text: i.value, source: 'typed' }); say(r.duplicate ? 'Already tracking that' : r.confirm); commitList(el, opts); } catch (x) { say(x.message); } };
      el.querySelectorAll('[data-cd]').forEach(b => b.onclick = async () => { const c = d.open.concat(d.closed).find(x => String(x.id) === b.dataset.cd); try { await act('commit_update', { id: c.id, status: c.status === 'open' ? 'done' : 'open' }); say(c.status === 'open' ? 'Kept ✓' : 'Reopened'); commitList(el, opts); } catch (x) { say(x.message); } });
      el.querySelectorAll('[data-co]').forEach(b => b.onclick = () => commitSheet(+b.dataset.co));
      const all = el.querySelector('[data-cmall]'); if (all) all.onclick = () => go('work');
    } catch (e) { fail(el, e); }
  }
  const loadCommitments = () => commitList(cb('nx-commit'));
  window.addEventListener('freya:commitments', () => { if (page === 'life') loadLife(); if (sheetKey === 'work') refresh('work'); });
  async function commitSheet(id) {
    let c = cmCache.open.concat(cmCache.closed).find(x => x.id === id);
    if (!c) { try { const d = await api('neuro=commitments'); cmCache = d; c = d.open.concat(d.closed).find(x => x.id === id); } catch (e) {} }
    if (!c) { say('That commitment is no longer here.'); return; }
    const due = c.due_label ? (c.overdue ? 'Was due ' : 'Due ') + c.due_label : 'No date yet';
    openSheet('Commitment', `<p class="nx-lead">${esc(c.what)}</p><div class="nx-wrow"><p class="nx-small tx">${esc(due)}${c.who ? ' · ' + esc(c.who) : ''} · ${esc(c.status)}</p>${whyBtn(c.why, c.what, 'commitment', c.id)}</div>${c.quote ? `<p class="nx-small">You said: “${esc(c.quote)}”</p>` : ''}
      <p class="nx-k">${c.due_at && new Date(c.due_at) < new Date() && c.status === 'open' ? 'Did you do it?' : 'Update'}</p>
      <div class="nx-row2"><button data-s="done">Done</button><button class="ghost" data-s="missed">Missed</button><button class="ghost" data-s="dropped">Drop</button></div>
      <form class="nx-inline" id="nx-cmr"><input maxlength="600" placeholder="What happened? Or a new time" aria-label="Reply"><button>Reply</button></form>
      <p class="nx-small" id="nx-cmr-out"></p><button class="link" id="nx-cm-del">Delete</button>`, el => {
      el.querySelectorAll('[data-s]').forEach(b => b.onclick = async () => { try { await act('commit_update', { id, status: b.dataset.s }); say(b.dataset.s === 'done' ? 'Kept ✓' : 'Updated'); closeSheet(); render(); } catch (e) { say(e.message); } });
      el.querySelector('#nx-cmr').onsubmit = async e => { e.preventDefault(); const i = e.target.querySelector('input'); if (!i.value.trim()) return; try { const r = await act('commit_reply', { id, text: i.value }); el.querySelector('#nx-cmr-out').textContent = r.reply || r.error || ''; i.value = ''; if (r.ok) setTimeout(() => { closeSheet(); render(); }, 1400); } catch (x) { say(x.message); } };
      el.querySelector('#nx-cm-del').onclick = async () => { if (!confirm('Delete this commitment?')) return; try { await act('commit_update', { id, remove: true }); closeSheet(); render(); } catch (e) { say(e.message); } };
    });
  }

  // ---------------- low-input start (new accounts): one quick win, no forms ----------------
  async function loadStart() {
    const el = $('nx-start'); if (!el) return;
    try {
      const [ob, cm] = await Promise.all([fetch('/api/onboarding', { cache: 'no-store' }).then(r => r.json()).catch(() => ({})), api('neuro=commitments').catch(() => ({ open: [] }))]);
      const fresh = ob.configured && ob.status !== 'complete';
      const notif = 'Notification' in window && Notification.permission !== 'granted' && $('notify');
      const win = !cm.open.length ? { t: 'Tell Freya one thing you need to do this week', s: 'She tracks it and nudges you. Type it in Commitments below, or just say it.', b: 'Say it', f: () => { window.freyaCue ? freyaCue('They tapped the quick win: ask, in one short line, what is one thing they need to get done this week. When they answer, call track_commitment.') : $('orb').click(); } }
        : notif ? { t: 'Turn on nudges', s: 'So Freya can remind you before things are due. Nothing else, no spam.', b: 'Turn on', f: () => $('notify').click() }
        : { t: 'Two minutes on your week', s: 'Talk it through and Freya picks up what you commit to.', b: 'Talk', f: () => window.freyaCue && freyaCue('They tapped "two minutes on your week". Ask what is coming up this week, one question at a time; track anything they commit to.') };
      if (!fresh && cm.open.length && !notif && (+localStorage.getItem('nx-start-seen') || 0) > 5) { el.hidden = true; return; }
      localStorage.setItem('nx-start-seen', String((+localStorage.getItem('nx-start-seen') || 0) + 1));
      el.hidden = false;
      el.innerHTML = `<div class="nx-card-h"><h2>${fresh ? 'Start in two minutes' : 'One quick win'}</h2><span class="nx-tag">No forms</span></div>` +
        (fresh ? `<p class="nx-small">No long setup. Tap the orb and talk for two minutes, or skip it: Freya learns as you go.</p><div class="nx-row2"><button id="nx-st-talk">Talk to Freya</button><button class="ghost" id="nx-st-skip">Skip, learn as I go</button></div><p class="nx-k">Quick win</p>` : '') +
        `<div class="nx-win"><div><strong>${esc(win.t)}</strong><small>${esc(win.s)}</small></div><button class="ghost sm" id="nx-st-win">${esc(win.b)}</button></div>`;
      $('nx-st-win').onclick = win.f;
      if (fresh) {
        $('nx-st-talk').onclick = () => $('orb').click();
        $('nx-st-skip').onclick = async () => { try { const r = await fetch('/api/onboarding', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'quickstart' }) }); if (!r.ok) throw new Error('That did not work.'); say("You're set. Freya learns as you go."); setTimeout(() => location.reload(), 600); } catch (e) { say(e.message); } };
      }
    } catch (e) { el.hidden = true; }
  }

  // ---------------- weekly review: "Your week with Freya" ----------------
  async function loadReview(rebuild) {
    const el = cb('nx-review'); if (!el) return;
    try {
      const d = rebuild ? await act('review_build') : await api('neuro=review');
      const t = $('nx-rvtag'); if (t) t.textContent = d.week ? d.week.label + (d.week.partial ? ' · so far' : '') : 'Real numbers only';
      const sec = x => `<div class="nx-rvs"><div class="h"><strong>${esc(x.title)}</strong>${whyBtn(x.why, x.title + ' this week', 'review_' + x.key)}</div><div class="nx-rvf">${(x.facts || []).map(f => `<div><b>${esc(String(f.value))}</b><span>${esc(f.label)}</span>${f.sub ? `<small>${esc(f.sub)}</small>` : ''}</div>`).join('')}</div>${(x.items || []).length ? `<ul class="nx-ledger">${x.items.map(i => `<li${i.id ? ` data-rc="${i.id}" role="button" tabindex="0"` : ''}>${esc(i.text)}${i.status ? ` <i class="nx-chip ${esc(i.status === 'open' ? 'pending' : 'denied')}">${esc(i.status === 'open' ? 'overdue' : i.status)}</i>` : ''}</li>`).join('')}</ul>` : ''}</div>`;
      el.innerHTML = `<p class="nx-rvhead">${esc(d.headline)}</p>` + (d.sections || []).map(sec).join('') +
        ((d.learned = d.learned || []).length ? `<p class="nx-k">What Freya learned about you this week</p>${d.learned.map(l => `<div class="nx-obs" data-lk="${esc(l.kind)}" data-lid="${l.id}"><p class="t">${esc(l.text)}</p><div class="nx-row2"><button class="ghost sm" data-ok>That's right</button><button class="ghost sm" data-fix>Correct it</button></div></div>`).join('')}` : '') +
        ((d.focus = d.focus || []).length ? `<p class="nx-k">Focus for next week</p><ol class="nx-focus">${d.focus.map(f => `<li class="nx-wrow"><span class="tx">${esc(f.text)}</span>${whyBtn(f.why, f.text, 'review_focus')}</li>`).join('')}</ol>` : '') +
        ((d.left_out = d.left_out || []).length ? `<p class="nx-small nx-warn">Left out (no real data): ${d.left_out.map(x => esc(x.label) + ' (' + esc(x.reason) + ')').join(', ')}</p>` : '') +
        `<p class="nx-small">${esc(d.note)}</p><div class="nx-row2"><button class="ghost" id="nx-rv-talk">Talk it through</button><button class="ghost" id="nx-rv-new">Refresh</button></div>`;
      el.querySelectorAll('[data-rc]').forEach(li => li.onclick = () => commitSheet(+li.dataset.rc));
      el.querySelectorAll('[data-lid]').forEach(a => {
        a.querySelector('[data-ok]').onclick = async () => { try { await act('why_confirm', { kind: a.dataset.lk, id: +a.dataset.lid, item: a.querySelector('.t').textContent }); a.querySelector('.nx-row2').innerHTML = '<p class="nx-small">Confirmed ✓</p>'; } catch (e) { say(e.message); } };
        a.querySelector('[data-fix]').onclick = () => { const t = a.querySelector('.t').textContent; a.querySelector('.nx-row2').innerHTML = `<form class="nx-inline"><input maxlength="600" placeholder="What's actually true?" aria-label="Correct it" required><button>Save</button></form>`; a.querySelector('form').onsubmit = async e => { e.preventDefault(); try { await act('why_correct', { kind: a.dataset.lk, ref: a.dataset.lid, item: t, correction: a.querySelector('input').value }); a.querySelector('form').outerHTML = '<p class="nx-small">Corrected ✓ Freya will remember.</p>'; } catch (x) { say(x.message); } }; };
      });
      $('nx-rv-new').onclick = () => { el.innerHTML = '<p class="nx-load">Counting your week…</p>'; loadReview(true); };
      $('nx-rv-talk').onclick = () => window.freyaCue && freyaCue('They opened "Your week with Freya". Call weekly_review and walk them through it in under a minute: the real numbers, one thing that went well, one that slipped, and the three focus items. Never add numbers that are not in it.');
    } catch (e) { fail(el, e); }
  }

  // ---------------- vault ----------------
  // Vault · personal intelligence library: compact category cards, one search, filters and expandable records.
  // Nothing is deleted by the redesign; the user can inspect, correct or delete anything Freya learned.
  const VCATS = () => [
    ['know', '◇', 'Knowledge & memories', 'What you told Freya and confirmed facts'],
    ['obs', '◈', 'Observations & patterns', 'What Freya noticed · tentative until you confirm'],
    ['decide', '⑂', 'Decisions & Futures', 'Futures you weighed, chose and archived'],
    ['achieve', '✓', 'Achievements', 'Commitments you kept'],
    ['progress', '↗', 'Progress', 'Your week and trajectory, like for like'],
    ['learn', '▣', 'Learning', 'LAS courses, lessons and reviews'],
    ['docs', '▤', 'Documents', 'Files, receipts and attachments'],
    ...(prefs.islamicMode ? [['deen', '☾', 'Deen', 'Your Deen journey records']] : []),
    ['actions', '⚑', 'Actions Freya took', 'Everything she did outside the app'],
    ['sleep', '◔', 'Sleep Focus', 'Sessions recorded on this phone']
  ];
  const VK = { memory: 'You told Freya', fact: 'Confirmed fact', statement: 'User Statement', observation: 'Observed Data', assumption: 'Unverified Assumption', pattern: 'Inferred Insight' };
  let VL = { cat: null, q: '', f: 'all', n: 25, d: null };
  function renderVault() {
    VL = { cat: null, q: '', f: 'all', n: 25, d: VL.d };
    root.innerHTML = '<section class="nx-fplan nx-fplan-v" id="nx-fpv"><p class="nx-fp-k"><i aria-hidden="true"></i>Freya</p><p class="nx-fp-line nx-shimmer">Reviewing your week…</p></section>' +
      `<div class="vl-top"><input type="search" id="vl-q" placeholder="Search your vault" aria-label="Search your vault" autocomplete="off" enterkeyhint="search"></div>
      <div class="vl-cats" id="vl-cats">${VCATS().map(c => `<button class="vl-cat" data-vc="${c[0]}"><i aria-hidden="true">${c[1]}</i><span><strong>${esc(c[2])}</strong><small>${esc(c[3])}</small></span><b class="vl-n" id="vl-n-${c[0]}"></b></button>`).join('')}</div>
      <div id="vl-view" aria-live="polite"></div>`;
    root.querySelectorAll('[data-vc]').forEach(b => b.onclick = () => openCat(b.dataset.vc));
    let qt = 0; $('vl-q').oninput = e => { clearTimeout(qt); qt = setTimeout(() => { VL.q = e.target.value.trim().toLowerCase(); VL.n = 25; VL.cat ? openCat(VL.cat, true) : searchAll(); }, 160); };
    fillPlan($('nx-fpv'), 'vault'); loadVault();
  }
  async function loadVault() {
    const [m, o, r, f, a, sl] = await Promise.all(['neuro=memories', 'neuro=learned', 'neuro=vault_records', 'neuro=futures', 'neuro=actions', 'neuro=sleep'].map(q => api(q).catch(() => null)));
    if (page !== 'vault') return;
    const obs = (o && o.observations) || [], recs = (r && r.records) || [];
    VL.d = { mem: ((m && m.memories) || []).filter(x => prefs.islamicMode || x.category !== 'deen'), obs, recs, runs: (f && f.runs) || [], acts: (a && a.actions) || [], sleep: (sl && sl.sessions) || [] };
    const D = VL.d, n = { know: D.mem.length + obs.filter(x => ['fact', 'statement'].includes(x.kind)).length, obs: obs.filter(x => !['fact', 'statement'].includes(x.kind)).length, decide: D.runs.length, achieve: recs.filter(x => x.area === 'Commitments').length, learn: recs.filter(x => x.area === 'Learning').length, deen: recs.filter(x => x.area === 'Deen').length, actions: D.acts.length, sleep: D.sleep.length };
    Object.entries(n).forEach(([k, v]) => { const e = $('vl-n-' + k); if (e) e.textContent = v ? String(v) : ''; });
    if (VL.cat) openCat(VL.cat, true); else if (VL.q) searchAll();
  }
  const kindOf = o => o.kind === 'observation' || !o.kind ? (o.confidence === 'low' ? 'assumption' : 'observation') : o.kind;
  const vrec = (x, i) => `<details class="vl-r" data-vi="${i}"><summary><i class="vl-k k-${esc(x.k)}">${esc(x.label)}</i><span class="t">${esc(x.text)}</span><small>${esc(x.when || '')}</small></summary><div class="vl-d">${x.meta || ''}${x.acts || ''}</div></details>`;
  function vItems(cat) {
    const D = VL.d || { mem: [], obs: [], recs: [], runs: [], acts: [] }, out = [];
    if (cat === 'know' || cat === '*') {
      D.mem.forEach(m => out.push({ cat: 'know', k: 'memory', label: VK.memory, text: m.content, when: fmtWhen(m.created_at), meta: `<p class="nx-small">${esc(m.category)} · from ${esc(m.source === 'onboarding' ? 'setup' : m.source === 'correction' ? 'your correction' : 'your conversations')}</p>`, acts: `<div class="nx-row2"><button class="ghost sm" data-me="${m.id}">Correct</button><button class="ghost sm" data-md="${m.id}">Delete</button></div>` }));
    }
    if (cat === 'know' || cat === 'obs' || cat === '*') D.obs.forEach(o => { const k = kindOf(o), know = ['fact', 'statement'].includes(k); if (cat !== '*' && (cat === 'know') !== know) return;
      out.push({ cat: know ? 'know' : 'obs', k, label: VK[k] || 'Observed', text: o.text, when: fmtWhen(o.created_at), meta: `<p class="nx-small">${esc(o.domain || '')} · ${esc(window.NL ? NL.conf(o.confidence || 'low') : o.confidence || 'low' + ' confidence')}${(o.seen || 1) > 1 ? ' · seen ' + o.seen + ' times' : ''}</p>${o.evidence ? `<p class="nx-small">Evidence: ${esc(o.evidence)}</p>` : ''}<p class="nx-small">Source: ${esc(o.source || 'your conversations with Freya')}</p>`, acts: `<div class="nx-row2">${k !== 'fact' ? `<button class="ghost sm" data-ok="${o.id}" data-ok-k="${esc(o.kind || 'observation')}">That's right</button>` : ''}<button class="ghost sm" data-e="${o.id}">Correct</button><button class="ghost sm" data-d="${o.id}">Delete</button></div>` }); });
    const area = { achieve: 'Commitments', learn: 'Learning', deen: 'Deen' };
    D.recs.forEach(r => { const c = Object.keys(area).find(k => area[k] === r.area); if (!c || (cat !== '*' && cat !== c) || (c === 'deen' && !prefs.islamicMode)) return; out.push({ cat: c, k: c, label: r.area === 'Commitments' ? 'Kept' : r.area, text: r.text, when: fmtWhen(r.at), meta: r.next ? `<p class="nx-small">Next review ${esc(fmtWhen(r.next))}</p>` : '' }); });
    if (cat === '*') {
      D.runs.forEach(r => out.push({ cat: 'decide', k: 'decide', label: 'Future', text: r.question, when: fmtWhen(r.created_at), meta: `<p class="nx-small">Pick: ${esc((r.result && r.result.verdict && r.result.verdict.route) || (r.result && r.result.recommended) || '')}${r.chosen ? ' · you chose ' + esc(r.chosen) : ''}</p>` }));
      D.acts.forEach(a => out.push({ cat: 'actions', k: 'actions', label: a.status, text: a.label, when: fmtWhen(a.created_at), meta: a.why ? `<p class="nx-small">${esc(a.why)}</p>` : '' }));
    }
    return out;
  }
  const qMatch = x => !VL.q || (x.text + ' ' + x.label + ' ' + (x.meta || '')).toLowerCase().includes(VL.q);
  function vList(el, items, empty) {
    const all = items.filter(qMatch), list = all.slice(0, VL.n);
    el.innerHTML = list.length ? `<div class="vl-list">${list.map(vrec).join('')}</div>${all.length > VL.n ? `<button class="link" id="vl-more">Show ${Math.min(25, all.length - VL.n)} more of ${all.length - VL.n}</button>` : ''}` : `<p class="nx-empty">${VL.q ? 'Nothing matches “' + esc(VL.q) + '”.' : empty}</p>`;
    const mo = $('vl-more'); if (mo) mo.onclick = () => { VL.n += 25; VL.cat ? openCat(VL.cat, true) : searchAll(); };
    bindVRec(el);
  }
  function bindVRec(el) {
    el.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { if (!confirm('Delete this from what Freya knows?')) return; try { await act('neuro_learned', { id: +b.dataset.d, remove: true }); say('Deleted'); loadVault(); } catch (e) { say(e.message); } });
    el.querySelectorAll('[data-md]').forEach(b => b.onclick = async () => { if (!confirm('Delete this memory? Freya will no longer know it.')) return; try { await act('memory_delete', { id: +b.dataset.md }); say('Deleted'); loadVault(); } catch (e) { say(e.message); } });
    el.querySelectorAll('[data-ok]').forEach(b => b.onclick = async () => { try { await act('why_confirm', { kind: b.dataset.okK, id: +b.dataset.ok, item: b.closest('.vl-r').querySelector('.t').textContent }); b.closest('.nx-row2').insertAdjacentHTML('beforebegin', '<p class="nx-small">Confirmed ✓</p>'); b.remove(); } catch (e) { say(e.message); } });
    const edit = (b, save) => { const r = b.closest('.vl-d'), t = b.closest('.vl-r').querySelector('.t').textContent; r.innerHTML = `<form class="nx-inline"><input maxlength="600" value="${esc(t)}" aria-label="Correct this"><button>Save</button></form>`; r.querySelector('input').focus(); r.querySelector('form').onsubmit = async e => { e.preventDefault(); try { await save(r.querySelector('input').value); say('Saved. Freya will use the corrected version.'); loadVault(); } catch (x) { say(x.message); } }; };
    el.querySelectorAll('[data-e]').forEach(b => b.onclick = () => edit(b, v => act('neuro_learned', { id: +b.dataset.e, text: v })));
    el.querySelectorAll('[data-me]').forEach(b => b.onclick = () => edit(b, v => act('memory_edit', { id: +b.dataset.me, content: v })));
  }
  function searchAll() {
    const v = $('vl-view'), cats = $('vl-cats'); if (!v) return;
    if (!VL.q) { v.innerHTML = ''; cats.hidden = false; return; }
    cats.hidden = true; v.innerHTML = `<div class="vl-head"><button class="link" id="vl-back">‹ Library</button><p class="nx-k">Results for “${esc(VL.q)}”</p></div><div id="vl-res"></div>`;
    $('vl-back').onclick = () => { $('vl-q').value = ''; VL.q = ''; searchAll(); };
    vList($('vl-res'), vItems('*'), '');
  }
  function openCat(k, keep) {
    const c = VCATS().find(x => x[0] === k); if (!c) return;
    if (k === 'docs') return openSec('vault');
    VL.cat = k; if (!keep) { VL.f = 'all'; VL.n = 25; }
    $('vl-cats').hidden = true;
    const v = $('vl-view');
    const chips = k === 'know' ? [['all', 'All'], ['memory', 'You told Freya'], ['fact', 'Confirmed'], ['statement', 'You said']] : k === 'obs' ? [['all', 'All'], ['observation', 'Observed Data'], ['assumption', 'Unverified Assumptions'], ['pattern', 'Inferred Insights']] : null;
    const L = prefs.learning || {};
    v.innerHTML = `<div class="vl-head"><button class="link" id="vl-back">‹ Library</button><h2 class="vl-h">${c[1]} ${esc(c[2])}</h2></div>` +
      (chips ? `<div class="vl-chips" role="group" aria-label="Filter">${chips.map(([f, l]) => `<button class="vl-chip" data-vf="${f}" aria-pressed="${VL.f === f}">${esc(l)}</button>`).join('')}</div>` : '') +
      (k === 'obs' ? `<p class="nx-small">Learning: conversations ${L.conversations ? 'on' : 'off'} · check-ins ${L.checkins ? 'on' : 'off'} · Sleep Focus ${L.sleep ? 'on' : 'off'}. Change in Settings. No raw audio is kept. Patterns stay tentative until you confirm them.</p>` : '') +
      `<div id="vl-body"></div>`;
    $('vl-back').onclick = () => { VL.cat = null; v.innerHTML = ''; $('vl-cats').hidden = false; if (VL.q) searchAll(); };
    v.querySelectorAll('[data-vf]').forEach(b => b.onclick = () => { VL.f = b.dataset.vf; VL.n = 25; openCat(k, true); });
    const body2 = $('vl-body');
    if (['know', 'obs', 'achieve', 'learn', 'deen'].includes(k)) {
      if (!VL.d) { body2.innerHTML = '<p class="nx-load">Loading…</p>'; return; }
      const items = vItems(k).filter(x => VL.f === 'all' || x.k === VL.f);
      vList(body2, items, { know: 'Nothing yet. What you tell Freya, and what you confirm, lives here.', obs: 'Nothing yet. Freya only learns in the windows you allow.', achieve: 'Commitments you keep are filed here.', learn: 'Lessons you complete and review are filed here.', deen: 'Your Deen journey entries appear here.' }[k]);
      if (k === 'learn') body2.insertAdjacentHTML('beforeend', '<button class="ghost nx-wide" id="vl-las">Open LAS</button>'), $('vl-las').onclick = () => setPage('las');
      if (k === 'deen') body2.insertAdjacentHTML('beforeend', '<button class="ghost nx-wide" id="vl-deen">Open Deen</button>'), $('vl-deen').onclick = () => go('deen');
      return;
    }
    if (k === 'progress') { body2.innerHTML = card('nx-review', 'Your week with Freya', '<span class="nx-tag" id="nx-rvtag">Real numbers only</span>') + card('nx-traj', 'Your trajectory'); loadReview(); loadTraj(); return; }
    if (k === 'decide') { body2.innerHTML = card('nx-fhist', 'Futures you weighed'); loadFHist(); return; }
    if (k === 'actions') { body2.innerHTML = card('nx-ledger', 'Action ledger'); loadLedger(); return; }
    if (k === 'sleep') { body2.innerHTML = card('nx-sleepv', 'Sleep Focus'); loadSleep(); return; }
  }
  async function loadRecords() {
    const el = cb('nx-records'); if (!el) return;
    try {
      const d = await api('neuro=vault_records');
      el.innerHTML = d.records.length ? `<ul class="nx-recs">${d.records.slice(0, 10).map(r => `<li><span class="nx-rt ${esc(r.area.toLowerCase())}">${esc(r.area)}</span><p>${esc(r.text)}</p><small>${esc(fmtWhen(r.at))}${r.next ? ' · review ' + esc(fmtWhen(r.next)) : ''}</small></li>`).join('')}</ul>` : '<p class="nx-empty">As you learn, keep commitments and grow, Freya files the record here.</p>';
    } catch (e) { fail(el, e); }
  }
  const fmtWhen = v => { const d = new Date(String(v).length === 10 ? v + 'T12:00:00Z' : v); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short' }); };
  async function loadTraj() {
    const el = cb('nx-traj'); if (!el) return;
    try {
      const d = await api('neuro=trajectory');
      const row = (x, cls) => `<li class="${cls}"><div class="l tx"><strong>${esc(x.label)}</strong><small>${esc(x.evidence)}</small></div><div class="v"><span>${esc(fmtVal(x.before, x.unit))}</span><i aria-hidden="true">→</i><b>${esc(fmtVal(x.now, x.unit))}</b></div><em class="${cls}">${esc(fmtChange(x))}</em>${whyBtn(x.why, x.label, 'trajectory')}</li>`;
      const P = d.period || {};
      el.innerHTML = `<div class="nx-verdict ${d.verdict === 'Moving up' ? 'up' : d.verdict === 'Room to grow' ? 'down' : ''}"><strong>${esc(d.verdict)}</strong><small>${P.now_from ? esc(fmtRange(P.before_from, P.before_to)) + ' vs ' + esc(fmtRange(P.now_from, P.now_to)) : esc(P.now || '')}</small></div>` +
        (d.good.length ? `<p class="nx-k">Progress</p><ul class="nx-traj">${d.good.map(x => row(x, 'good')).join('')}</ul>` : '') +
        (d.bad.length ? `<p class="nx-k">Needs attention</p><ul class="nx-traj">${d.bad.map(x => row(x, 'bad')).join('')}</ul>` : '') +
        (d.steady.length ? `<p class="nx-k">Holding</p><ul class="nx-traj">${d.steady.map(x => row(x, '')).join('')}</ul>` : '') +
        ((d.stale || []).length ? `<p class="nx-small nx-warn">Left out (incomplete, not counted as a fall): ${d.stale.map(x => esc(x.label) + ' (' + esc(String(x.reason).replace(/\d{4}-\d{2}-\d{2}/, m => fmtDay(m))) + ')').join(', ')}</p>` : '') + `<p class="nx-small">${esc(d.note)}</p>`;
    } catch (e) { fail(el, e); }
  }
  const fmtDay = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  function fmtRange(a, b) {
    const A = new Date(a + 'T12:00:00Z'), B = new Date(b + 'T12:00:00Z'), m = d => d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
    return A.getUTCMonth() === B.getUTCMonth() ? `${A.getUTCDate()}–${B.getUTCDate()} ${m(B)}` : `${A.getUTCDate()} ${m(A)} – ${B.getUTCDate()} ${m(B)}`;
  }
  const hm = v => { v = Math.round(+v || 0); return v >= 60 ? `${Math.floor(v / 60)}h ${String(v % 60).padStart(2, '0')}m` : `${v}m`; };
  function fmtVal(v, unit) {
    const n = +v; if (!isFinite(n)) return String(v);
    if (unit === '£/week') return '£' + n.toLocaleString('en-GB', { minimumFractionDigits: n < 100 ? 2 : 0, maximumFractionDigits: n < 100 ? 2 : 0 }) + '/wk';
    if (unit === '%') return Math.round(n) + '%';
    if (/^of \d+$/.test(unit)) return Math.round(n) + '/' + unit.slice(3);
    if (unit === 'steps/day') return Math.round(n).toLocaleString('en-GB') + ' steps';
    if (unit === 'min/day' || unit === 'min/night') return hm(n);
    if (unit === 'h/night') return n.toFixed(1) + 'h';
    return n.toLocaleString('en-GB') + ' ' + unit;
  }
  function fmtChange(x) {
    const b = +x.before, n = +x.now;
    if (isFinite(b) && isFinite(n) && b) { const p = Math.round((n - b) / Math.abs(b) * 100); return (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p) + '%'; }
    return String(x.change || '').replace('-', '−');
  }
  async function loadLearned() {
    const el = cb('nx-learned'); if (!el) return;
    try {
      const d = await api('neuro=learned');
      const L = prefs.learning || {};
      el.innerHTML = `<div class="nx-pills"><span class="${L.conversations ? 'on' : ''}">Conversations ${L.conversations ? 'on' : 'off'}</span><span class="${L.checkins ? 'on' : ''}">Check-ins ${L.checkins ? 'on' : 'off'}</span><span class="${L.sleep ? 'on' : ''}">Sleep Focus ${L.sleep ? 'on' : 'off'}</span></div><p class="nx-small">Change these in Settings. No raw audio is ever kept.</p>` + (d.observations.length ? d.observations.map(o => `<article class="nx-obs" data-id="${o.id}"><p class="nx-kind k-${esc(o.kind || 'observation')}">${esc(({ fact: 'Confirmed Fact', statement: 'User Statement', observation: 'Observed Data', pattern: 'Inferred Insight' })[o.kind] || 'Observed Data')} · ${esc(window.NL ? NL.conf(o.confidence || 'low') : o.confidence || 'low' + ' confidence')}${(o.seen || 1) > 1 ? ' · seen ' + o.seen + ' times' : ''}</p><div class="nx-wrow"><p class="t tx">${esc(o.text)}</p>${whyBtn({ reason: o.evidence ? 'Based on: ' + o.evidence : 'A pattern Freya noticed.', sources: [{ label: o.source || 'your conversations with Freya', at: o.created_at }], confidence: o.confidence }, o.text, 'observation', o.id)}</div><p class="nx-small">${esc(o.domain)} · ${esc(window.NL ? NL.conf(o.confidence) : o.confidence + ' confidence')} · ${ukTime(o.created_at)}</p>${o.evidence ? `<p class="nx-small">Evidence: ${esc(o.evidence)}</p>` : ''}<div class="nx-row2"><button class="ghost sm" data-e="${o.id}">Correct</button><button class="ghost sm" data-d="${o.id}">Delete</button></div></article>`).join('') : '<p class="nx-empty">Nothing yet. Freya only learns in the windows you allow.</p>');
      el.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { try { await act('neuro_learned', { id: +b.dataset.d, remove: true }); loadLearned(); say('Deleted'); } catch (e) { say(e.message); } });
      el.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { const a = b.closest('.nx-obs'), t = a.querySelector('.t'); a.innerHTML = `<form class="nx-inline"><input maxlength="300" value="${esc(t.textContent)}" aria-label="Correct this"><button>Save</button></form>`; a.querySelector('form').onsubmit = async e => { e.preventDefault(); try { await act('neuro_learned', { id: +a.dataset.id, text: a.querySelector('input').value }); loadLearned(); } catch (x) { say(x.message); } }; });
    } catch (e) { fail(el, e); }
  }
  async function loadLedger() {
    const el = cb('nx-ledger'); if (!el) return;
    try { const d = await api('neuro=actions'); el.innerHTML = d.actions.length ? `<ul class="nx-ledger">${d.actions.slice(0, 15).map(a => `<li><strong>${esc(a.label)}</strong> <i class="nx-chip ${esc(a.status)}">${esc(a.status)}</i><small>${ukTime(a.created_at)}${a.why ? ' · ' + esc(a.why) : ''}${a.result && a.result.reason ? ' · ' + esc(a.result.reason) : ''}</small></li>`).join('')}</ul>` : '<p class="nx-empty">No actions yet. Anything Freya does for you outside the app is recorded here.</p>'; }
    catch (e) { fail(el, e); }
  }
  async function loadFHist() {
    const el = cb('nx-fhist'); if (!el) return;
    try { const d = await api('neuro=futures');
      const B = await fetch('/api/futures?view=bank', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
      const arch = B && B.vault && B.vault.length ? `<p class="nx-k3">Archived from your Futures Bank</p><ul class="nx-ledger nx-fl">${B.vault.map(f => `<li><strong>${esc(f.objective)}</strong><small>${esc(f.pathway || '')} · ${esc(({ achieved: 'Completed', abandoned: 'Abandoned', archived: 'Archived' })[f.status] || f.status || '')}${f.progress && f.progress.total ? ' · ' + f.progress.done + '/' + f.progress.total + ' steps done' : ''}</small></li>`).join('')}</ul><p class="nx-k3">Every analysis</p>` : '';
      el.innerHTML = arch + (d.runs.length ? `<ul class="nx-ledger nx-fl">${d.runs.map(r => `<li data-fid="${esc(r.id)}" role="button" tabindex="0"><strong>${esc(r.question)}</strong><small>${ukTime(r.created_at)} · pick: ${esc((r.result.verdict && r.result.verdict.route) || r.result.recommended || '')}${r.chosen ? ' · you chose: ' + esc(r.chosen) : ''}</small></li>`).join('')}</ul><button class="link" id="nx-fh-open">Open Futures</button>` : '<p class="nx-empty">No decisions weighed yet.</p><button class="link" id="nx-fh-open">Open Futures</button>');
    el.querySelectorAll('[data-fid], #nx-fh-open').forEach(li => li.onclick = () => setPage('futures'));
    } catch (e) { fail(el, e); }
  }
  async function loadSleepHome() {
    const t = $('nx-slh-t'), b = $('nx-slh-last'); if (!t) return;
    try { const d = await api('neuro=sleep'), s = d.sessions[0]; if (!s) return; const m = s.summary || {}, e = m.events || {};
      t.textContent = `Last: ${ukTime(s.started_at)} · ${Math.round((m.minutes || 0) / 6) / 10}h · ${m.quiet_pct}% quiet · ${m.snore_like_min || 0} snore-like min${m.events ? ` · ${(e.cough || 0)} coughs · ${(e.talk || 0)} talking` : ''}`;
      b.hidden = false; b.onclick = () => sleep.summary(s); } catch (e) {}
  }
  async function loadSleep() {
    const el = cb('nx-sleepv'); if (!el) return;
    try { const d = await api('neuro=sleep'); el.innerHTML = d.sessions.length ? `<ul class="nx-ledger">${d.sessions.map(s => `<li><strong>${ukTime(s.started_at)} · ${Math.round((s.summary.minutes || 0) / 6) / 10}h</strong><small>${s.summary.loud_events} loud sounds · ${s.summary.snore_like_min} snore-like min · ${s.summary.quiet_pct}% quiet${s.tiredness != null ? ' · tiredness ' + s.tiredness + '/10' : ''}${s.summary.interrupted ? ' · interrupted' : ''}</small><span class="nx-row2"><button class="ghost sm" data-sv="${s.id}">View</button><button class="ghost sm" data-sd="${s.id}">Delete</button></span></li>`).join('')}</ul><p class="nx-small">Session length is not proven sleep; not a medical assessment.</p>` : '<p class="nx-empty">No Sleep Focus sessions yet.</p>'; el.querySelectorAll('[data-sd]').forEach(b => b.onclick = async () => { await act('neuro_sleep_delete', { id: b.dataset.sd }).catch(() => {}); loadSleep(); }); el.querySelectorAll('[data-sv]').forEach(b => b.onclick = () => sleep.summary(d.sessions.find(x => x.id === b.dataset.sv))); }
    catch (e) { fail(el, e); }
  }

  // ---------------- settings ----------------
  function renderSettings() {
    const L = prefs.learning || {};
    const tog = (attrs, title, sub) => `<label class="nx-toggle"><span class="t"><strong>${title}</strong>${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" role="switch" ${attrs}><i aria-hidden="true"></i></label>`;
    root.innerHTML = `<h1 class="nx-title">Settings</h1>
      <section class="nx-card nx-slcard"><div class="nx-card-h"><h2><span aria-hidden="true">☾ </span>Sleep Focus</h2></div><p class="nx-small">Freya listens to your night on this phone and notes snoring, coughs, talking, movement and quiet spells. No audio leaves your phone.</p><button class="nx-wide" id="nx-sl-set">${sleep.on ? 'Open Sleep Focus' : 'Start Sleep Focus'}</button></section>
      <section class="nx-card" id="n-sec"><div class="nx-card-h"><h2>Sign-in</h2></div><div id="n-sec-b"><p class="nx-small">Loading…</p></div></section>
      <section class="nx-card"><div class="nx-card-h"><h2>Heads-ups</h2></div><div class="nx-seg" id="n-nudge" role="radiogroup" aria-label="Heads-ups per day">${[['fewer', 'Fewer', 3], ['normal', 'Normal', 6], ['more', 'More', 10]].map(x => `<button role="radio" data-nl="${x[0]}" aria-checked="${(prefs.nudgeLevel || 'normal') === x[0]}">${x[1]}<small>up to ${x[2]} a day</small></button>`).join('')}</div><p class="nx-small">Freya picks the most important first, never repeats a topic within hours, spaces them out, stays quiet from 22:30 to 07:00 and in Private, Focus, Sleep and Salah. Critical alerts always come through.</p></section>
      <section class="nx-card"><div class="nx-card-h"><h2>Islamic Mode</h2></div>${tog(`id="n-islamic" ${prefs.islamicMode ? 'checked' : ''}`, 'Include deen', 'Salah, Mind &amp; Deen, wisdom and emergency deen')}<p class="nx-small" id="n-islamic-status">${prefs.configured ? 'Saved.' : 'On because you already use deen features.'}</p></section>
      <section class="nx-card"><div class="nx-card-h"><h2>Learning you</h2><span class="nx-tag">Opt-in</span></div>
        ${tog(`data-l="conversations" ${L.conversations ? 'checked' : ''}`, 'Conversations', 'Your own words only')}
        ${tog(`data-l="checkins" ${L.checkins ? 'checked' : ''}`, 'Evening check-in', 'A short reminder at your chosen time')}
        <div class="nx-field"><label for="nx-cit">Check-in time</label><input type="time" id="nx-cit" value="${esc(L.checkin_time || '21:00')}"></div>
        ${tog(`data-l="sleep" ${L.sleep ? 'checked' : ''}`, 'Sleep Focus', 'Only while you start it')}
        <p class="nx-small">No background recording. Freya never keeps raw audio, pauses in Private and Salah, and everything she learns is in Vault, where you can correct or delete it.</p>
        ${APPX ? `<button class="ghost nx-wide" id="nx-listen-setup">Phone listening setup</button><p class="nx-small" id="nx-listen-state"></p>` : ''}</section>
      <section class="nx-card"><div class="nx-card-h"><h2>Guest chat</h2></div><p class="nx-small">Freya answers only you. Let someone talk to her for a few minutes; they get none of your private information.</p><form id="nx-gf" class="nx-inline"><input maxlength="40" placeholder="Their name" id="nx-gn" aria-label="Guest's name"><button>Allow</button></form></section>
      ${isOwner() && U() ? `<section class="nx-card" id="nx-testers"><button class="nx-tmrow" id="nx-tm-open" type="button"><span><strong>Tester Management</strong><small>Invite, suspend, restore or permanently delete tester accounts.</small></span><b aria-hidden="true">›</b></button></section>` : ''}
      <section class="nx-card"><div class="nx-card-h"><h2>What Freya may do</h2><span class="nx-tag">Deny by default</span></div><div id="nx-auth"><p class="nx-load">Loading…</p></div></section>
      <section class="nx-card"><div class="nx-card-h"><h2>Device</h2></div><div class="nx-list">
        ${isOwner() ? `<button id="n-native"><strong>Android settings</strong><small>Wake word, listening and permissions</small></button>` : ''}
        <button id="nx-notif"><strong>Reminders</strong><small>Notifications on this device</small></button>
        <button id="nx-redo" hidden><strong>Redo setup</strong><small>Go through onboarding again</small></button></div></section>`;
    const redo = $('redo'), nr = $('nx-redo'); if (redo && nr) { nr.hidden = redo.hidden; nr.onclick = () => redo.click(); }
    if ($('nx-listen-setup')) {
      $('nx-listen-setup').onclick = () => native('openListeningSetup');
      try { const st = JSON.parse(native('listeningStatus') || '{}'); const miss = [!st.mic && 'microphone', !st.notifications && 'notifications', !st.battery && 'battery: unrestricted'].filter(Boolean); $('nx-listen-state').textContent = miss.length ? 'Still needed on this phone: ' + miss.join(', ') + '.' : 'Phone is ready: microphone, indicator and background all set.'; } catch (e) {}
    }
    $('nx-sl-set').onclick = () => sleep.open();
    // Shorter Settings: Sleep Focus and Islamic Mode stay open; the rest fold into tappable headers.
    root.querySelectorAll(':scope > .nx-card').forEach((c, i) => { if (i < 2) return; const h = c.querySelector('.nx-card-h'); if (!h) return; c.classList.add('nx-coll', 'nx-collapsed'); h.setAttribute('role', 'button'); h.tabIndex = 0; h.setAttribute('aria-expanded', 'false'); const t = () => { const open = c.classList.toggle('nx-collapsed') === false; h.setAttribute('aria-expanded', String(open)); }; h.onclick = e => { if (e.target.closest('input,button,a,select')) return; t(); }; h.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t(); } }; });
    secCard();
    document.querySelectorAll('#n-nudge [data-nl]').forEach(b => b.onclick = async () => { try { await act('nudge_level', { level: b.dataset.nl }); prefs.nudgeLevel = b.dataset.nl; document.querySelectorAll('#n-nudge [data-nl]').forEach(x => x.setAttribute('aria-checked', String(x === b))); } catch (e) { say(e.message); } });
    $('n-islamic').onchange = async e => { const v = e.target.checked; e.target.disabled = true; try { await act('neuro_islamic_mode', { enabled: v }); prefs.islamicMode = v; prefs.configured = true; $('n-islamic-status').textContent = 'Saved.'; body.classList.toggle('no-deen', !v); body.classList.toggle('deen-on', v); } catch (x) { e.target.checked = !v; $('n-islamic-status').textContent = x.message; } finally { e.target.disabled = false; } };
    root.querySelectorAll('[data-l]').forEach(i => i.onchange = async () => { try { const r = await act('neuro_learning', { [i.dataset.l]: i.checked, checkin_time: $('nx-cit').value }); prefs.learning = r.learning; native('setLearning', JSON.stringify(r.learning || {})); say('Saved'); } catch (e) { i.checked = !i.checked; say(e.message); } });
    $('nx-cit').onchange = async () => { try { const r = await act('neuro_learning', { checkin_time: $('nx-cit').value }); prefs.learning = r.learning; native('setLearning', JSON.stringify(r.learning || {})); } catch (e) { say(e.message); } };
    $('nx-gf').onsubmit = e => { e.preventDefault(); confirmGuest($('nx-gn').value || 'a guest', 15); };
    if (isOwner() && U()) testersCard();
    if ($('n-native')) $('n-native').onclick = () => { if (window.FreyaAndroid && FreyaAndroid.openSettings) FreyaAndroid.openSettings(); else say('Available in the Neuro Android app.'); };
    $('nx-notif').onclick = () => { if (!$('notify').hidden) $('notify').click(); else say('Reminders are already set up on this device.'); };
    api('neuro=actions').then(d => { $('nx-auth').innerHTML = `<ul class="nx-auth">${Object.values(d.policy).map(p => `<li><div><strong>${esc(p.label)}</strong>${p.reason ? `<small>${esc(p.reason)}</small>` : ''}</div><i class="nx-status ${esc(p.authority)}">${({ approval: 'Asks first', routine: 'Allowed', never: 'Never', blocked: 'Not built' })[p.authority] || esc(p.authority)}</i></li>`).join('')}</ul>`; }).catch(e => fail($('nx-auth'), e));
  }

  // ---------------- testers (owner only): invite links, accounts, revoke ----------------
  async function authApi(action, b) {
    const r = await fetch('/api/auth/' + action, b ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : { cache: 'no-store' });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'That did not work.'); return j;
  }
  const ukShort = t => new Date(t).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  function showLink(r) {
    const out = $('nx-invout'); if (!out) return;
    out.innerHTML = `<p class="nx-small">Link for <strong>${esc(r.name)}</strong> · works once · until ${esc(ukShort(r.expires_at))} (UK)</p><p class="nx-invlink" id="nx-invl">${esc(r.link)}</p><div class="nx-row2"><button id="nx-invc">Copy link</button>${navigator.share ? '<button class="ghost" id="nx-invs">Share…</button>' : ''}</div><p class="nx-small">Ask them to open it in Safari on their iPhone, create a passkey, then Add to Home Screen.</p>`;
    $('nx-invc').onclick = () => { (navigator.clipboard ? navigator.clipboard.writeText(r.link) : Promise.reject()).then(() => say('Link copied')).catch(() => { const sel = getSelection(), rg = document.createRange(); rg.selectNodeContents($('nx-invl')); sel.removeAllRanges(); sel.addRange(rg); say('Select and copy the link'); }); };
    if ($('nx-invs')) $('nx-invs').onclick = () => navigator.share({ title: 'Neuro invite', text: `Your invite to try Neuro (works once, until ${ukShort(r.expires_at)} UK time):`, url: r.link }).catch(() => {});
  }
  // ---------------- Tester Management (owner only) ----------------
  let tmFilter = 'all', tmSel = new Set();
  async function testersCard() { const o = $('nx-tm-open'); if (o) o.onclick = openTesters; }
  function openTesters() {
    tmSel = new Set();
    openSheet('Tester Management', `<div id="tm-counts" class="tm-counts"></div>
      <div class="tm-filters" role="tablist">${[['all', 'All'], ['active', 'Active'], ['inactive', 'Inactive'], ['suspended', 'Suspended'], ['pending', 'Pending'], ['leftover', 'Leftover Data']].map(([k, l]) => `<button type="button" class="chip${k === tmFilter ? ' on' : ''}" data-tmf="${k}">${l}</button>`).join('')}</div>
      <form id="nx-invf" class="nx-inline"><input maxlength="60" placeholder="Their name" id="nx-invn" aria-label="Tester's name" autocomplete="off"><button>Invite Tester</button></form><div id="nx-invout"></div>
      <div id="nx-users"><p class="nx-load">Loading…</p></div>
      <div id="tm-confirm" class="tm-confirm" hidden></div><div class="tm-bulk"><button type="button" class="danger" id="tm-bulk" disabled>Delete Selected (0)</button></div>`, el => {
      el.querySelectorAll('[data-tmf]').forEach(b => b.onclick = () => { tmFilter = b.dataset.tmf; el.querySelectorAll('[data-tmf]').forEach(x => x.classList.toggle('on', x === b)); listUsers(); });
      const f = $('nx-invf');
      f.onsubmit = async e => { e.preventDefault(); const n = $('nx-invn').value.trim(); if (!n) return say('Add their name'); const b = f.querySelector('button'); b.disabled = true; try { const r = await authApi('invite-create', { name: n }); $('nx-invn').value = ''; showLink(r); listUsers(); } catch (x) { say(x.message); } finally { b.disabled = false; } };
      $('tm-bulk').onclick = () => deleteAccounts([...tmSel]);
      listUsers();
    });
  }
  function deleteAccounts(ids) {
    const box = $('tm-confirm'); if (!ids.length || !box) return;
    box.hidden = false;
    box.innerHTML = `<p><strong>Permanently delete ${ids.length === 1 ? 'this account' : ids.length + ' accounts'}?</strong></p><p class="nx-small">All of its data, files, passkeys, sessions and invitations are removed. This cannot be undone. Type DELETE to confirm.</p><input id="tm-type" autocomplete="off" aria-label="Type DELETE to confirm"><div class="tm-acts"><button type="button" class="ghost" id="tm-no">Cancel</button><button type="button" class="danger" id="tm-yes">Permanently Delete</button></div>`;
    box.scrollIntoView({ block: 'center' });
    $('tm-no').onclick = () => { box.hidden = true; box.innerHTML = ''; };
    $('tm-yes').onclick = async () => {
      if ($('tm-type').value.trim() !== 'DELETE') return say('Type DELETE to confirm');
      $('tm-yes').disabled = true;
      try {
        const r = await authApi('user-delete', { ids, confirm: 'DELETE' });
        const bad = (r.results || []).filter(x => !x.ok);
        say(bad.length ? `${bad.length} not fully deleted: ${bad.map(x => x.error + (x.remaining ? ' (' + Object.keys(x.remaining).join(', ') + ')' : '')).join('; ')}` : `Deleted and verified: ${ids.length} account${ids.length > 1 ? 's' : ''}`);
      } catch (e) { say(e.message); }
      box.hidden = true; box.innerHTML = ''; tmSel = new Set(); listUsers();
    };
  }
  async function listUsers() {
    const el = $('nx-users'); if (!el) return;
    try {
      const d = await authApi('users');
      const wk = Date.now() - 7 * 864e5;
      const people = d.users.filter(u => u.role !== 'owner').map(u => ({ ...u, st: u.status === 'active' ? (u.last_sign_in && new Date(u.last_sign_in) > wk ? 'active' : 'inactive') : u.status === 'deleting' ? 'deleting' : 'suspended' }));
      const pend = d.invites.filter(i => !i.user_id || !people.some(u => u.id === i.user_id && u.passkeys));
      const n = k => people.filter(u => u.st === k).length;
      const c = $('tm-counts'); if (c) c.innerHTML = [['Total Testers', people.length], ['Active', n('active') + n('inactive')], ['Suspended', n('suspended')], ['Pending Invitations', pend.length]].map(([l, v]) => `<div><b>${v}</b><small>${l}</small></div>`).join('');
      const show = people.filter(u => tmFilter === 'all' || (tmFilter === 'leftover' ? u.st !== 'active' && u.st !== 'inactive' && u.leftover_tables : u.st === tmFilter));
      const lab = { active: 'Active', inactive: 'Inactive', suspended: 'Suspended', deleting: 'Deletion Incomplete' };
      const card = u => `<li class="tm-card"><label class="tm-sel"><input type="checkbox" data-sel="${esc(u.id)}"${tmSel.has(u.id) ? ' checked' : ''} aria-label="Select ${esc(u.name)}"></label><div class="tm-main">
        <p class="tm-name"><strong>${esc(u.name)}</strong> <span class="nx-tag">${lab[u.st]}</span></p>
        <small>Joined ${esc(ukShort(u.created_at))} · ${u.last_sign_in ? 'Last active ' + esc(ukShort(u.last_sign_in)) : 'Not signed in yet'}${u.voice_today_min != null ? ` · Voice today ${u.voice_today_min}/${u.voice_cap_min || 30} min` : ''}</small>
        ${u.st !== 'active' && u.st !== 'inactive' && u.leftover_tables ? `<small class="tm-left">Leftover data in ${u.leftover_tables} table${u.leftover_tables > 1 ? 's' : ''}</small>` : ''}
        <div class="tm-acts">${u.st === 'active' || u.st === 'inactive' ? `<button class="ghost" data-newlink="${esc(u.id)}">Generate New Invitation</button><button class="ghost" data-revoke="${esc(u.id)}">Suspend Account</button>` : u.st === 'suspended' ? `<button class="ghost" data-restore="${esc(u.id)}">Restore Account</button>` : ''}<button class="ghost danger" data-del="${esc(u.id)}">Permanently Delete Account</button></div></div></li>`;
      const inv = (tmFilter === 'all' || tmFilter === 'pending') ? pend.map(i => `<li class="tm-card"><div class="tm-main"><p class="tm-name"><strong>${esc(i.name)}</strong> <span class="nx-tag">Pending</span></p><small>Invitation open until ${esc(ukShort(i.expires_at))}</small><div class="tm-acts"><button class="ghost" data-uninvite="${esc(i.id)}">Cancel Invitation</button></div></div></li>`) : [];
      const rows = tmFilter === 'pending' ? [] : show.map(card);
      el.innerHTML = rows.length || inv.length ? `<ul class="nx-users tm-list">${rows.join('')}${inv.join('')}</ul>` : '<p class="nx-small">No testers match this filter.</p>';
      const bulk = () => { const b = $('tm-bulk'); if (b) { b.disabled = !tmSel.size; b.textContent = `Delete Selected (${tmSel.size})`; } }; bulk();
      el.querySelectorAll('[data-sel]').forEach(x => x.onchange = () => { x.checked ? tmSel.add(x.dataset.sel) : tmSel.delete(x.dataset.sel); bulk(); });
      el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => deleteAccounts([b.dataset.del]));
      el.querySelectorAll('[data-revoke]').forEach(b => b.onclick = async () => { if (!confirm('Suspend this account? They are signed out straight away. Their data is kept.')) return; try { await authApi('user-revoke', { id: b.dataset.revoke }); listUsers(); } catch (e) { say(e.message); } });
      el.querySelectorAll('[data-restore]').forEach(b => b.onclick = async () => { try { await authApi('user-restore', { id: b.dataset.restore }); listUsers(); } catch (e) { say(e.message); } });
      el.querySelectorAll('[data-uninvite]').forEach(b => b.onclick = async () => { try { await authApi('invite-revoke', { id: b.dataset.uninvite }); listUsers(); } catch (e) { say(e.message); } });
      el.querySelectorAll('[data-newlink]').forEach(b => b.onclick = async () => { try { showLink(await authApi('invite-create', { user_id: b.dataset.newlink })); listUsers(); } catch (e) { say(e.message); } });
    } catch (e) { fail(el, e); }
  }

  // ---------------- guest chat ----------------
  function confirmGuest(name, minutes) {
    name = String(name || 'a guest').slice(0, 40); minutes = Math.max(5, Math.min(60, +minutes || 15));
    openSheet('Guest chat', `<p class="nx-lead">Let ${esc(name)} talk to Freya for ${minutes} minutes?</p><p class="nx-small">They won't hear anything about your life, money, schedule, messages or memories, and Freya takes no actions. Your current chat ends.</p><div class="nx-row2"><button class="ghost" id="nx-g-no">Not now</button><button id="nx-g-yes">Allow</button></div>`, el => {
      el.querySelector('#nx-g-no').onclick = () => { closeSheet(); window.freyaContext && freyaContext('He declined the guest chat.'); };
      el.querySelector('#nx-g-yes').onclick = async () => { try { const r = await act('neuro_guest', { on: true, name, minutes }); closeSheet(); $('nx-guest-t').textContent = 'Guest chat · ' + r.guest.name + ' · nothing private'; $('nx-guestbar').hidden = false; window.freyaStartSpecial && freyaStartSpecial({ mode: 'guest' }); } catch (e) { say(e.message); } };
    });
  }
  $('nx-guest-end').onclick = async () => { await act('neuro_guest', { on: false }).catch(() => {}); $('nx-guestbar').hidden = true; if (window.freyaIsActive && freyaIsActive()) $('orb').click(); };
  function specialEnded() { if (!$('nx-guestbar').hidden) { $('nx-guestbar').hidden = true; act('neuro_guest', { on: false }).catch(() => {}); } }

  // ---------------- Sleep Focus (on-device, derived only; optional clips stay on this phone) ----------------
  const KINDN = { loud: 'Loud sounds', snore: 'Snore-like', cough: 'Coughs / bursts', talk: 'Talking-like', move: 'Movement / rustle' };
  const clipDb = () => new Promise((ok, no) => { const r = indexedDB.open('neuro-sleep', 1); r.onupgradeneeded = () => r.result.createObjectStore('clips', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const clips = {
    async all() { try { const d = await clipDb(); return await new Promise(ok => { const q = d.transaction('clips').objectStore('clips').getAll(); q.onsuccess = () => ok(q.result || []); q.onerror = () => ok([]); }); } catch (e) { return []; } },
    async put(c) { try { const d = await clipDb(); d.transaction('clips', 'readwrite').objectStore('clips').put(c); } catch (e) {} },
    async del(id) { try { const d = await clipDb(); const st = d.transaction('clips', 'readwrite').objectStore('clips'); id == null ? st.clear() : st.delete(id); } catch (e) {} }
  };
  const clk = t => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });
  const sleep = {
    on: false,
    // Entry point for every Sleep Focus button: a one-line privacy notice, then start.
    open() {
      if (this.on) return this.showFs();
      if (window.freyaIsActive && freyaIsActive()) { say('End your chat with Freya first.'); return; }
      openSheet('Sleep Focus', `<p class="nx-lead">Freya listens through the night on this phone and notes sound patterns: snoring, coughs, talking, movement and quiet spells.</p>
        <p class="nx-small nx-privacy">Privacy: sound is analysed on this phone only. Nothing is sent to Freya's AI and no audio leaves your phone; only counts and times are saved, and you can delete any night.</p>
        ${APPX ? '' : `<label class="nx-toggle"><span class="t"><strong>Keep short clips</strong><small>Up to 20 clips of 8 seconds after loud moments, kept on this phone only</small></span><input type="checkbox" role="switch" id="nx-sl-clips"><i aria-hidden="true"></i></label>
        <p class="nx-small">Keep Neuro open with the screen on and your phone plugged in. ${/iPhone|iPad/.test(navigator.userAgent) ? 'On iPhone, locking the screen or leaving the app stops the microphone.' : 'Locking the screen or leaving the app may stop listening.'}</p>`}
        <button id="nx-sl-go" class="nx-wide">Start Sleep Focus</button>`, el => el.querySelector('#nx-sl-go').onclick = async () => {
        const keep = !!(el.querySelector('#nx-sl-clips') || {}).checked; closeSheet();
        if (!prefs.learning.sleep) { try { const r = await act('neuro_learning', { sleep: true }); prefs.learning = r.learning; native('setLearning', JSON.stringify(r.learning || {})); } catch (e) { return say(e.message); } }
        this.start(keep);
      });
    },
    async start(keepClips) {
      if (window.freyaSalah && freyaSalah.on()) return;
      if (APPX) {
        // Android app: the phone's own microphone service does the listening, so it carries on with the screen off.
        let r = {}; try { r = JSON.parse(native('sleepStart') || '{}'); } catch (e) {}
        if (!r.ok) { say(r.error || 'Sleep Focus could not start.'); return; }
        Object.assign(this, { on: true, nativeOn: true, started: new Date(r.started_at || Date.now()) });
        this.showIndicator(); this.showFs(); say('Sleep Focus on. You can lock your phone; tap Stop in the notification when you wake.');
        return;
      }
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      } catch (e) { say('Microphone permission is needed for Sleep Focus.'); return; }
      this.ctx = new (window.AudioContext || window.webkitAudioContext)(); try { await this.ctx.resume(); } catch (e) {}
      const src = this.ctx.createMediaStreamSource(this.stream); this.an = this.ctx.createAnalyser(); this.an.fftSize = 2048; src.connect(this.an);
      const buf = new Float32Array(this.an.fftSize), fq = new Float32Array(this.an.frequencyBinCount), hz = this.ctx.sampleRate / this.an.fftSize;
      Object.assign(this, { on: true, started: new Date(), samples: 0, quiet: 0, hist: [], interrupted: false, keepClips: !!keepClips && !!window.MediaRecorder, clipN: 0, lastClip: 0,
        ev: { loud: 0, snore: 0, cough: 0, talk: 0, move: 0 }, buckets: {}, top: [], seg: null, snoreStarts: [], snoreMin: 0 });
      try { this.lock = await navigator.wakeLock.request('screen'); } catch (e) { this.lock = null; }
      this.timer = setInterval(() => {
        this.an.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        const rms = Math.sqrt(s / buf.length), t = Date.now(); this.samples++;
        this.hist.push(rms); if (this.hist.length > 480) this.hist.shift();
        const base = Math.max([...this.hist].sort((a, b) => a - b)[Math.floor(this.hist.length * 0.2)] || rms, 1e-4);
        const active = this.samples > 20 && rms > Math.max(base * 2.5, 0.006);
        if (!active) this.quiet++;
        if (active) {
          this.an.getFloatFrequencyData(fq); let num = 0, den = 0; for (let i = 2; i < fq.length; i++) { const m = Math.pow(10, fq[i] / 20); num += m * i * hz; den += m; }
          const c = den ? num / den : 0;
          if (!this.seg) this.seg = { t0: t, peak: 0, cs: 0, n: 0, off: 0 };
          Object.assign(this.seg, { peak: Math.max(this.seg.peak, rms), cs: this.seg.cs + c, n: this.seg.n + 1, off: 0 });
        } else if (this.seg && ++this.seg.off >= 2) { this.endSeg(base, t); }
        if (this.samples % 240 === 0) { // each minute: regular snore-like rhythm (2-8 s apart, steady)
          const st = this.snoreStarts.filter(x => t - x < 60e3); this.snoreStarts = st;
          const iv = st.slice(1).map((b, i) => (b - st[i]) / 1000), m = iv.reduce((a, b) => a + b, 0) / (iv.length || 1), sd = Math.sqrt(iv.reduce((a, b) => a + (b - m) * (b - m), 0) / (iv.length || 1));
          if (iv.length >= 4 && m >= 2 && m <= 8 && sd < 2) this.snoreMin++;
        }
        if (this.samples % 4 === 0) this.tickFs();
        if ((window.freyaSalah && freyaSalah.on()) || body.dataset.mode === 'private') this.stop(true);
      }, 250);
      this.showIndicator(); this.showFs();
    },
    // One sound event ended: best-guess type from length, loudness and pitch (no audio kept, nothing uploaded).
    endSeg(base, t) {
      const g = this.seg; this.seg = null; const dur = (t - g.t0) / 1000, c = g.cs / g.n;
      const kind = g.peak >= Math.max(base * 10, 0.08) ? 'loud' : dur < 0.75 ? (g.peak > base * 5 ? 'cough' : 'move') : (c < 600 && dur <= 4) ? 'snore' : (c >= 600 && c <= 3500 && dur >= 1) ? 'talk' : 'move';
      this.ev[kind]++; if (kind === 'snore') this.snoreStarts.push(g.t0);
      const b = new Date(Math.floor(g.t0 / 9e5) * 9e5).toISOString(); (this.buckets[b] = this.buckets[b] || { at: b, loud: 0, snore: 0, cough: 0, talk: 0, move: 0 })[kind]++;
      const db = Math.round(20 * Math.log10(g.peak / base)); this.top.push({ at: new Date(g.t0).toISOString(), kind, db }); this.top.sort((x, y) => y.db - x.db); this.top.length = Math.min(this.top.length, 5);
      if (this.keepClips && this.clipN < 20 && t - this.lastClip > 120e3 && kind !== 'move') this.clip(kind, g.t0);
    },
    clip(kind, at) {
      try {
        const rec = new MediaRecorder(this.stream), parts = []; this.lastClip = Date.now(); this.clipN++;
        rec.ondataavailable = e => e.data.size && parts.push(e.data);
        rec.onstop = () => parts.length && clips.put({ id: at + '-' + kind, at: new Date(at).toISOString(), kind, session: this.started.toISOString(), blob: new Blob(parts, { type: rec.mimeType }) });
        rec.start(); setTimeout(() => { try { rec.stop(); } catch (e) {} }, 8000);
      } catch (e) {}
    },
    showIndicator() { $('nx-listen-t').textContent = 'Sleep Focus · listening, no audio leaves this phone'; $('nx-listen').hidden = false; },
    showFs() {
      let f = $('nx-sleepfs'); if (!f) { f = document.createElement('div'); f.id = 'nx-sleepfs'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-label', 'Sleep Focus');
        f.innerHTML = `<div class="c" id="nx-sfs-clock"></div><p class="s" id="nx-sfs-s">Listening · no audio leaves this phone</p><p class="n" id="nx-sfs-n"></p><button id="nx-sfs-stop">Stop · I'm awake</button><button class="link" id="nx-sfs-hide">Back to Neuro</button>`;
        document.body.appendChild(f); $('nx-sfs-stop').onclick = () => this.stop(); $('nx-sfs-hide').onclick = () => { f.hidden = true; }; }
      f.hidden = false; this.tickFs();
    },
    tickFs() {
      const c = $('nx-sfs-clock'); if (!c) return; c.textContent = clk(Date.now());
      const mins = Math.round((Date.now() - (this.started || Date.now())) / 6e4);
      $('nx-sfs-n').textContent = this.ev ? `${Math.floor(mins / 60)}h ${mins % 60}m · ${Object.values(this.ev).reduce((a, b) => a + b, 0)} sounds noted` : `${Math.floor(mins / 60)}h ${mins % 60}m`;
    },
    hideFs() { const f = $('nx-sleepfs'); if (f) f.hidden = true; },
    resumeNative() {
      if (!APPX) return;
      try { const st = JSON.parse(native('listeningStatus') || '{}'); if (st.active && !this.on) { Object.assign(this, { on: true, nativeOn: true, started: new Date(st.started_at) }); this.showIndicator(); } if (!st.active && this.on && this.nativeOn) { this.on = false; $('nx-listen').hidden = true; this.hideFs(); } } catch (e) {}
      const pend = native('sleepPending'); if (pend && !this.on) { try { const r = JSON.parse(pend); this.morning(new Date(r.started_at), new Date(r.ended_at), r.summary, () => native('sleepClear')); } catch (e) { native('sleepClear'); } }
    },
    morning(started, ended, summary, done) {
      openSheet('Good morning', `<p class="nx-lead">How tired do you feel?</p><p class="nx-small">0 is fresh, 10 is exhausted.</p><div class="nx-scale">${[...Array(11)].map((_, i) => `<button data-t="${i}">${i}</button>`).join('')}</div><button class="link" data-t="">Skip</button>`, el => el.querySelectorAll('[data-t]').forEach(b => b.onclick = async () => { closeSheet(); try { const r = await act('neuro_sleep', { started_at: started.toISOString(), ended_at: ended.toISOString(), summary, tiredness: b.dataset.t === '' ? null : +b.dataset.t }); done && done(); this.summary({ started_at: started.toISOString(), ended_at: ended.toISOString(), summary: r.summary || summary, tiredness: b.dataset.t === '' ? null : +b.dataset.t }); loadSleepHome(); } catch (e) { say(e.message); } }));
    },
    // Morning summary / history view for one night.
    async summary(s) {
      const m = s.summary || {}, e = m.events || {}, tl = m.timeline || [], max = Math.max(1, ...tl.map(b => b.loud + b.snore + b.cough + b.talk + b.move));
      const mine = (await clips.all()).filter(c => c.session && Math.abs(new Date(c.session) - new Date(s.started_at)) < 120e3);
      const why = { reason: 'Counted on your phone from sound level, length and pitch. Types are best guesses; sound cannot show sleep stages, apnoea or who made a noise.', sources: [{ label: APPX ? 'Neuro app microphone service' : 'this phone\'s microphone (Sleep Focus)', at: s.ended_at }], confidence: 'low' };
      openSheet('Your night', `<p class="nx-lead">${clk(s.started_at)} to ${clk(s.ended_at)} · ${Math.round((m.minutes || 0) / 6) / 10}h · ${m.quiet_pct}% quiet</p>
        <div class="nx-wrow"><p class="nx-small tx">${s.tiredness != null ? 'Tiredness ' + s.tiredness + '/10 · ' : ''}${m.snore_like_min || 0} snore-like minutes${m.interrupted ? ' · interrupted (screen locked or app left)' : ''}</p>${whyBtn(why, 'Your night', 'sleep')}</div>
        ${m.events ? `<div class="nx-rvf">${Object.keys(KINDN).map(k => `<div><b>${e[k] || 0}</b><span>${KINDN[k]}</span></div>`).join('')}</div>` : `<p class="nx-small">${m.loud_events || 0} loud sounds.</p>`}
        ${tl.length ? `<p class="nx-k">Through the night</p><div class="nx-sltl" aria-label="Sounds per 15 minutes">${tl.map(b => { const n = b.loud + b.snore + b.cough + b.talk + b.move; return `<i style="height:${Math.max(4, Math.round(n / max * 48))}px" title="${clk(b.at)}: ${n}"></i>`; }).join('')}</div><p class="nx-small">${clk(tl[0].at)} → ${clk(tl[tl.length - 1].at)}, sounds per 15 minutes</p>` : ''}
        ${(m.loudest || []).length ? `<p class="nx-k">Loudest moments</p><ul class="nx-ledger">${m.loudest.map(x => `<li><strong>${clk(x.at)} · ${esc(KINDN[x.kind] || x.kind)}</strong><small>${x.db} dB above the room</small></li>`).join('')}</ul>` : ''}
        ${mine.length ? `<p class="nx-k">Clips on this phone</p>${mine.map(c => `<div class="nx-wrow"><audio class="tx" controls preload="none" src="${URL.createObjectURL(c.blob)}"></audio><button class="ghost sm" data-cd="${esc(c.id)}">Delete</button></div><small class="nx-small">${clk(c.at)} · ${esc(KINDN[c.kind] || c.kind)}</small>`).join('')}` : ''}
        <p class="nx-small">Not a medical assessment. Ask Freya "how did I sleep?" for a read on it.</p>
        ${s.id ? `<button class="ghost danger nx-wide" id="nx-sl-del">Delete this night</button>` : ''}`, el => {
        el.querySelectorAll('[data-cd]').forEach(b => b.onclick = async () => { await clips.del(b.dataset.cd); b.closest('.nx-wrow').remove(); say('Clip deleted'); });
        const d = el.querySelector('#nx-sl-del'); if (d) d.onclick = async () => { await act('neuro_sleep_delete', { id: s.id }).catch(() => {}); for (const c of mine) await clips.del(c.id); closeSheet(); say('Night deleted'); loadSleep(); loadSleepHome(); };
      });
    },
    async stop(auto) {
      if (!this.on) return; this.on = false; clearInterval(this.timer); this.hideFs();
      if (this.nativeOn) {
        this.nativeOn = false; $('nx-listen').hidden = true;
        let r = {}; try { r = JSON.parse(native('sleepStop') || '{}'); } catch (e) {}
        if (!r.saved) { say('Sleep Focus stopped (under 10 minutes, nothing saved).'); return; }
        return this.morning(new Date(r.started_at), new Date(r.ended_at), r.summary, () => native('sleepClear'));
      }
      if (this.seg) this.endSeg(Math.max([...this.hist].sort((a, b) => a - b)[Math.floor(this.hist.length * 0.2)] || 1e-4, 1e-4), Date.now());
      try { this.stream.getTracks().forEach(t => t.stop()); this.ctx.close(); } catch (e) {}
      try { this.lock && this.lock.release(); } catch (e) {}
      $('nx-listen').hidden = true;
      const ended = new Date(), minutes = (ended - this.started) / 6e4;
      const summary = { loud_events: this.ev.loud, snore_like_min: this.snoreMin, quiet_pct: this.samples ? Math.round(this.quiet / this.samples * 100) : 0, interrupted: this.interrupted || !!auto,
        events: this.ev, timeline: Object.values(this.buckets).sort((a, b) => a.at < b.at ? -1 : 1), loudest: this.top, clips_on_device: this.clipN };
      if (minutes < (window.__sleepMinMin != null ? window.__sleepMinMin : 10)) { say('Sleep Focus stopped (under 10 minutes, nothing saved).'); return; }
      this.morning(this.started, ended, summary);
    }
  };
  $('nx-listen-stop').onclick = () => sleep.stop();
  document.addEventListener('visibilitychange', () => { if (document.hidden && sleep.on && !sleep.nativeOn) sleep.interrupted = true; if (!document.hidden) sleep.resumeNative(); });
  window.freyaSleep = sleep;

  // ---------------- sheet ----------------
  function openSheet(title, html, bind) {
    $('nx-sheet-title').textContent = title; const el = $('nx-sheet-body'); el.innerHTML = html; $('nx-sheet').hidden = false; el.scrollTop = 0;
    if (bind) bind(el);
    screenChanged();
  }
  function closeSheet(silent) { if ($('nx-sheet').hidden) return; $('nx-sheet').hidden = true; sheetKey = null; if (!silent) screenChanged(); }
  $('nx-sheet-back').onclick = () => closeSheet();

  // ---------------- screen awareness: Freya always knows what he is looking at ----------------
  const LABELS = { home: 'Home (briefing, priorities, Futures shortcut)', futures: 'Futures', las: 'LAS (learning: courses, lessons, reviews)', deen: 'Deen', chat: 'Freya conversation', life: 'Life spaces', vault: 'Vault (your trajectory, what Freya learned, action ledger)', settings: 'Settings' };
  function visibleScreen() {
    const open = id => { const e = $(id); return e && !e.hidden ? e : null; };
    let e;
    if ((e = open('salahv'))) return { label: 'Salah tracker panel', el: e };
    if ((e = open('money'))) return { label: 'Money (read-only bank view)', el: e };
    if ((e = open('sect'))) return { label: 'Growth space: ' + (($('sect-title') || {}).textContent || ''), el: e };
    if ((e = open('nx-sheet'))) return { label: ($('nx-sheet-title').textContent || 'panel') + (sheetKey ? ' space' : ''), el: $('nx-sheet-body') };
    if ((e = open('card'))) return { label: 'Card on screen', el: e };
    if (page === 'futures' && window.freyaFutures) return freyaFutures.screen();
    if (page === 'las' && window.freyaLAS) return freyaLAS.screen();
    if (page === 'deen' && window.freyaDeen) return freyaDeen.screen();
    return { label: LABELS[page] || page, el: root };
  }
  window.freyaScreenCtx = () => {
    const v = visibleScreen();
    if (body.dataset.mode === 'private') return `He is on the NEURO screen "${v.label}" (private mode: contents hidden).`;
    const text = (v.el ? v.el.innerText : '').replace(/\s+/g, ' ').trim().slice(0, 1500);
    return `He is now on the NEURO screen "${v.label}".${text ? ' On screen: ' + text : ''}`;
  };
  let lastSent = '', scT = null;
  function screenChanged() {
    clearTimeout(scT);
    scT = setTimeout(() => {
      const v = visibleScreen(), key = v.label + '|' + (v.el ? v.el.innerText.length >> 6 : 0);
      if (key === lastSent) return; lastSent = key;
      body.dataset.screen = v.label;
      if (window.freyaIsActive && freyaIsActive() && window.freyaContext) freyaContext(window.freyaScreenCtx());
    }, 900);
  }
  new MutationObserver(screenChanged).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  const contentObs = new MutationObserver(screenChanged);
  ['sect', 'money', 'salahv'].forEach(id => { const e = $(id); if (e) contentObs.observe(e, { childList: true, subtree: true }); });

  // ---------------- preferences + API for app.js ----------------
  async function loadPrefs() {
    try { const p = await api('neuro=preferences'); prefs = { ...prefs, ...p }; if (p.learning) native('setLearning', JSON.stringify(p.learning)); sleep.resumeNative(); if (typeof p.islamicMode === 'boolean') { body.classList.toggle('no-deen', !p.islamicMode); body.classList.toggle('deen-on', p.islamicMode); } if (p.guest && !(window.freyaSpecial && freyaSpecial.mode === 'guest')) act('neuro_guest', { on: false }).catch(() => {}); } catch (e) {}
    renderModeBar(); if (page === 'settings' || page === 'life') render();
  }
  window.freyaNeuro = {
    go, showFutures, approvalCard, confirmGuest, specialEnded, refresh, screenChanged, futuresDue,
    modeChanged: r => { prefs.mode = { mode: r.mode, until: r.until }; renderModeBar(); if (r.mode === 'emergency') emergencySheet(r.contacts); },
    page: () => page, prefs: () => prefs
  };
  const qs = new URLSearchParams(location.search), start = qs.get('page');
  setPage(qs.has('review') ? 'vault' : start || 'home');
  if (qs.get('commit')) { const id = +qs.get('commit'); setTimeout(() => commitSheet(id), 700); }
  if (qs.has('review') || qs.get('commit')) { const u = new URL(location.href); u.searchParams.delete('review'); u.searchParams.delete('commit'); history.replaceState(null, '', u.pathname + (u.search || '')); }
  loadPrefs();
  // When he unlocks, reload data-bound views.
  const lock = $('lock'); if (lock) new MutationObserver(() => { if (lock.hidden) { loadPrefs(); render(); } }).observe(lock, { attributes: true, attributeFilter: ['hidden'] });
})();
