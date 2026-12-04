// LAS: learn anything with Freya. She sets it up by conversation (las_create); this screen shows the syllabus, lessons
// with numbered citations to real sources, quizzes graded on the server, spaced reviews and the Knowledge Hub.
(() => {
  const $ = id => document.getElementById(id);
  if (document.body.classList.contains('mini')) return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = m => { try { window.toast ? window.toast(m) : console.log(m); } catch (e) {} };
  const ukDate = d => new Date(String(d).length === 10 ? d + 'T12:00:00Z' : d).toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' });
  async function api(q) { const r = await fetch('/api/state?' + q, { cache: 'no-store' }); const j = await r.json().catch(() => ({})); if (r.status === 401) throw new Error('Unlock NEURO first.'); if (!r.ok) throw new Error(j.error || 'LAS is unavailable right now.'); return j; }
  async function act(action, b = {}) { const r = await fetch('/api/state', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...b }) }); const j = await r.json().catch(() => ({})); if (!r.ok || j.ok === false) throw new Error(j.error || 'That did not work.'); return j; }
  const S = { view: 'home', list: null, prog: null, lesson: null, tab: 'syllabus', building: null, quiz: {}, marks: null, root: null };
  const ctx = t => { if (window.freyaContext && window.freyaIsActive && freyaIsActive()) freyaContext(t); };
  // Run a background task: real progress, keeps going if the screen changes; resolves with the task's result.
  async function runTask(t, onStep) {
    if (t.status !== 'done') act('sx_task_run', { id: t.id }).catch(() => {});
    const t0 = Date.now(); let runs = 1;
    while (Date.now() - t0 < 140000) {
      const v = await api('neuro=task&id=' + encodeURIComponent(t.id)).catch(() => null);
      if (v) { if (v.progress && v.progress.step && onStep) onStep(v.progress);
        if (v.status === 'done') return v.result; if (v.status === 'failed' || v.status === 'cancelled') throw new Error(v.error && /permanent|Unknown|Tell Freya/.test(v.error) ? v.error : 'That did not finish. Try again in a moment.');
        if (v.status === 'queued' && v.error && runs < 3) { runs++; act('sx_task_run', { id: t.id }).catch(() => {}); } }
      await new Promise(r => setTimeout(r, Date.now() - t0 < 5000 ? 800 : 2000));
    }
    throw new Error('Still working on it; check back shortly.');
  }

  function render(root) {
    S.root = root;
    root.innerHTML = `<section class="ls" id="ls"><div class="ls-neural" aria-hidden="true"></div><div id="ls-body"></div></section>`;
    show();
    if (S.view === 'home') load();
  }
  function show() { const el = $('ls-body'); if (!el) return; document.body.classList.toggle('ls-deep', S.view !== 'home'); const m = document.querySelector('main'); if (m && S._lastView !== S.view) m.scrollTop = 0; S._lastView = S.view; ({ home: homeView, program: programView, lesson: lessonView, progress: progressView })[S.view](el); if (window.freyaNeuro && freyaNeuro.screenChanged) freyaNeuro.screenChanged(); }
  async function load() { try { S.list = await api('neuro=las'); } catch (e) { S.list = { programs: [], due: [], error: e.message }; } if (S.view === 'home') show(); }

  // ---------------- home ----------------
  const bar = (d, t) => `<span class="ls-bar"><i style="width:${t ? Math.round(100 * d / t) : 0}%"></i></span>`;
  const first = () => (window.freyaUser && window.freyaUser.first) || (window.freyaUser ? '' : 'Eesah');
  const pct = (d, t) => t ? Math.round(100 * d / t) : 0;
  function greeting(ps, due) {
    const n = first(), hi = n ? `Welcome back, ${esc(n)}.` : 'Welcome back.';
    if (!ps.length) return { h: n ? `Hi ${esc(n)}. What shall we learn?` : 'What shall we learn?', p: 'Tell me what you want to learn and why. I research real sources, build your course and teach you a little each day.' };
    const cur = ps.find(p => p.status !== 'completed' && p.next) || null, mastered = ps.reduce((a, p) => a + (p.mastered || 0), 0);
    if (due.length) return { h: hi, p: `${due.length} review${due.length > 1 ? 's are' : ' is'} due. Five minutes now keeps it fresh${cur ? `, then on to “${esc(cur.next.title)}”` : ''}.` };
    if (cur) return { h: hi, p: `Next up: “${esc(cur.next.title)}” in ${esc(cur.title)}.${mastered ? ` ${mastered} lesson${mastered > 1 ? 's' : ''} understood on assessment so far.` : ''}` };
    return { h: hi, p: mastered ? `${mastered} lesson${mastered > 1 ? 's' : ''} understood on assessment. Ready for a new skill?` : 'Ready for a new skill?' };
  }
  function homeView(el) {
    const L = S.list, due = (L && L.due) || [], ps = (L && L.programs) || [], sug = (L && L.suggested) || [];
    const g = greeting(ps, due), cur = ps.find(p => p.status !== 'completed' && p.next) || null, mastered = ps.reduce((a, p) => a + (p.mastered || 0), 0), weak = ps.reduce((a, p) => a + (p.weak || 0), 0);
    el.innerHTML = `<section class="ls-hello" aria-live="polite"><h2 id="ls-greet">${L ? g.h : ''}</h2><p>${L ? g.p : '<span class="nx-load">Loading…</span>'}</p></section>
      <section class="ls-qa" aria-label="Quick actions">
        <button data-qa="continue" ${cur ? '' : 'disabled'}><i aria-hidden="true">▶</i><strong>Continue</strong><small>${cur ? esc(cur.next.title) : 'Nothing in progress'}</small></button>
        <button data-qa="new"><i aria-hidden="true">＋</i><strong>New skill</strong><small>Tell Freya what and why</small></button>
        <button data-qa="review" ${due.length || weak ? '' : 'disabled'}><i aria-hidden="true">↻</i><strong>Review</strong><small>${due.length ? due.length + ' due now' : weak ? weak + ' to revise' : 'Nothing due'}</small></button>
        <button data-qa="progress" ${ps.length ? '' : 'disabled'}><i aria-hidden="true">◎</i><strong>Progress</strong><small>${ps.length ? mastered + ' understood' : 'Starts with a course'}</small></button>
      </section>
      <div class="fx-kbd ls-kbd"><button class="link sm" id="ls-kb" aria-expanded="false">⌨ Type what you want to learn</button><form id="ls-kf" hidden><input id="ls-ki" maxlength="200" aria-label="What do you want to learn?" placeholder="e.g. Spanish for travel"></form></div>
      ${S.building ? `<section class="ls-card ls-build" role="status"><p class="ls-k2">Building your course</p><h3>${esc(S.building.topic)}</h3><p id="ls-bstep">${esc(S.building.step || 'Starting…')}</p><span class="ls-bar"><i id="ls-bpct" style="width:${S.building.pct || 0}%"></i></span></section>` : ''}
      ${sug.length ? `<section class="ls-card ls-sug"><p class="ls-k2">Suggested by Futures</p><ul>${sug.map((x, i) => `<li><button data-sg="${i}"><span><strong>${esc(x.skill)}</strong><small>A step in “${esc(x.objective)}”</small></span><i aria-hidden="true">＋</i></button></li>`).join('')}</ul></section>` : ''}
      ${due.length ? `<section class="ls-card ls-due"><p class="ls-k2">Reviews due · spaced repetition</p><ul>${due.map(d => `<li><button data-rv="${esc(d.program_id)}|${esc(d.lesson_id)}"><span><strong>${esc(d.lesson)}</strong><small>${esc(d.topic)} · last ${d.last_score}%</small></span><i aria-hidden="true">›</i></button></li>`).join('')}</ul></section>` : ''}
      <section class="ls-list"><p class="ls-k2">Your courses</p>${!L ? '<p class="nx-load">Loading…</p>' : ps.length ? `<ul>${ps.map(p => `<li><button data-pg="${esc(p.id)}"><span><strong>${esc(p.title)}</strong><small>${p.status === 'building' ? 'Building…' : p.status === 'completed' ? `Completed · ${p.mastered || 0} of ${p.total} mastered` : `${p.mastered || 0} of ${p.total} mastered · ${p.done} taken`}${p.mode === 'research' ? ' · research' : ''}</small>${bar(p.mastered || 0, p.total)}</span><i aria-hidden="true">›</i></button></li>`).join('')}</ul>` : '<p class="nx-empty">No courses yet. Tap New skill, or just tell Freya.</p>'}</section>`;
    const talk = () => window.freyaCue && freyaCue('They opened LAS and want to learn something new. In one or two short turns find out what, why (their goal), their level and how many minutes a day; never ask what you already know. Then call las_create. While it builds, keep them company briefly.');
    el.querySelectorAll('[data-qa]').forEach(b => b.onclick = () => {
      const k = b.dataset.qa;
      if (k === 'continue' && cur) return openLesson(cur.id, cur.next.id);
      if (k === 'new') return talk();
      if (k === 'review') { if (due[0]) return openLesson(due[0].program_id, due[0].lesson_id, true); S.view = 'progress'; return show(); }
      if (k === 'progress') { S.view = 'progress'; show(); }
    });
    const kb = $('ls-kb'), kf = $('ls-kf'); kb.onclick = () => { kf.hidden = !kf.hidden; kb.setAttribute('aria-expanded', String(!kf.hidden)); if (!kf.hidden) $('ls-ki').focus(); };
    kf.onsubmit = e => { e.preventDefault(); const t = $('ls-ki').value.trim(); if (t.length < 2) return; $('ls-ki').value = ''; create({ topic: t }).catch(x => say(x.message)); };
    el.querySelectorAll('[data-sg]').forEach(b => b.onclick = () => { const x = sug[+b.dataset.sg]; create({ topic: x.skill, goal: x.objective }).catch(e => say(e.message)); });
    el.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => openProgram(b.dataset.pg));
    el.querySelectorAll('[data-rv]').forEach(b => b.onclick = () => { const [p, l] = b.dataset.rv.split('|'); openLesson(p, l, true); });
  }
  // Progress: demonstrated ability only (latest quiz scores), weak areas to revise, achievements earned
  async function progressView(el) {
    const ps = ((S.list || {}).programs || []).filter(p => p.status !== 'building');
    el.innerHTML = `<button class="link ls-back" id="ls-pback">‹ Learn</button><section class="ls-card ls-hero"><p class="ls-k2">Your progress</p><h2>${ps.reduce((a, p) => a + (p.mastered || 0), 0)} lessons understood on assessment</h2><p class="nx-small">Mastered means 80% or more on the latest quiz. Opening a lesson does not count; a missed review is simply due again, never a failure.</p></section><div id="ls-pl"><p class="nx-load">Loading…</p></div>`;
    $('ls-pback').onclick = () => { S.view = 'home'; show(); };
    const full = await Promise.all(ps.slice(0, 8).map(p => api('neuro=las_program&id=' + encodeURIComponent(p.id)).catch(() => null)));
    const pl = $('ls-pl'); if (!pl || S.view !== 'progress') return;
    pl.innerHTML = full.filter(Boolean).map(P => { const ls = ((P.syllabus || {}).modules || []).flatMap(m => m.lessons), sc = (P.progress || {}).scores || {}, H = P.hub || {}, m = ls.filter(l => (sc[l.id] || 0) >= 80).length;
      return `<section class="ls-card"><p class="ls-k2">${esc((P.syllabus || {}).title || P.topic)}</p><div class="ls-prog">${bar(m, ls.length)}<small>${m} of ${ls.length} understood (quiz 80%+)</small></div>
        ${(H.weak || []).length ? `<p class="ls-k3">To revise</p><ul class="ls-weak">${H.weak.slice(-6).reverse().map(w => `<li><button data-wk="${esc(P.id)}|${esc(w.lesson)}"><span><strong>${esc(w.q)}</strong><small>${esc(w.title)} · answer: ${esc(w.right)}</small></span><i aria-hidden="true">↻</i></button></li>`).join('')}</ul>` : ''}
        ${(H.achievements || []).length ? `<p class="ls-k3">Achievements</p><ul class="ls-ach">${H.achievements.map(a => `<li>★ ${esc(a.title)}</li>`).join('')}</ul>` : ''}</section>`; }).join('') || '<p class="nx-empty">Take a lesson quiz and your progress shows here.</p>';
    pl.querySelectorAll('[data-wk]').forEach(b => b.onclick = () => { const [p, l] = b.dataset.wk.split('|'); openLesson(p, l, true); });
    if (window.freyaNeuro && freyaNeuro.screenChanged) freyaNeuro.screenChanged();
  }
  async function create(a) {
    const t = await act('las_start', a);
    S.building = { topic: a.topic, step: 'Starting…', pct: 5 }; if (S.view === 'home') show();
    const r = await runTask(t, pg => { if (!S.building) return; S.building.step = pg.step; S.building.pct = pg.pct; const s = $('ls-bstep'), b = $('ls-bpct'); if (s) s.textContent = pg.step; if (b) b.style.width = (pg.pct || 0) + '%'; ctx(`LAS build progress (real): ${pg.step}. Mention only if asked.`); })
      .finally(() => { S.building = null; });
    await load(); return r;
  }

  // ---------------- programme ----------------
  async function openProgram(id, keepTab) {
    if (window.freyaNeuro && freyaNeuro.page() !== 'las') freyaNeuro.go('las');
    try { S.prog = await api('neuro=las_program&id=' + encodeURIComponent(id)); S.view = 'program'; if (!keepTab) S.tab = 'syllabus'; show(); } catch (e) { say(e.message); }
  }
  const cite = (ids, P) => (ids || []).map(id => { const i = (P.sources || []).findIndex(s => s.id === id); return i < 0 ? '' : `<a class="ls-cite" href="#ls-src-${esc(id)}" data-src="${esc(id)}" title="${esc(P.sources[i].title)}">${i + 1}</a>`; }).join('');
  function programView(el) {
    const P = S.prog, syl = P.syllabus || { modules: [] }, done = (P.progress || {}).done || [], sc = (P.progress || {}).scores || {};
    const total = syl.modules.reduce((s, m) => s + m.lessons.length, 0);
    el.innerHTML = `<button class="link ls-back" id="ls-back">‹ Courses</button>
      <section class="ls-card ls-hero"><p class="ls-k2">${P.profile && P.profile.mode === 'research' ? 'Research course' : 'Course'} · ${esc((P.profile || {}).level || '')} · ${(P.profile || {}).minutes || 20} min a day</p><h2>${esc(syl.title || P.topic)}</h2>${syl.summary ? `<p>${esc(syl.summary)}</p>` : ''}<div class="ls-prog">${bar(Object.values(sc).filter(v => v >= 80).length, total)}<small>${Object.values(sc).filter(v => v >= 80).length} of ${total} mastered · ${done.length} taken</small></div></section>
      <div class="ls-tabs" role="tablist">${[['syllabus', 'Syllabus'], ['hub', 'Knowledge Hub'], ['sources', `Sources (${(P.sources || []).length})`]].map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${S.tab === k}">${l}</button>`).join('')}</div>
      <div id="ls-tab"></div>`;
    $('ls-back').onclick = () => { S.view = 'home'; show(); load(); };
    el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; programView(el); });
    const tb = $('ls-tab');
    if (S.tab === 'syllabus') {
      tb.innerHTML = (syl.outcomes || []).length ? `<section class="ls-card"><p class="ls-k2">By the end you will</p><ul class="ls-out">${syl.outcomes.map(o => `<li>${esc(o)}</li>`).join('')}</ul></section>` : '';
      tb.innerHTML += syl.modules.map((m, mi) => `<section class="ls-mod"><p class="ls-k2">Module ${mi + 1}</p><h3>${esc(m.title)}</h3>${m.why ? `<p class="ls-why">${esc(m.why)}</p>` : ''}<ul>${m.lessons.map(l => `<li><button data-ls="${esc(l.id)}" class="${(sc[l.id] || 0) >= 80 ? 'done' : done.includes(l.id) ? 'tried' : ''}"><i aria-hidden="true">${(sc[l.id] || 0) >= 80 ? '✓' : done.includes(l.id) ? '↻' : ''}</i><span><strong>${esc(l.title)}</strong><small>${l.minutes} min${sc[l.id] != null ? ' · quiz ' + sc[l.id] + '%' : ''}${l.content ? (l.general ? ' · general knowledge' : ' · ' + l.sources.length + ' verified source' + (l.sources.length === 1 ? '' : 's')) : ''}</small></span></button></li>`).join('')}</ul></section>`).join('');
      tb.querySelectorAll('[data-ls]').forEach(b => b.onclick = () => openLesson(P.id, b.dataset.ls));
    } else if (S.tab === 'hub') {
      const H = P.hub || {}, sec = (t, body) => `<section class="ls-card"><p class="ls-k2">${t}</p>${body}</section>`;
      tb.innerHTML = ((H.weak || []).length ? sec('Weak areas · revise these', `<ul class="ls-weak">${H.weak.slice(-8).reverse().map(w => `<li><button data-wk="${esc(w.lesson)}"><span><strong>${esc(w.q)}</strong><small>Answer: ${esc(w.right)}${w.why ? ' · ' + esc(w.why) : ''}</small></span><i aria-hidden="true">↻</i></button></li>`).join('')}</ul>`) : '') +
        sec('Flashcards', (H.terms || []).length ? `<div class="ls-flash">${H.terms.map((t, i) => `<button class="ls-fc" data-fc="${i}" aria-pressed="false"><span class="f">${esc(t.term)}</span><span class="b">${esc(t.meaning)}</span></button>`).join('')}</div><p class="nx-small">Tap a card to flip it.</p>` : '<p class="nx-small">Key terms turn into flashcards as you take lessons.</p>') +
        ((H.summaries || []).length ? sec('Lesson summaries', `<dl class="ls-terms">${H.summaries.map(x => `<dt>${esc(x.title)}</dt><dd>${esc(x.text)}</dd>`).join('')}</dl>`) : '') +
        ((H.examples || []).length ? sec('Worked examples', H.examples.map(x => `<details class="ls-exd"><summary>${esc(x.title)}</summary><p>${esc(x.text)}</p></details>`).join('')) : '') +
        ((H.achievements || []).length ? sec('Achievements', `<ul class="ls-ach">${H.achievements.map(a => `<li>★ ${esc(a.title)}</li>`).join('')}</ul>`) : '') +
        sec('Sources', `<button class="link sm" id="ls-hsrc">${(P.sources || []).filter(x => x.citable !== false).length} sources behind this course ›</button>`) +
        `<section class="ls-card"><p class="ls-k2">Your notes</p>${(H.notes || []).length ? `<ul class="ls-notes">${H.notes.map((n, i) => `<li><span>${esc(n.text)}</span><button class="link sm" data-nd="${i}" aria-label="Delete note">✕</button></li>`).join('')}</ul>` : ''}<form id="ls-nf" class="nx-inline"><input maxlength="600" placeholder="Add a note" aria-label="Add a note"><button>Save</button></form></section>`;
      tb.querySelectorAll('[data-fc]').forEach(b => b.onclick = () => { const o = b.getAttribute('aria-pressed') === 'true'; b.setAttribute('aria-pressed', String(!o)); });
      tb.querySelectorAll('[data-wk]').forEach(b => b.onclick = () => openLesson(P.id, b.dataset.wk, true));
      $('ls-hsrc').onclick = () => { S.tab = 'sources'; programView(el); };
      $('ls-nf').onsubmit = async e => { e.preventDefault(); const i = e.target.querySelector('input'); if (!i.value.trim()) return; try { const r = await act('las_note', { program_id: P.id, text: i.value }); P.hub = r.hub; programView(el); } catch (x) { say(x.message); } };
      tb.querySelectorAll('[data-nd]').forEach(b => b.onclick = async () => { try { const r = await act('las_note', { program_id: P.id, remove: +b.dataset.nd }); P.hub = r.hub; programView(el); } catch (x) { say(x.message); } });
    } else {
      tb.innerHTML = `<section class="ls-card"><p class="nx-small">Every citation in this course points to one of these, retrieved ${esc(((P.sources || [])[0] || {}).retrieved || '')}. Open any to check it.</p><ol class="ls-srcs">${(P.sources || []).filter(s => s.citable !== false).map(s => `<li id="ls-src-${esc(s.id)}"><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a><small>${esc([s.strand_label, s.authors, s.year, s.publisher || s.type].filter(Boolean).join(' · '))}</small>${s.role ? `<em class="ls-tier t-${esc(s.tier)}">${esc(s.role)}</em>` : ''}</li>`).join('')}</ol>${(P.sources || []).some(s => s.citable === false) ? `<p class="ls-k3">Further reading</p><ul class="ls-srcs ls-further">${P.sources.filter(s => s.citable === false).map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a><small>${esc([s.publisher, s.authors, s.year].filter(Boolean).join(' · '))} · ${s.type === 'book' ? 'catalogue record, not cited' : 'open to read, not cited'}</small></li>`).join('')}</ul>` : ''}${(P.sources || []).length ? '' : '<p class="nx-empty">No sources could be retrieved for this topic, so lessons are marked general knowledge.</p>'}${(P.retired_sources || []).length ? `<p class="ls-k3">Retired sources</p><ul class="ls-srcs ls-further">${P.retired_sources.map(s => `<li><span>${esc(s.title)}</span><small>${esc(s.reason || '')}</small></li>`).join('')}</ul>` : ''}<button class="ghost" id="ls-refresh">Refresh research</button><p class="nx-small">Re-checks this course's sources against each lesson. Lessons already written are rewritten with their citations; your progress, scores and notes stay.</p></section>`;
      $('ls-refresh').onclick = async () => { const b = $('ls-refresh'); b.disabled = true; b.textContent = 'Researching…'; try { const r = await act('las_refresh', { program_id: P.id }); say(`Research refreshed: ${r.added} new source${r.added === 1 ? '' : 's'}, ${r.retired.length} retired${r.rewrite.length ? ', ' + r.rewrite.length + ' lesson' + (r.rewrite.length > 1 ? 's' : '') + ' to rewrite' : ''}.`); S.prog = await api('neuro=las_program&id=' + encodeURIComponent(P.id)); show(); } catch (x) { say(x.message); b.disabled = false; b.textContent = 'Refresh research'; } };
    }
  }

  // ---------------- lesson + quiz ----------------
  async function openLesson(pid, lid, review) {
    if (!S.prog || S.prog.id !== pid) { try { S.prog = await api('neuro=las_program&id=' + encodeURIComponent(pid)); } catch (e) { return say(e.message); } }
    if (window.freyaNeuro && freyaNeuro.page() !== 'las') freyaNeuro.go('las');
    S.lesson = { id: lid, review: !!review }; S.quiz = {}; S.marks = null; S.view = 'lesson'; show();
    const L = findL(lid);
    if (L && !L.content) {
      try { const t = await act('las_lesson', { program_id: pid, lesson_id: lid }); await runTask(t, pg => { const s = $('ls-lstep'); if (s) s.textContent = pg.step; });
        S.prog = await api('neuro=las_program&id=' + encodeURIComponent(pid)); if (S.view === 'lesson' && S.lesson.id === lid) show(); }
      catch (e) { const s = $('ls-lstep'); if (s) s.textContent = e.message; }
    }
  }
  const findL = lid => { for (const m of ((S.prog || {}).syllabus || {}).modules || []) for (const l of m.lessons) if (l.id === lid) return Object.assign(l, { _m: m }); return null; };
  const TUTOR = {
    language: 'Be a friendly language tutor: say each new phrase clearly, then slowly; ask them to repeat it aloud and give gentle pronunciation feedback; use short role-play (e.g. ordering, asking directions); switch between the language and English as needed.',
    programming: 'Be a patient programming tutor: explain the idea in plain words, walk through the code example line by line (read code aloud naturally), ask them to predict the output before revealing it, and give the exercise as a tiny task.',
    maths: 'Be a maths tutor: build intuition first, then work the example step by step, pausing to ask them for the next step; check their reasoning, not just the answer.',
    science: 'Be a science tutor: start from an everyday example, then the precise idea; ask them to predict or explain before you do.',
    business: 'Be a business coach: explain the principle, apply it to a short realistic case or their own goal, and ask what they would decide and why.',
    religion: 'Teach respectfully; never recite Quran or hadith text from memory; point to where to read; recommend a qualified teacher for rulings.',
    general: 'Be a clear, warm tutor: example first, then the idea; check understanding with a question.'
  };
  function teach(P, L, C) {
    if (!window.freyaCue) return say('Start Freya to be taught by voice.');
    const subj = (P.profile && P.profile.subject) || 'general', secs = (C.sections || []).map((x, i) => `${i + 1}. ${x.heading}: ${x.text.slice(0, 600)}${x.verified === false ? ' [general knowledge]' : ''}`).join('\n');
    const weak = ((P.hub || {}).weak || []).filter(w => w.lesson === L.id).map(w => w.q).slice(0, 3);
    freyaCue(`Teach the LAS lesson "${L.title}" (${(P.syllabus || {}).title}) interactively, by voice or text, whichever they use. ${TUTOR[subj] || TUTOR.general}
Go one section at a time, two or three short sentences, then ask a quick question and wait. If they interrupt, answer that first, then offer to carry on from where you were. If they ask you to repeat, say it again more simply. Keep track of which section you are on.
${S.lesson.review ? 'This is a review: quiz them conversationally first, then re-teach only what they miss.' : ''}${weak.length ? ' They previously missed: ' + weak.join(' | ') + '. Revisit these.' : ''}
Teach only from this lesson; sections marked [general knowledge] are not source-checked, say so if asked. Never invent sources, quotes or statistics. When done, suggest the quiz on screen.
LESSON:
${secs}${C.example ? '\nWORKED EXAMPLE: ' + C.example.slice(0, 600) : ''}`);
  }
  function lessonView(el) {
    const P = S.prog, L = findL(S.lesson.id);
    if (!L) { el.innerHTML = '<p class="nx-empty">Lesson not found.</p>'; return; }
    const head = `<button class="link ls-back" id="ls-lback">‹ ${esc((P.syllabus || {}).title || 'Course')}</button><section class="ls-card ls-hero"><p class="ls-k2">${esc(L._m.title)}${S.lesson.review ? ' · review' : ''}</p><h2>${esc(L.title)}</h2><ul class="ls-obj">${L.objectives.map(o => `<li>${esc(o)}</li>`).join('')}</ul></section>`;
    if (!L.content) { el.innerHTML = head + `<section class="ls-card ls-build" role="status"><p class="ls-k2">Preparing your lesson</p><p id="ls-lstep">Starting…</p><div class="fx-scan" aria-hidden="true"><i></i><i></i><i></i></div></section>`; bindBack(); return; }
    const C = L.content;
    const lab = s => s.verified === false || (s.verified == null && !(s.sources || []).length) ? '<span class="ls-vl gen">General knowledge</span>' : s.verified ? '<span class="ls-vl ok">Checked against sources</span>' : '';
    el.innerHTML = head + `<div class="ls-tutor"><button class="ls-primary" id="ls-teach"><i aria-hidden="true"></i>${S.lesson.review ? 'Review it with Freya' : 'Teach me with Freya'}</button>${C.difficulty && C.difficulty !== 'standard' ? `<span class="ls-diff">${C.difficulty === 'stretch' ? 'Stretch · based on your recent scores' : 'Extra support · based on your recent scores'}</span>` : ''}</div>` +
      (S.lesson.review ? '' : (C.summary ? `<section class="ls-card ls-sum"><p class="ls-k2">In short</p><p>${esc(C.summary)}</p></section>` : '') + C.sections.map(s => `<section class="ls-sec"><h3>${esc(s.heading)}</h3>${lab(s)}<p>${esc(s.text)}${cite(s.sources, P)}</p></section>`).join('') +
      (C.example ? `<section class="ls-card ls-ex"><p class="ls-k2">Worked example</p><p>${esc(C.example)}</p></section>` : '') +
      ((C.key_terms || []).length ? `<section class="ls-card"><p class="ls-k2">Key terms</p><dl class="ls-terms">${C.key_terms.map(t => `<dt>${esc(t.term)}</dt><dd>${esc(t.meaning)}</dd>`).join('')}</dl></section>` : '') +
      (C.exercise ? `<section class="ls-card ls-try"><p class="ls-k2">Try it</p><p>${esc(C.exercise)}</p></section>` : '')) +
      `<section class="ls-card ls-quiz"><p class="ls-k2">${S.lesson.review ? 'Review quiz' : 'Check your understanding'}</p>${C.quiz.map((q, i) => { const m = S.marks && S.marks.marks[i]; return `<fieldset class="ls-q ${m ? (m.correct ? 'ok' : 'no') : ''}"><legend>${i + 1}. ${esc(q.q)}</legend>${q.options.map((o, j) => `<label class="${m && j === m.answer ? 'right' : ''}"><input type="radio" name="q${i}" value="${j}" ${S.quiz[i] === j ? 'checked' : ''} ${S.marks ? 'disabled' : ''}><span>${esc(o)}</span></label>`).join('')}${m ? `<p class="ls-why">${m.correct ? 'Correct.' : 'Not quite.'} ${esc(m.why)}${cite(m.sources, P)}</p>` : ''}</fieldset>`; }).join('')}
        ${S.marks ? `<p class="ls-score"><b>${S.marks.score}%</b> ${S.marks.mastered ? (S.marks.practical ? '· understanding assessed; show it in practice to call it a skill' : '· understanding assessed') : S.marks.weak ? `· ${S.marks.weak} added to revision` : ''} · next review ${ukDate(S.marks.next_review)} (in ${S.marks.review_in_days} day${S.marks.review_in_days === 1 ? '' : 's'})</p>${(S.marks.achievements || []).map(a => `<p class="ls-achv">★ ${esc(a.title)}</p>`).join('')}` : `<button class="ls-primary" id="ls-submit" disabled>Check answers</button>`}</section>
      <div class="ls-row"><button class="ghost" id="ls-ask">Ask Freya about this</button></div>
      ${L.general ? '<p class="nx-small">This lesson is general knowledge: no cited source supports its text, so treat it as a starting point.</p>' : ''}`;
    bindBack();
    el.querySelectorAll('.ls-q input').forEach(r => r.onchange = () => { S.quiz[+r.name.slice(1)] = +r.value; const b = $('ls-submit'); if (b) b.disabled = Object.keys(S.quiz).length < C.quiz.length; });
    if ($('ls-submit')) $('ls-submit').onclick = async () => { const b = $('ls-submit'); b.disabled = true; b.textContent = 'Checking…'; try { S.marks = await act('las_quiz', { program_id: P.id, lesson_id: L.id, answers: C.quiz.map((_, i) => S.quiz[i]), review: S.lesson.review }); P.progress = P.progress || { done: [], scores: {} }; if (!P.progress.done.includes(L.id)) P.progress.done.push(L.id); lessonView(el); ctx(`He scored ${S.marks.score}% on the "${L.title}" quiz. Next review ${S.marks.next_review}.`); } catch (e) { say(e.message); b.disabled = false; b.textContent = 'Check answers'; } };
    $('ls-teach').onclick = () => teach(P, L, C);
    $('ls-ask').onclick = () => window.freyaCue && freyaCue(`They are on the LAS lesson "${L.title}" (${(P.syllabus || {}).title}). Ask what they would like explained, then teach briefly and clearly. Cite only the lesson's listed sources; never invent sources or statistics.`);
    el.querySelectorAll('.ls-cite').forEach(a => a.onclick = e => { e.preventDefault(); S.tab = 'sources'; S.view = 'program'; show(); setTimeout(() => { const t = $('ls-src-' + a.dataset.src); if (t) { t.scrollIntoView({ block: 'center' }); t.classList.add('flash'); } }, 50); });
  }
  const bindBack = () => { const b = $('ls-lback'); if (b) b.onclick = () => { S.view = 'program'; show(); }; };

  // ---------------- Freya's tools ----------------
  async function tool(name, a) {
    a = a || {};
    try {
      if (name === 'las_create') {
        if (window.freyaNeuro && freyaNeuro.page() !== 'las') freyaNeuro.go('las');
        S.view = 'home'; show();
        create({ topic: String(a.topic || ''), goal: a.goal, level: a.level, minutes: a.minutes, style: a.style, mode: a.mode })
          .then(r => { if (r && r.program_id) { openProgram(r.program_id); window.freyaCue && freyaCue(`The course "${r.title}" is ready and on screen: ${r.modules} modules, ${r.lessons} lessons, built from ${r.sources} real sources. Give a two-line overview of the first module and offer to start lesson one.`); } })
          .catch(e => window.freyaCue && freyaCue('Building the course failed: ' + e.message + '. Say so in one line; nothing is lost and they can try again.'));
        return JSON.stringify({ started: true, background: true, rule: 'The course is being researched and built in the background (about 30-60 seconds). Say one line, then chat naturally; you will get a cue when it is ready. Never invent progress.' });
      }
      if (name === 'las_status') { const L = await api('neuro=las'); return JSON.stringify({ courses: L.programs.map(p => ({ id: p.id, title: p.title, done: p.done, mastered: p.mastered, to_revise: p.weak, next_lesson: p.next && p.next.title, total: p.total, status: p.status })), suggested_by_futures: (L.suggested || []).map(x => x.skill), reviews_due: L.due.map(d => ({ lesson: d.lesson, course: d.topic, last_score: d.last_score })) }); }
      if (name === 'las_open') {
        const L = await api('neuro=las'); const p = a.course ? L.programs.find(x => (x.title + ' ' + x.topic).toLowerCase().includes(String(a.course).toLowerCase())) : L.programs[0];
        if (a.reviews && L.due[0]) { openLesson(L.due[0].program_id, L.due[0].lesson_id, true); return `Opened the review for "${L.due[0].lesson}".`; }
        if (!p) { if (window.freyaNeuro) freyaNeuro.go('las'); return 'No matching course; LAS is open.'; }
        await openProgram(p.id); return `Opened "${p.title}" (${p.done}/${p.total} lessons).`;
      }
      return 'Unknown LAS tool.';
    } catch (e) { return 'LAS error: ' + e.message; }
  }
  function screen() {
    if (S.view === 'lesson') { const L = findL(S.lesson.id); return { label: `LAS lesson: ${L ? L.title : ''}`, el: $('ls-body') }; }
    if (S.view === 'program') return { label: `LAS course: ${(S.prog.syllabus || {}).title || S.prog.topic} (${S.tab})`, el: $('ls-body') };
    if (S.view === 'progress') return { label: 'LAS progress (lessons understood on assessment, weak areas, achievements)', el: $('ls-body') };
    return { label: 'LAS (your courses and reviews)', el: $('ls-body') };
  }
  window.freyaLAS = { render, tool, screen, openProgram, openReview: (p, l) => openLesson(p, l, true), state: () => S };
})();
