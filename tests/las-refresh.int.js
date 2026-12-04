// LAS research refresh on an existing course (live network for the free sources), against the local stack.
// A copy of the owner's real Arabic course outline with its five Wikipedia sources (one of them the Syro-Aramaic
// hypothesis) and one written lesson with a quiz score and a note. Opening the course must repair it in place.
// Run: NODE_PATH=... SUPABASE_URL=http://127.0.0.1:3011 SUPABASE_SECRET_KEY=sb_secret_local node tests/las-refresh.int.js
const D = require('../api/_db'), LAS = require('../api/_las');
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? ' :: ' + x : '')); } };
const A = { uid: 'a1500000-0000-4000-8000-0000000000a1', owner: false, role: 'tester', name: 'LAS A', first: 'A' };
const W = t => ({ id: null, type: 'encyclopedia', title: t, publisher: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/' + t.replace(/ /g, '_'), excerpt: t + ' article.' });
const L = (id, t, src, obj) => ({ id, title: t, objectives: obj, sources: src });
(async () => {
  await D.runAs(A, async () => {
    const id = '5fe6d715-0000-4821-b2cc-9447806be9cc';
    await D.db(`las_programs?id=eq.${id}`, { method: 'DELETE' });
    const sources = ['Classical Arabic', "Qira'at", 'Quran', 'The Syro-Aramaic Reading of the Koran', 'Arabic'].map((t, i) => ({ ...W(t), id: 'S' + (i + 1) }));
    const syllabus = { title: 'The 15-Minute Arabic Plan: Read, Recite and Speak', modules: [
      { id: 'm1', title: '1. Build the reading habit', lessons: [L('m1l1', 'A starting check and your first sound set', ['S5'], ['Recognise the first letters and their sounds']), L('m1l2', 'Three short vowels', [], ['Read fatha, kasra and damma']), L('m1l3', 'Long vowels, sukūn and shaddah', [], ['Read sukun and shaddah'])] },
      { id: 'm2', title: '2. Read aloud with care', lessons: [L('m2l1', 'Listen, echo and compare', ['S2'], ['Echo a recitation and compare pronunciation']), L('m2l2', 'Follow the page and practise a pause', [], ['Recognise pause marks'])] },
      { id: 'm3', title: '3. Learn two short surahs', lessons: [L('m3l1', 'First surah: model, read, recall', ['S3'], ['Read and recall a short surah'])] },
      { id: 'm4', title: '4. Make small talk in Arabic', lessons: [L('m4l1', 'Greet and introduce yourself', ['S1'], ['Greet someone and say your name'])] }] };
    syllabus.modules[0].lessons[1].content = { summary: 'Old summary', sections: [{ heading: 'Old', text: 'Old text', sources: ['S5'], verified: true }], quiz: [{ q: 'x', options: ['a', 'b', 'c', 'd'], answer: 0 }], written_at: '2026-12-01T10:00:00Z' };
    await D.db('las_programs', { method: 'POST', body: { id, topic: "Qur'anic Arabic reading and foundational spoken Arabic", status: 'active', profile: { level: 'beginner', minutes: 15, mode: 'teaching', goal: "Read Qur'an accurately; basic spoken Arabic" }, syllabus, sources, hub: { terms: [{ term: 'fatha', meaning: 'a short vowel', lesson: 'm1l2' }], notes: [{ text: 'My own note', at: '2026-12-01' }], summaries: [{ lesson: 'm1l2', text: 'Old summary' }] }, progress: { done: ['m1l2'], scores: { m1l2: 75 }, reviews: { m1l2: { due: '2026-12-05' } } } } });
    ok(LAS.needsRefresh((await D.db(`las_programs?select=*&id=eq.${id}`))[0]), 'the old course is detected as needing repair');
    const g = await LAS.get(id);
    const titles = g.sources.map(s => s.title + ' (' + s.publisher + ')');
    console.log('sources now:\n  ' + titles.join('\n  ')); console.log('retired:\n  ' + g.retired_sources.map(s => s.title + ': ' + s.reason).join('\n  '));
    ok(!g.sources.some(s => s.publisher === 'Wikipedia'), 'no Wikipedia article remains a teaching source');
    ok(!g.sources.some(s => /syro-?aramaic/i.test(s.title)) && g.retired_sources.some(s => /Syro-Aramaic/.test(s.title) && /Contested academic hypothesis/.test(s.reason)), 'the Syro-Aramaic hypothesis is retired with its reason');
    ok(g.retired_sources.length === 5, 'all five old sources kept on file as retired (nothing deleted)', g.retired_sources.length);
    const strands = new Set(g.sources.map(s => s.strand)); ok(strands.has('msa') && strands.has('quranic') && strands.has('tajweed'), 'sources separated into Modern Standard Arabic, Qur\'anic Arabic and recitation strands', [...strands].join(','));
    ok(g.sources.every(s => s.excerpt && s.excerpt.length > 80 || s.citable === false), 'every cited source carries text read from the source itself');
    const les = g.syllabus.modules.flatMap(m => m.lessons), byId = Object.fromEntries(les.map(l => [l.id, l])), srcOf = l => l.sources.map(id => g.sources.find(s => s.id === id)).filter(Boolean);
    ok(srcOf(byId.m1l2).some(s => /Vowels/.test(s.title)), 'short vowels lesson now cites the Wikibooks Arabic vowels chapter', srcOf(byId.m1l2).map(s => s.title).join(' | '));
    ok(srcOf(byId.m2l2).some(s => /pause marks/i.test(s.title)), 'pause lesson cites the Quranic Arabic Corpus pause marks', srcOf(byId.m2l2).map(s => s.title).join(' | '));
    ok(srcOf(byId.m4l1).some(s => /Meeting people|Basic Phrases/.test(s.title)), 'greetings lesson cites spoken-Arabic textbook chapters', srcOf(byId.m4l1).map(s => s.title).join(' | '));
    ok(srcOf(byId.m3l1).some(s => /Tanzil|Quran.com|Corpus/.test(s.title)), 'surah lesson cites verified Quran text and recitation sources', srcOf(byId.m3l1).map(s => s.title).join(' | '));
    ok(les.every(l => !l.sources.some(id => g.retired_sources.some(r => r.id === id))), 'no lesson cites a retired source');
    const raw = (await D.db(`las_programs?select=*&id=eq.${id}`))[0], l2 = raw.syllabus.modules[0].lessons[1];
    ok(!l2.content && l2.rewrite === 'pending' && l2.previous_versions && l2.previous_versions.length === 1, 'the written lesson is archived and queued to be rewritten with its new citations together');
    ok(raw.progress.scores.m1l2 === 75 && raw.progress.done.includes('m1l2') && raw.progress.reviews.m1l2, 'progress, quiz score and review schedule preserved');
    ok(raw.hub.notes.length === 1 && raw.hub.terms.length === 1 && !(raw.hub.summaries || []).some(x => x.lesson === 'm1l2'), 'notes and key terms kept; the old summary of the rewritten lesson removed');
    ok(!LAS.needsRefresh(raw), 'refresh runs once (not on every open)');
    await D.db(`las_programs?id=eq.${id}`, { method: 'DELETE' });
  });
  // C++: authoritative documentation now found
  const cpp = await LAS.research('C++ for beginners');
  console.log('C++ sources:\n  ' + cpp.map(s => s.title + ' (' + s.publisher + ', ' + s.tier + (s.citable === false ? ', not cited' : '') + ')').join('\n  '));
  ok(cpp.some(s => /Core Guidelines/.test(s.title) && s.excerpt.length > 100) && cpp.some(s => /cppreference/.test(s.publisher)) && cpp.some(s => /isocpp/.test(s.url)), 'C++: C++ Core Guidelines (cited, text read), cppreference and isocpp.org');
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
