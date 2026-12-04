// LAS against the local stack: research -> syllabus with verified citations only, lessons, server-graded quizzes,
// spaced repetition, Knowledge Hub, religious-topic guard, task dedupe, isolation. Network and AI are stubbed.
const D = require('../api/_db'), SX = require('../api/_seamless'), LAS = require('../api/_las');
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? ' :: ' + x : '')); } };
const A = { uid: 'a1500000-0000-4000-8000-0000000000a1', owner: false, role: 'tester', name: 'Isl on Tester', first: 'Isl' };
const B = { uid: 'a1500000-0000-4000-8000-0000000000a0', owner: false, role: 'tester', name: 'Isl off Tester', first: 'Isl' };
const J = o => ({ ok: true, status: 200, json: async () => o });
const urls = [];
LAS._setFetch(async u => { urls.push(u);
  if (/wikibooks\.org.*generator=search/.test(u)) return J({ query: { pages: { 7: { index: 1, title: 'Personal Finance/Compound interest', fullurl: 'https://en.wikibooks.org/wiki/Personal_Finance/Compound_interest', extract: 'Compound interest is interest calculated on the initial principal and on the interest already added in earlier periods. This chapter shows how savings grow over time and how the rate and the compounding frequency change the result.' } } } });
  if (/wikiversity\.org/.test(u)) return J({ query: { pages: { 8: { index: 1, title: 'Knitting', fullurl: 'https://en.wikiversity.org/wiki/Knitting', extract: 'Knitting is a craft that uses needles and yarn to make fabric, and this course covers the basic stitches in detail for complete beginners.' } } } });
  if (/list=search/.test(u)) return J({ query: { search: [{ title: 'Compound interest' }, { title: 'Interest rate' }] } });
  if (/page\/summary\/Compound_interest/.test(u)) return J({ type: 'standard', title: 'Compound interest', extract: 'Compound interest is interest accumulated from a principal sum and previously accumulated interest.', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Compound_interest' } } });
  if (/page\/summary\/Interest_rate/.test(u)) return J({ type: 'standard', title: 'Interest rate', extract: 'An interest rate is the amount of interest due per period.', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Interest_rate' } } });
  if (/crossref/.test(u)) return J({ message: { items: [{ DOI: '10.1000/xyz123', title: ['Financial literacy and saving'], author: [{ family: 'Lusardi' }, { family: 'Mitchell' }], issued: { 'date-parts': [[2014]] }, abstract: '<jats:p>We study financial literacy and how people understand compound interest.</jats:p>', 'container-title': ['Journal of Economic Literature'] }] } });
  return { ok: false, status: 404, json: async () => ({}) };
});
const prompts = [];
LAS._setGen(async (parts, schema) => { const t = parts[0].text; prompts.push(t);
  if (schema.properties.modules) return { title: 'Money that grows', summary: 'You will understand compounding.', outcomes: ['Explain compounding'], assessment: 'Quizzes and reviews',
    modules: [{ title: 'Basics', why: 'Foundation', lessons: [{ title: 'What interest is', objectives: ['Define interest'], minutes: 15, sources: ['S2', 'S99'] }, { title: 'Habits', objectives: ['Build a habit'], minutes: 10, sources: [] }] },
      { title: 'Compounding', why: 'Core', lessons: [{ title: 'The snowball', objectives: ['Explain compounding'], minutes: 20, sources: ['s1', 'S3'] }] }] };
  return { summary: 'Interest is what money earns; compounding adds interest to interest.', sections: [{ heading: 'Interest', text: 'Studies of financial literacy show many people misunderstand how saving grows when interest is added to earlier interest.', sources: ['S2', 'S42'] }, { heading: 'Why it matters', text: 'Pay yourself first each month and keep the habit going.', sources: ['S3'] }], example: 'Saving £100.', key_terms: [{ term: 'Principal', meaning: 'The original sum' }], exercise: 'Work out 5% of £200.',
    quiz: [{ q: 'Interest is…', options: ['a cost of money', 'a tax', 'a fee for banks only', 'none'], answer: 0, why: 'By definition.', sources: ['S2'] }, { q: 'Bad item', options: ['a', 'b'], answer: 0, why: '', sources: [] }, { q: 'Compounding means…', options: ['interest on interest', 'flat interest', 'no interest', 'tax'], answer: 0, why: 'Interest earns interest.', sources: ['S1'] }] };
});
(async () => {
  const run = Date.now().toString(36);
  await D.runAs(A, async () => {
    const src = await LAS.research('compound interest');
    ok(src.length === 3 && src.every(s => /^https:\/\//.test(s.url) && s.excerpt) && src.some(s => s.url === 'https://doi.org/10.1000/xyz123' && s.authors === 'Lusardi, Mitchell' && s.year === 2014), 'research returns real, linkable sources (textbook + scholarly + encyclopedia)', JSON.stringify(src.map(s => s.url)));
    ok(src.map(s => s.tier).join() === 'textbook,scholarly,supplementary' && src[0].id === 'S1' && /Wikibooks/.test(src[0].publisher) && src[2].publisher === 'Wikipedia' && /supplementary/.test(src[2].role), 'authoritative sources first; Wikipedia only as a labelled supplement', JSON.stringify(src.map(s => s.tier)));
    ok(!src.some(s => /Interest_rate|Knitting/.test(s.url)), 'relevance guard: off-topic results are not used', JSON.stringify(src.map(s => s.title)));
    ok(LAS.subjectOf('Spanish for travel') === 'language' && LAS.subjectOf('JavaScript promises') === 'programming' && LAS.subjectOf('C++ basics') === 'programming' && LAS.subjectOf('linear algebra') === 'maths' && LAS.subjectOf('marketing strategy') === 'business' && LAS.subjectOf('Quran tajweed') === 'religion' && LAS.subjectOf('Arabic for beginners') === 'language', 'subject detected deterministically (no AI call)');
    const t = await SX.start({ kind: 'las_build', args: { topic: 'Compound interest ' + run, goal: 'save for a house', level: 'beginner', minutes: 15 }, dedupe: 'las:ci' + run });
    const t2 = await SX.start({ kind: 'las_build', args: { topic: 'x' }, dedupe: 'las:ci' + run });
    ok(t2.id === t.id, 'same course request while building is deduped');
    const d = await SX.runTask(t.id);
    ok(d.status === 'done' && d.result.program_id && d.result.lessons === 3, 'course built as a background task', d.status + ' ' + d.error);
    const pid = d.result.program_id;
    const P = await LAS.get(pid);
    const l1 = P.syllabus.modules[0].lessons[0], l2 = P.syllabus.modules[0].lessons[1], l3 = P.syllabus.modules[1].lessons[0];
    ok(JSON.stringify(l1.sources) === '["S2"]', 'unknown citation ids are removed (S99 dropped)', JSON.stringify(l1.sources));
    ok(l2.general === true && l2.sources.length === 0, 'lesson with no source is labelled general knowledge');
    ok(JSON.stringify(l3.sources) === '["S1","S3"]', 'citation ids normalised and verified', JSON.stringify(l3.sources));
    ok(/save for a house/.test(prompts[0]) && /\[S1\]/.test(prompts[0]), 'syllabus prompt is personalised and grounded in the retrieved sources');
    const lt = await SX.start({ kind: 'las_lesson', args: { program_id: pid, lesson_id: l1.id }, dedupe: 'lesson:' + pid + l1.id });
    const ld = await SX.runTask(lt.id); ok(ld.status === 'done', 'lesson written as a background task', ld.error);
    const P2 = await LAS.get(pid), c = P2.syllabus.modules[0].lessons[0].content;
    ok(c && c.sections.length === 2 && JSON.stringify(c.sections[0].sources) === '["S2"]', 'lesson citations verified (S42 dropped)', JSON.stringify(c && c.sections[0].sources));
    ok(c.sections[0].verified === true && c.sections[1].verified === false && c.sections[1].sources.length === 0 && c.sections[1].dropped === 1, 'citation support check: a source the text does not draw on is removed and the section labelled general', JSON.stringify(c.sections.map(x => [x.sources, x.verified])));
    ok(P2.syllabus.modules[0].lessons[0].general === false && P2.syllabus.modules[0].lessons[0].verified === 1, 'lesson label follows the verified sections');
    ok((P2.hub.summaries || []).length === 1 && (P2.hub.examples || []).length === 1, 'Knowledge Hub fills itself: summary and worked example saved');
    ok(c.quiz.length === 2 && c.quiz.every(q => !('answer' in q) && !('why' in q)), 'malformed quiz item removed; answers never sent before submitting');
    ok(P2.hub.terms.some(x => x.term === 'Principal'), 'key terms collected in the Knowledge Hub');
    const again = await LAS.lesson({ program_id: pid, lesson_id: l1.id }); ok(again.cached, 'a written lesson is reused, not regenerated');
    const q1 = await LAS.submitQuiz({ program_id: pid, lesson_id: l1.id, answers: [0, 0] });
    ok(q1.score === 100 && q1.review_in_days === 3 && q1.marks.every(m => m.correct), 'perfect score: graded on the server, review in 3 days', JSON.stringify(q1).slice(0, 120));
    const q2 = await LAS.submitQuiz({ program_id: pid, lesson_id: l1.id, answers: [0, 0], review: true });
    ok(q2.review_in_days === 7, 'second strong result pushes review to 7 days', q2.review_in_days);
    const q3 = await LAS.submitQuiz({ program_id: pid, lesson_id: l1.id, answers: [1, 2], review: true });
    ok(q3.score === 0 && q3.review_in_days === 1 && q3.marks[0].answer === 0 && q3.marks[0].why, 'weak result brings it back tomorrow, with the correct answer and why');
    ok(q1.mastered === true && q1.achievements.some(a => a.key === 'first') && q1.achievements.some(a => a.key === 'mastery1') && q1.achievements.some(a => a.key === 'perfect'), 'achievements earned from real results', JSON.stringify(q1.achievements));
    ok(!q2.achievements.length, 'achievements are awarded once, not on every quiz');
    { const H = (await LAS.get(pid)).hub; ok(q3.mastered === false && q3.weak === 2 && H.weak.length === 2 && H.weak.every(w => w.right && w.lesson === l1.id), 'missed questions become weak areas with the right answer', JSON.stringify(H.weak).slice(0, 160)); }
    { const P3 = await D.db(`las_programs?select=progress,hub&id=eq.${pid}`); ok(LAS.level(P3[0]).key === 'support' && /missed/.test(LAS.level(P3[0]).hint), 'difficulty adapts: a weak result asks for smaller steps and revisits what was missed', LAS.level(P3[0]).hint); }
    const q4 = await LAS.submitQuiz({ program_id: pid, lesson_id: l1.id, answers: [0, 2], review: true });
    { const H = (await LAS.get(pid)).hub; ok(H.weak.length === 1 && q4.score === 50, 'answering a weak question correctly clears it from revision', JSON.stringify(H.weak.map(w => w.q))); }
    const q5 = await LAS.submitQuiz({ program_id: pid, lesson_id: l1.id, answers: [0, 0], review: true });
    { const P3 = await D.db(`las_programs?select=progress,hub&id=eq.${pid}`); ok(LAS.level(P3[0]).key === 'stretch' && q5.next_difficulty === 'stretch', 'strong results raise the difficulty', LAS.level(P3[0]).hint); }
    { const dd = await LAS.due(); ok(dd.every(x => !(x.program_id === pid && x.lesson_id === l1.id)), 'not due before its date', JSON.stringify(dd)); }
    await D.db(`las_attempts?program_id=eq.${pid}&item=eq.${l1.id}`, { method: 'PATCH', body: { next_review: '2020-01-01' } });
    const du = await LAS.due(); ok(du.some(x => x.lesson_id === l1.id && x.last_score === 0), 'due review listed', JSON.stringify(du));
    const n = await LAS.note({ program_id: pid, text: 'Start a standing order' }); ok(n.hub.notes.length === 1, 'note saved to the hub');
    const L = await LAS.list(); ok(L.programs.some(p => p.id === pid && p.done === 1 && p.total === 3 && p.mastered === 1 && p.next && p.next.id === l2.id), 'course list shows demonstrated progress (mastered) and the next lesson', JSON.stringify(L.programs.find(p => p.id === pid)));
    const cl = await LAS.contextLine(); ok(/1\/3 lessons/.test(cl) && /Reviews due/.test(cl), 'Freya context line', cl);
    // a course built before tiered research gets better sources added before its first lesson (nothing removed)
    { const lg = await D.db('las_programs', { method: 'POST', prefer: 'return=representation', body: { topic: 'Compound interest ' + run, profile: { level: 'beginner', minutes: 15 }, status: 'active', hub: { terms: [], notes: [] }, progress: { done: [], scores: {} },
        sources: [{ id: 'S1', type: 'encyclopedia', title: 'Compound interest', publisher: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Compound_interest', excerpt: 'Compound interest is interest on interest.' }],
        syllabus: { title: 'Old course', modules: [{ id: 'm1', title: 'M', lessons: [{ id: 'm1l1', title: 'What interest is', objectives: ['Define interest'], minutes: 10, sources: ['S1'], general: false }] }] } } });
      await LAS.lesson({ program_id: lg[0].id, lesson_id: 'm1l1' });
      const G = await LAS.get(lg[0].id), ids = G.sources.map(x => x.id);
      ok(G.sources.length >= 3 && ids.includes('S1') && G.sources.find(x => x.id === 'S1').tier === 'supplementary' && G.sources[0].tier === 'textbook', 'legacy course: researched again before teaching; better sources added and shown first, old ones kept and labelled', JSON.stringify(G.sources.map(x => x.id + ':' + x.tier)));
      await D.db(`las_programs?id=eq.${lg[0].id}`, { method: 'DELETE' }); }
    // religious topic guard
    prompts.length = 0; await LAS.build({ topic: 'Tafsir of Surah Al-Fatiha ' + run });
    ok(/do NOT write any Quran verse, hadith text/.test(prompts[0]), 'religious topics: no Quran/hadith text from memory');
    globalThis.__pid = pid;
  });
  await D.runAs(B, async () => {
    const g = await LAS.get(globalThis.__pid); ok(g.ok === false, "another user cannot open this course");
    const q = await LAS.submitQuiz({ program_id: globalThis.__pid, lesson_id: 'm1l1', answers: [0, 0] }); ok(q.ok === false, "another user cannot submit to it");
    ok(!(await LAS.list()).programs.some(p => p.id === globalThis.__pid), 'not in their list');
    const fr = await D.db('neuro_futures', { method: 'POST', prefer: 'return=representation', body: { question: 'Should I move into data analysis?', result: {}, saved: true, status: 'tracking', bank: { objective: 'Move into a data analyst role', milestones: [{ text: 'Learn SQL joins to query real data by Friday' }, { text: 'Update the CV' }] } } });
    try { const L0 = await LAS.list(); ok(L0.suggested.length === 1 && L0.suggested[0].skill === 'SQL joins' && /data analyst/.test(L0.suggested[0].objective), 'Futures suggests a skill to learn, from a saved future (no AI)', JSON.stringify(L0.suggested)); }
    finally { await D.db(`neuro_futures?id=eq.${fr[0].id}`, { method: 'DELETE' }); }
  });
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
