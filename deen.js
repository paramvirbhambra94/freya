// Deen (Islamic Mode only). Opened from the home Salah button or Mind & Deen. Emerald and gold.
// Salah: start vs jama'ah times and honest records (camera-assisted / self-reported / no record; never assumed missed).
// Times are the user's own: a location they set (device once, or a chosen city), their method and Asr school, or their Mawaqit masjid.
// Quran from a verified API, Quranic duas, dhikr with Sahih al-Bukhari sources, Islamic learning via LAS,
// My Deen Journey (no scores), Spiritual Support and the accountability style.
(() => {
  const $ = id => document.getElementById(id);
  if (document.body.classList.contains('mini')) return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = m => { try { window.toast ? window.toast(m) : console.log(m); } catch (e) {} };
  const cue = t => window.freyaCue && freyaCue(t);
  async function api(q) { const r = await fetch('/api/state?' + q, { cache: 'no-store' }); const j = await r.json().catch(() => ({})); if (r.status === 401) throw new Error('Unlock NEURO first.'); if (r.status === 403) throw new Error('Deen is part of Islamic Mode (Settings).'); if (!r.ok) throw new Error(j.error || 'Deen is unavailable right now.'); return j; }
  async function act(action, b = {}) { const r = await fetch('/api/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...b }) }); const j = await r.json().catch(() => ({})); if (!r.ok || j.ok === false) throw new Error(j.error || 'That did not work.'); return j; }
  const S = { view: 'home', home: null, index: null, surah: null, duas: null, dhikr: null, support: null, journey: null, counter: null, q: '', root: null };
  const ukDay = d => new Date(String(d).length === 10 ? d + 'T12:00:00Z' : d).toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' });
  const changed = () => { if (window.freyaNeuro && freyaNeuro.screenChanged) freyaNeuro.screenChanged(); };
  const back = (to = 'home', label = 'Deen') => `<button class="dn-back" data-back="${to}">‹ ${label}</button>`;
  const fail = (el, e) => { el.innerHTML = `<p class="dn-empty">${esc(e.message)}</p>`; };

  function render(root) {
    S.root = root;
    root.innerHTML = `<section class="dn" id="dn"><div id="dn-body"></div></section>`;
    show();
  }
  function show() {
    const el = $('dn-body'); if (!el) return;
    document.body.classList.toggle('dn-deep', S.view !== 'home');
    const m = document.querySelector('main'); if (m && S._last !== S.view) m.scrollTop = 0; S._last = S.view;
    ({ home: homeView, quran: quranView, surah: surahView, duas: duasView, dhikr: dhikrView, counter: counterView, learn: learnView, journey: journeyView, support: supportView })[S.view](el);
    el.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { if (S.view === 'surah') saveReading(true); open(b.dataset.back); });
    changed();
  }
  function open(view, arg) {
    if (window.freyaNeuro && freyaNeuro.page() !== 'deen') { freyaNeuro.go('deen'); }
    if (view === 'surah') return openSurah(arg && arg.n, arg && arg.ayah);
    S.view = view || 'home'; show();
  }

  // ---------------- Home ----------------
  const REC = { verified: 'gold', self: 'em', told: 'told', none: '' };
  function homeView(el) {
    const H = S.home;
    el.innerHTML = `<header class="dn-hero"><h1>Assalamu alaikum</h1><p class="dn-sub">Your salah, Qur'an and remembrance, with Freya beside you.</p></header>
      <div id="dn-home">${H ? '' : '<p class="dn-load">Loading…</p>'}</div>`;
    if (H) fillHome(); 
    api('neuro=deen').then(h => { S.home = h; if (S.view === 'home') fillHome(); }).catch(e => { if (!S.home) fail($('dn-home'), e); });
  }
  function fillHome() {
    const H = S.home, el = $('dn-home'); if (!el) return;
    const noLoc = H.needsLocation || H.unavailable, locHtml = `<p class="dn-k2">Salah times</p><p class="dn-en">${H.unavailable ? "Your masjid's timetable can't be reached right now, and no location is set, so I won't show times I can't stand behind." : 'Set where you are so Freya can work out prayer start times for your location. Nothing is assumed.'}</p><div id="dn-loc"></div>`;
    const nx = H.prayers.find(p => p.state === 'now') || H.prayers.find(p => p.state === 'later');
    const rows = H.prayers.map(p => `<li class="dn-pr ${p.state}"><span class="dn-pn">${esc(p.name)}</span><span class="dn-t"><small>Start</small>${esc(p.start || '—')}</span><span class="dn-t"><small>Jama'ah</small>${esc(p.jumuah && p.jumuah.length ? p.jumuah.join(' · ') : p.jamaah || '—')}</span><span class="dn-st ${REC[p.state] || ''}">${esc(p.label)}</span></li>`).join('');
    const week = `<div class="dn-week" aria-label="Your week of records (no scores)">${H.week.map(d => `<div><i>${esc(ukDay(d.day).slice(0, 2))}</i>${d.prayers.map(r => `<b class="${REC[r] || ''}"></b>`).join('')}</div>`).join('')}</div>`;
    const v = H.verse;
    el.innerHTML = `${v ? `<section class="dn-card dn-verse"><p class="dn-k2">Today's verse</p><p class="dn-ar" lang="ar" dir="rtl">${esc(v.arabic)}</p><p class="dn-en">${esc(v.english)}</p><a class="dn-ref" href="${esc(v.link)}" target="_blank" rel="noopener">Qur'an ${esc(v.ref)} · ${esc(v.surah)} · Saheeh International</a></section>` : ''}
      <section class="dn-card dn-salah"><div class="dn-ch"><p class="dn-k2">Salah today</p>${nx ? `<span class="dn-next">${nx.state === 'now' ? 'Now' : 'Next'} · ${esc(nx.name)} ${esc(nx.jamaah ? "jama'ah " + nx.jamaah : nx.start || '')}</span>` : ''}</div>
        <ul class="dn-prs">${rows}</ul>
        <p class="dn-legend"><span><b class="gold"></b>Camera-assisted</span><span><b class="em"></b>Self-reported</span><span><b></b>No record</span></p>
        ${week}
        <div class="dn-row"><button class="dn-btn gold" id="dn-pray">Camera-Assisted Record</button><button class="dn-btn ghost" id="dn-photo">Masjid photo</button></div>
        <p class="dn-small">${esc(H.source || '')}${H.location ? ' · ' + esc(H.location) : ''}${H.tz ? ' · ' + esc(H.tz) : ''}. A prayer with no record is never counted as missed.</p>
        <button class="link" id="dn-locset">Location, calculation and alerts</button><div id="dn-loc" hidden></div></section>
      <div class="dn-tiles">
        <button data-go="quran"><i aria-hidden="true">۞</i><strong>Qur'an</strong><small>${H.reading ? `Continue ${esc(H.reading.name || 'Surah ' + H.reading.surah)} · ${H.reading.ayah}` : 'Read and listen'}</small></button>
        <button data-go="duas"><i aria-hidden="true">✧</i><strong>Dua</strong><small>From the Qur'an</small></button>
        <button data-go="dhikr"><i aria-hidden="true">◌</i><strong>Dhikr</strong><small>Counter with sources</small></button>
        <button data-go="learn"><i aria-hidden="true">✎</i><strong>Learn</strong><small>Courses with Freya</small></button>
        <button data-go="journey"><i aria-hidden="true">☾</i><strong>My Deen Journey</strong><small>In words, no scores</small></button>
        <button data-go="support"><i aria-hidden="true">♡</i><strong>Spiritual support</strong><small>When it feels heavy</small></button>
      </div>
      <section class="dn-card dn-style"><p class="dn-k2">How Freya holds you accountable</p><div class="dn-seg" role="radiogroup">${['gentle', 'balanced', 'firm'].map(s => `<button role="radio" aria-checked="${H.style === s}" data-style="${s}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div>
        <p class="dn-small">${{ gentle: 'Soft reminders, lots of encouragement, never pressure.', balanced: 'Warm but honest: she notices and asks.', firm: 'Direct and consistent, still kind. She will follow up.' }[H.style]}</p></section>`;
    el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => open(b.dataset.go));
    $('dn-locset').onclick = () => { const L = $('dn-loc'); L.hidden = !L.hidden; if (!L.hidden) locCard(L); };
    $('dn-pray').onclick = () => window.freyaEyes && freyaEyes.open({ salah: true });
    $('dn-photo').onclick = () => window.freyaEyes && freyaEyes.masjidPhoto();
    el.querySelectorAll('[data-style]').forEach(b => b.onclick = async () => { try { await act('deen_style', { style: b.dataset.style }); S.home.style = b.dataset.style; fillHome(); } catch (e) { say(e.message); } });
    if (noLoc) { const sec = el.querySelector('.dn-salah'); sec.innerHTML = locHtml; locCard($('dn-loc')); }
  }

  // ---------------- Prayer location and method (per user) ----------------
  async function post(body) { const r = await fetch('/api/prayers', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok || j.ok === false) throw new Error(j.error || 'That did not work.'); return j; }
  const METHODS = { MWL: 'Muslim World League', ISNA: 'ISNA (North America)', EGYPT: 'Egyptian Authority', KARACHI: 'Karachi (University of Islamic Sciences)', MAKKAH: 'Umm al-Qura, Makkah', DUBAI: 'Dubai', SINGAPORE: 'Singapore / South-East Asia', TURKEY: 'Diyanet, Turkey', MOONSIGHTING: 'Moonsighting Committee' };
  const HL = { angle: 'Angle-based (recommended)', middle: 'Middle of the night', seventh: 'One-seventh of the night' };
  const reload = () => { S.home = null; api('neuro=deen').then(h => { S.home = h; if (S.view === 'home') fillHome(); }).catch(e => say(e.message)); };
  function locCard(box) {
    const P = (S.home && S.home.prefs) || {}, M = S.home && S.home.mosque;
    box.innerHTML = `<div class="dn-row"><button class="dn-btn gold" id="dn-here">Use my location once</button></div>
      <div class="dn-city"><input class="dn-search" id="dn-cq" placeholder="Or type a city" aria-label="City"><ul class="dn-list" id="dn-cl"></ul></div>
      ${S.home && !S.home.needsLocation && !S.home.unavailable ? `<label class="dn-small">Method <select id="dn-m">${Object.entries(METHODS).map(([k, v]) => `<option value="${k}" ${P.method === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <div class="dn-seg" role="radiogroup" aria-label="Asr">${[['standard', 'Standard Asr'], ['hanafi', 'Hanafi Asr']].map(([k, v]) => `<button role="radio" aria-checked="${(P.asr || 'standard') === k}" data-asr="${k}">${v}</button>`).join('')}</div>
      <label class="dn-small">High latitude <select id="dn-hl">${Object.entries(HL).map(([k, v]) => `<option value="${k}" ${P.highlat === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>` : ''}
      ${S.home && !S.home.needsLocation && !S.home.unavailable ? (() => { const A = P.alerts || {}; return `<fieldset class="dn-alerts"><legend class="dn-k2">Salah alerts</legend>
        <label class="dn-tg"><input type="checkbox" id="dn-a-start" ${A.start ? 'checked' : ''}> When each prayer begins</label>
        <label class="dn-small">Reminder before <select id="dn-a-adv">${[0, 5, 10, 15, 20, 30].map(v => `<option value="${v}" ${(A.advance || 0) === v ? 'selected' : ''}>${v ? v + ' min' : 'None'}</option>`).join('')}</select></label>
        ${M ? `<label class="dn-tg"><input type="checkbox" id="dn-a-jam" ${A.jamaah ? 'checked' : ''}> Jama'ah reminder <select id="dn-a-jb" aria-label="Minutes before jama'ah">${[5, 10, 15, 20].map(v => `<option value="${v}" ${(A.jamaah_before || 10) === v ? 'selected' : ''}>${v} min before</option>`).join('')}</select></label>` : `<p class="dn-small">Jama'ah reminders need a connected masjid.</p>`}
        <p class="dn-small" id="dn-a-st">Sent as notifications from this app. No alert is sent for a prayer you have already recorded. Adhan audio is not available yet.</p></fieldset>`; })() : ''}
      ${M ? `<p class="dn-small">Masjid timetable: ${esc(M)} (Mawaqit). Jama'ah times come only from the masjid. <button class="link" id="dn-disc">Disconnect</button></p>` : '<p class="dn-small">Ask Freya to find your masjid on Mawaqit to see its jama\'ah times. Calculated times never include jama\'ah.</p>'}
      <p class="dn-small">Your location is used once to calculate times and stored rounded, for your account only. Calculated times can differ from your masjid by a few minutes.</p>`;
    const saved = j => { say('Prayer times updated'); reload(); };
    box.querySelector('#dn-here').onclick = () => {
      if (!navigator.geolocation) return say('Location is not available here. Type a city instead.');
      navigator.geolocation.getCurrentPosition(async p => { try { saved(await post({ action: 'set_location', lat: p.coords.latitude, lng: p.coords.longitude, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, label: 'Your location', source: 'device' })); } catch (e) { say(e.message); } },
        () => say('Location permission was declined. Type a city instead.'), { timeout: 15000, maximumAge: 6e5 });
    };
    let tmr; const cq = box.querySelector('#dn-cq'), cl = box.querySelector('#dn-cl');
    cq.oninput = () => { clearTimeout(tmr); tmr = setTimeout(async () => { try { const j = await post({ action: 'city', q: cq.value }); cl.innerHTML = j.results.map((c, i) => `<li><button data-c="${i}"><span><strong>${esc(c.label)}</strong><small>${esc(c.tz)}</small></span></button></li>`).join('') || (cq.value.trim().length > 1 ? '<li class="dn-empty">No match</li>' : '');
      cl.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => { const c = j.results[+b.dataset.c]; try { saved(await post({ action: 'set_location', lat: c.lat, lng: c.lng, tz: c.tz, label: c.label, source: 'city' })); } catch (e) { say(e.message); } }); } catch (e) { say(e.message); } }, 350); };
    const pref = async b => { try { saved(await post({ action: 'prefs', ...b })); } catch (e) { say(e.message); } };
    const m = box.querySelector('#dn-m'); if (m) m.onchange = () => pref({ method: m.value });
    const hl = box.querySelector('#dn-hl'); if (hl) hl.onchange = () => pref({ highlat: hl.value });
    box.querySelectorAll('[data-asr]').forEach(b => b.onclick = () => pref({ asr: b.dataset.asr }));
    const al = async b => { const st = box.querySelector('#dn-a-st');
      if (b.start || b.advance || b.jamaah) { const r = window.freyaPushOn ? await window.freyaPushOn() : 'unsupported';
        if (r !== 'on') st.textContent = r === 'blocked' ? 'Notifications are blocked for this app. Allow them in your phone or browser settings, then try again.' : r === 'unsupported' ? 'This app view cannot receive notifications here. Open Neuro in Chrome (or install it from Chrome) to get salah alerts.' : 'Could not register this device for notifications. Try again.'; }
      try { const j = await post({ action: 'alerts', ...b }); if (S.home && S.home.prefs) S.home.prefs.alerts = j.alerts; say('Salah alerts saved'); } catch (e) { say(e.message); } };
    const as = box.querySelector('#dn-a-start'); if (as) as.onchange = () => al({ start: as.checked });
    const aa = box.querySelector('#dn-a-adv'); if (aa) aa.onchange = () => al({ advance: +aa.value });
    const aj = box.querySelector('#dn-a-jam'), ab = box.querySelector('#dn-a-jb'); if (aj) aj.onchange = () => al({ jamaah: aj.checked, jamaah_before: +ab.value }); if (ab) ab.onchange = () => al({ jamaah: aj.checked, jamaah_before: +ab.value });
    const dc = box.querySelector('#dn-disc'); if (dc) dc.onclick = async () => { try { await post({ action: 'disconnect_mosque' }); saved(); } catch (e) { say(e.message); } };
  }

  // ---------------- Qur'an ----------------
  function quranView(el) {
    el.innerHTML = `${back()}<header class="dn-h2"><p class="dn-k">Qur'an</p><h2>Read and listen</h2></header>
      ${S.home && S.home.reading ? `<button class="dn-card dn-cont" id="dn-cont"><small>Continue reading</small><strong>${esc(S.home.reading.name || 'Surah ' + S.home.reading.surah)} · ayah ${S.home.reading.ayah}</strong><i aria-hidden="true">›</i></button>` : ''}
      <input class="dn-search" id="dn-q" placeholder="Search surah" value="${esc(S.q)}" aria-label="Search surah"><ul class="dn-list" id="dn-ql"><li class="dn-load">Loading…</li></ul>
      <p class="dn-small">Text: Tanzil Uthmani · translation: Saheeh International · audio: Mishary Alafasy, via AlQuran.cloud.</p>`;
    if ($('dn-cont')) $('dn-cont').onclick = () => openSurah(S.home.reading.surah, S.home.reading.ayah);
    const fill = () => { const q = S.q.toLowerCase(), L = $('dn-ql'); if (!L || !S.index) return;
      L.innerHTML = S.index.surahs.filter(s => !q || (s.n + ' ' + s.name + ' ' + s.meaning).toLowerCase().includes(q)).map(s => `<li><button data-s="${s.n}"><b>${s.n}</b><span><strong>${esc(s.name)}</strong><small>${esc(s.meaning)} · ${s.ayahs} ayahs</small></span><em lang="ar">${esc(s.arabic)}</em></button></li>`).join('') || '<li class="dn-empty">No match</li>';
      L.querySelectorAll('[data-s]').forEach(b => b.onclick = () => openSurah(+b.dataset.s)); };
    $('dn-q').oninput = e => { S.q = e.target.value; fill(); };
    if (S.index) fill(); else api('neuro=deen_quran').then(j => { S.index = j; fill(); }).catch(e => fail($('dn-ql'), e));
  }
  async function openSurah(n, ayah) {
    S.view = 'surah'; S.surah = { n, loading: true, goto: ayah || null }; show();
    try { const j = await api('neuro=deen_quran&surah=' + n); S.surah = { ...j, goto: ayah || null }; if (S.view === 'surah') show(); } catch (e) { const el = $('dn-sv'); if (el) fail(el, e); }
  }
  let audio = null, seen = 1, saveT = null;
  function surahView(el) {
    const s = S.surah;
    el.innerHTML = `${back('quran', "Qur'an")}<div id="dn-sv">${s.loading ? '<p class="dn-load">Loading the surah…</p>' : `<header class="dn-sh"><p class="dn-ar dn-sn" lang="ar" dir="rtl">${esc(s.arabic_name)}</p><h2>${esc(s.name)}</h2><p class="dn-sub">${esc(s.meaning)} · ${s.ayahs.length} ayahs · ${esc(s.type)}</p></header>
      ${s.bismillah ? `<p class="dn-ar dn-bism" lang="ar" dir="rtl">${esc(s.bismillah)}</p>` : ''}
      <ol class="dn-ayahs">${s.ayahs.map(a => `<li id="dn-a${a.n}" data-a="${a.n}"><div class="dn-an"><b>${a.n}</b>${a.audio ? `<button class="dn-play" data-au="${esc(a.audio)}" aria-label="Play ayah ${a.n}">▶</button>` : ''}</div><p class="dn-ar" lang="ar" dir="rtl">${esc(a.arabic)}</p><p class="dn-en">${esc(a.english)}</p></li>`).join('')}</ol>
      <p class="dn-small">Source: ${esc(s.source.name)} (${esc(s.source.text)}; ${esc(s.source.translation)}; recitation ${esc(s.source.audio)}).</p>`}</div>`;
    if (s.loading) return;
    el.querySelectorAll('[data-au]').forEach(b => b.onclick = () => { if (audio) { audio.pause(); document.querySelectorAll('.dn-play.on').forEach(x => { x.classList.remove('on'); x.textContent = '▶'; }); if (audio._b === b) { audio = null; return; } }
      audio = new Audio(b.dataset.au); audio._b = b; b.classList.add('on'); b.textContent = '❚❚'; audio.play().catch(() => say('Could not play audio.')); audio.onended = () => { b.classList.remove('on'); b.textContent = '▶'; audio = null; }; });
    seen = 1;
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { const n = +e.target.dataset.a; if (n > seen) { seen = n; clearTimeout(saveT); saveT = setTimeout(() => saveReading(), 4000); } } }), { threshold: 0.6 });
    el.querySelectorAll('[data-a]').forEach(li => io.observe(li));
    if (s.goto) setTimeout(() => { const t = $('dn-a' + s.goto); if (t) t.scrollIntoView({ block: 'center' }); }, 60);
  }
  function saveReading(now) {
    const s = S.surah; if (!s || s.loading || !s.ayahs) return; clearTimeout(saveT);
    const ay = Math.max(seen, s.goto || 1);
    act('deen_log', { kind: 'quran', data: { surah: s.n, ayah: ay, name: s.name } }).then(() => { if (S.home) S.home.reading = { surah: s.n, ayah: ay, name: s.name }; }).catch(() => {});
  }

  // ---------------- Duas ----------------
  function duasView(el) {
    el.innerHTML = `${back()}<header class="dn-h2"><p class="dn-k">Dua</p><h2>Duas from the Qur'an</h2><p class="dn-sub">Every word is fetched from the Qur'an text, never typed from memory.</p></header><div id="dn-dl"><p class="dn-load">Loading…</p></div>`;
    const fill = () => { const L = $('dn-dl'); if (!L) return; L.innerHTML = S.duas.duas.map(d => `<section class="dn-card dn-dua"><p class="dn-k2">${esc(d.title)}</p><p class="dn-when">${esc(d.when)}</p><p class="dn-ar" lang="ar" dir="rtl">${esc(d.arabic)}</p><p class="dn-en">${esc(d.english)}</p><div class="dn-dr"><a class="dn-ref" href="${esc(d.link)}" target="_blank" rel="noopener">Qur'an ${esc(d.ref)} · ${esc(d.surah)}</a><button class="dn-mini" data-made="${esc(d.ref)}" data-t="${esc(d.title)}">I made this dua</button></div></section>`).join('');
      L.querySelectorAll('[data-made]').forEach(b => b.onclick = async () => { try { await act('deen_log', { kind: 'dua', data: { ref: b.dataset.made, title: b.dataset.t } }); b.textContent = 'Added to your journey'; b.disabled = true; } catch (e) { say(e.message); } }); };
    if (S.duas) fill(); else api('neuro=deen_duas').then(j => { S.duas = j; fill(); }).catch(e => fail($('dn-dl'), e));
  }

  // ---------------- Dhikr ----------------
  function dhikrView(el) {
    el.innerHTML = `${back()}<header class="dn-h2"><p class="dn-k">Dhikr</p><h2>Remembrance</h2><p class="dn-sub">Exact wording and counts, each with its narration in Sahih al-Bukhari (graded sahih).</p></header><ul class="dn-list" id="dn-xl"><li class="dn-load">Loading…</li></ul>`;
    const fill = () => { const L = $('dn-xl'); if (!L) return; const all = []; S.dhikr.dhikr.forEach(d => { all.push(d); (d.variants || []).forEach(v => all.push({ ...v, when: d.when, parent: d.title })); });
      L.innerHTML = all.map((d, i) => `<li><button data-x="${i}"><span><strong>${esc(d.parent ? d.parent + ' · ' + d.title : d.title)}</strong><small>${d.steps.map(s => esc(s.phrase.split(',')[0]) + (s.count ? ' ×' + s.count : '')).join(' · ')} · ${esc(d.source.collection)} ${d.source.number}${d.parent ? ' · authentic variation' : ''}</small></span><i aria-hidden="true">›</i></button></li>`).join('') + (S.dhikr.note ? `<li class="dn-small">${esc(S.dhikr.note)}</li>` : '');
      L.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { S.counter = { d: all[+b.dataset.x], step: 0, n: 0, total: 0 }; S.view = 'counter'; show(); }); };
    if (S.dhikr) fill(); else api('neuro=deen_dhikr').then(j => { S.dhikr = j; fill(); }).catch(e => fail($('dn-xl'), e));
  }
  function counterView(el) {
    const C = S.counter, d = C.d, st = d.steps[Math.min(C.step, d.steps.length - 1)], done = C.step >= d.steps.length;
    const free = !st.count, pct = done ? 1 : free ? 0 : C.n / st.count, R = 108, L = 2 * Math.PI * R;
    el.innerHTML = `${back('dhikr', 'Dhikr')}<header class="dn-h2"><p class="dn-k">${esc(d.title)}</p>${done ? '<h2>Complete</h2>' : `<p class="dn-ar" lang="ar" dir="rtl">${esc(st.arabic)}</p><h2>${esc(st.phrase)}</h2>`}<p class="dn-sub">${done ? 'May Allah accept it.' : esc(st.meaning)}</p></header>
      <button class="dn-count" id="dn-tap" aria-label="Count"><svg viewBox="0 0 240 240" aria-hidden="true"><circle cx="120" cy="120" r="${R}" class="trk"/><circle cx="120" cy="120" r="${R}" class="bar" style="stroke-dasharray:${L};stroke-dashoffset:${L * (1 - pct)}"/></svg><span><b>${done ? '✓' : C.n}</b><small>${done ? C.total + ' in total' : free ? 'tap to count' : 'of ' + st.count}</small></span></button>
      <p class="dn-steps">${d.steps.map((s, i) => `<span class="${i < C.step ? 'ok' : i === C.step ? 'on' : ''}">${esc(s.phrase.split(',')[0])}</span>`).join('')}</p>
      <div class="dn-row">${done ? '<button class="dn-btn gold" id="dn-save">Add to my journey</button>' : '<button class="dn-btn ghost" id="dn-reset">Reset</button>' + (free && C.n ? '<button class="dn-btn gold" id="dn-fin">Finish</button>' : '')}</div>
      <section class="dn-card dn-src"><p class="dn-k2">Source · ${esc(d.source.collection)} ${d.source.number} · ${esc(d.source.grade || 'Sahih')}</p>${d.note ? `<p class="dn-small">${esc(d.note)}</p>` : ''}${d.source.text ? `<details><summary>Read the narration</summary><p class="dn-en">${esc(d.source.text)}</p></details>` : ''}<a class="dn-ref" href="${esc(d.source.link)}" target="_blank" rel="noopener">Open on sunnah.com</a></section>`;
    if (!done) $('dn-tap').onclick = () => { C.n++; C.total++; if (!free && C.n >= st.count) { C.step++; C.n = 0; try { navigator.vibrate && navigator.vibrate(C.step >= d.steps.length ? [60, 60, 120] : 40); } catch (e) {} } show(); };
    if ($('dn-fin')) $('dn-fin').onclick = () => { C.step = d.steps.length; show(); };
    if ($('dn-reset')) $('dn-reset').onclick = () => { S.counter = { d, step: 0, n: 0, total: 0 }; show(); };
    if ($('dn-save')) $('dn-save').onclick = async () => { try { await act('deen_log', { kind: 'dhikr', data: { id: d.id, title: d.title, count: C.total } }); say('Added to your journey'); open('dhikr'); } catch (e) { say(e.message); } };
  }

  // ---------------- Learn (LAS) ----------------
  const IDEAS = ['The Seerah of the Prophet ﷺ', 'Understanding Surah Al-Fatihah', 'Tajweed basics', 'Fiqh of salah (with a teacher)', 'Quranic Arabic for beginners', 'The 99 Names of Allah'];
  function learnView(el) {
    el.innerHTML = `${back()}<header class="dn-h2"><p class="dn-k">Learn</p><h2>Islamic learning with Freya</h2><p class="dn-sub">Courses are built in LAS from real sources. Qur'an and hadith are never written from memory, and rulings are left to qualified scholars.</p></header><div id="dn-ll"><p class="dn-load">Loading…</p></div>
      <section class="dn-card"><p class="dn-k2">Start something new</p><div class="dn-chips">${IDEAS.map(t => `<button data-learn="${esc(t)}">${esc(t)}</button>`).join('')}</div><button class="dn-btn ghost" id="dn-ltalk">Tell Freya what you'd like to learn</button></section>`;
    api('neuro=deen_journey').then(j => { const L = $('dn-ll'); if (!L) return; L.innerHTML = j.learning.length ? `<ul class="dn-list">${j.learning.map(p => `<li><button data-pg="${esc(p.id)}"><span><strong>${esc(p.title)}</strong><small>${esc(p.status)}</small></span><i aria-hidden="true">›</i></button></li>`).join('')}</ul>` : '<p class="dn-empty">No Islamic courses yet.</p>';
      L.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { freyaNeuro.go('las'); setTimeout(() => window.freyaLAS && freyaLAS.openProgram(b.dataset.pg), 60); }); }).catch(e => fail($('dn-ll'), e));
    el.querySelectorAll('[data-learn]').forEach(b => b.onclick = () => window.freyaLAS && freyaLAS.tool('las_create', { topic: b.dataset.learn, mode: 'teaching' }));
    $('dn-ltalk').onclick = () => cue('He is on the Deen Learn screen and wants to learn something about his deen. Ask in one short line what he would like to learn, then use las_create. Remind him rulings come from qualified scholars.');
  }

  // ---------------- My Deen Journey ----------------
  function journeyView(el) {
    el.innerHTML = `${back()}<header class="dn-h2"><p class="dn-k">My Deen Journey</p><h2>Your path, in words</h2><p class="dn-sub">No scores, streaks or percentages. Just what you did and what you reflected on.</p></header>
      <div class="dn-row"><button class="dn-btn gold" id="dn-rtalk">Reflect with Freya</button><button class="dn-btn ghost" id="dn-rtype">Write instead</button></div>
      <form id="dn-rf" class="dn-rf" hidden><textarea id="dn-rt" rows="3" maxlength="1200" placeholder="A reflection, a lesson, a moment of gratitude…" aria-label="Reflection"></textarea><button class="dn-btn gold">Save</button></form>
      <ol class="dn-tl" id="dn-tl"><li class="dn-load">Loading…</li></ol>`;
    $('dn-rtalk').onclick = () => cue('He opened My Deen Journey and wants to reflect. Gently ask one open question about his deen this week (no pressure, no judgement). When he shares something meaningful, offer to save it with deen_reflection.');
    $('dn-rtype').onclick = () => { $('dn-rf').hidden = false; $('dn-rt').focus(); };
    $('dn-rf').onsubmit = async e => { e.preventDefault(); const t = $('dn-rt').value.trim(); if (t.length < 2) return; try { await act('deen_log', { kind: 'reflection', data: { text: t } }); $('dn-rt').value = ''; $('dn-rf').hidden = true; loadJ(); } catch (er) { say(er.message); } };
    loadJ();
  }
  const KIND = { quran: "Qur'an", dhikr: 'Dhikr', dua: 'Dua', reflection: 'Reflection', journey: 'Milestone' };
  function loadJ() {
    api('neuro=deen_journey').then(j => { const L = $('dn-tl'); if (!L) return; let last = '';
      L.innerHTML = j.items.length ? j.items.map(i => { const d = ukDay(i.day), h = d !== last ? `<li class="dn-day">${esc(d)}</li>` : ''; last = d; return h + `<li class="dn-ti ${i.kind}"><small>${KIND[i.kind] || ''}${i.by === 'freya' ? ' · with Freya' : ''}</small><p>${esc(i.text)}</p></li>`; }).join('') : '<li class="dn-empty">Your journey starts with whatever you do next: a page of Qur\'an, a dua, a moment of dhikr.</li>'; }).catch(e => fail($('dn-tl'), e));
  }

  // ---------------- Spiritual Support ----------------
  function supportView(el) {
    el.innerHTML = `${back()}<header class="dn-h2"><p class="dn-k">Spiritual support</p><h2>Breathe. You're not alone.</h2></header>
      <section class="dn-card dn-breathe"><div class="dn-orbit" aria-hidden="true"><i></i></div><p class="dn-sub">Breathe in as the circle grows, out as it settles. Say <em>SubhanAllah</em> quietly on each breath out, if it helps.</p></section>
      <div class="dn-row"><button class="dn-btn gold" id="dn-stalk">Talk to Freya</button><button class="dn-btn ghost" id="dn-scall">Call someone</button></div>
      <div id="dn-ayat"><p class="dn-load">Loading…</p></div><div id="dn-help"></div>`;
    $('dn-stalk').onclick = () => cue('He opened Spiritual Support: he is struggling spiritually or emotionally right now. Be soft, calm and present, without lecturing. One short, warm line first, then listen. Only quote Quran text that is on his screen (verified). If there is any risk to his safety, gently point him to Samaritans (116 123) or 999.');
    $('dn-scall').onclick = async () => { const H = $('dn-help'); try { const c = await api('neuro=contacts'); const list = (c.contacts || []).map(x => `<a class="dn-call" href="tel:${esc(String(x.phone || '').replace(/[^\d+]/g, ''))}">Call ${esc(x.name)}<small>${esc(x.relation || '')}</small></a>`).join(''); H.innerHTML = list || '<p class="dn-empty">No contacts saved yet. Tell Freya who you trust.</p>'; } catch (e) { fail(H, e); } };
    const fill = () => { const A = $('dn-ayat'), P = S.support; if (!A) return;
      A.innerHTML = P.ayat.map(a => `<blockquote class="dn-card dn-q"><p class="dn-ar" lang="ar" dir="rtl">${esc(a.arabic)}</p><p class="dn-en">${esc(a.english)}</p><a class="dn-ref" href="${esc(a.link)}" target="_blank" rel="noopener">Qur'an ${esc(a.ref)} · ${esc(a.surah)}</a></blockquote>`).join('') + `<p class="dn-small">Text and Saheeh International translation via AlQuran.cloud.</p>` +
        `<section class="dn-card dn-lines"><p class="dn-k2">If you need someone now</p>${P.help.map(h => `<a class="dn-call" href="tel:${esc(h.tel)}">${esc(h.name)} · ${esc(h.label)}<small>${esc(h.detail)}</small></a>`).join('')}</section>`; };
    if (S.support) fill(); else api('neuro=deen_support').then(j => { S.support = j; fill(); }).catch(e => fail($('dn-ayat'), e));
  }

  // ---------------- Freya's tools ----------------
  async function tool(name, a) {
    a = a || {};
    try {
      if (name === 'deen_open') { const v = String(a.section || 'home'); if (v === 'surah' || a.surah) { open('surah', { n: +a.surah || 1, ayah: +a.ayah || null }); return `Opened Surah ${a.surah || 1}.`; } open(['home', 'quran', 'duas', 'dhikr', 'learn', 'journey', 'support'].includes(v) ? v : 'home'); return `Opened Deen: ${v}.`; }
      if (name === 'salah_self_report') { const r = await act('deen_self_report', { prayer: a.prayer }); S.home = null; if (S.view === 'home' && window.freyaNeuro && freyaNeuro.page() === 'deen') show(); return JSON.stringify({ ok: true, prayer: r.prayer, recorded_as: 'self-reported (not verified)', rule: 'Confirm in one short line that it is noted as self-reported. Do not call it verified.' }); }
      if (name === 'deen_reflection') { await act('deen_log', { kind: 'reflection', data: { text: String(a.text || ''), by: 'freya' } }); return 'Saved to My Deen Journey.'; }
      if (name === 'deen_style') { await act('deen_style', { style: a.style }); if (S.home) S.home.style = a.style; return `Accountability style set to ${a.style}.`; }
      if (name === 'deen_today') { const h = await api('neuro=deen'); return JSON.stringify({ prayers: h.prayers.map(p => ({ prayer: p.name, start: p.start, jamaah: p.jamaah, record: p.label })), style: h.style, reading: h.reading, rule: 'No record is not a missed prayer. Never assume it was missed.' }); }
      return 'Unknown Deen tool.';
    } catch (e) { return 'Deen error: ' + e.message; }
  }
  function screen() {
    const lbl = { home: "Deen home (today's salah with start and jama'ah times, verse of the day, tiles)", quran: "Qur'an surah list", surah: `Qur'an: Surah ${S.surah && S.surah.name}`, duas: 'Duas from the Qur\'an', dhikr: 'Dhikr list', counter: 'Dhikr counter', learn: 'Islamic learning (LAS)', journey: 'My Deen Journey', support: 'Spiritual support' }[S.view];
    return { label: 'Deen: ' + lbl, el: $('dn-body') };
  }
  window.freyaDeen = { render, tool, screen, open, state: () => S };
})();
