// LAS: Freya's Learning and Assessment System. A research step first (real, retrievable sources: Wikipedia and
// Crossref scholarly records, each stored with its URL), then a personalised syllabus (modules -> lessons) where every
// cited source id must exist in that list or it is removed; lessons with no source are labelled general knowledge.
// Lessons, quizzes (graded on the server; answers never sent to the browser before submitting), spaced repetition and a
// Knowledge Hub per programme. Never invents citations, quotes, statistics, Quran or hadith text.
const { db, clip, getProfile } = require('./_db');
let gen = (...a) => require('./_sections').gen(...a);
const _setGen = g => { gen = g; };
let fetchFn = (...a) => fetch(...a);
const _setFetch = f => { fetchFn = f; };
const S = d => ({ type: 'STRING', description: d });
const ARR = (items, d) => ({ type: 'ARRAY', items, description: d });
const OBJ = (properties, required) => ({ type: 'OBJECT', properties, required: required || Object.keys(properties) });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UA = { 'user-agent': 'NeuroLAS/1.0 (learning assistant; mailto:neuro8206@gmail.com)' };
const strip = t => String(t || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const addDays = n => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const RELIGIOUS = /\b(quran|qur'an|hadith|sunnah|tafsir|fiqh|islam|islamic|seerah|aqeedah|aqidah|salah|du'?a|dhikr|tajweed|arabic)\b/i;

// ---------------- research: real sources only ----------------
async function getJSON(url, ms = 7000) { const r = await fetchFn(url, { headers: UA, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error('src_' + r.status); return r.json(); }
const FILLER = /^(basics?|fundamentals?|introduction|intro|beginners?|learn|learning|course|advanced|intermediate|guide|how|the|and|of|essentials|101|skills?|getting|started)$/;
// relevance guard shared by every source: the topic phrase, or its significant word stems, must appear
function relevance(q) {
  const toks = String(q).toLowerCase().split(/[^a-z\u00c0-\uffff0-9+#]+/).filter(x => x && !/^\d+$/.test(x) && !FILLER.test(x)), phrase = toks.join(' ');
  const words = toks.filter(x => x.length > 3 || /[+#]/.test(x)).map(x => x.length > 5 ? x.slice(0, Math.max(4, x.length - 2)) : x + '$');
  return (title, text = '') => { const ti = strip(title).toLowerCase(), ab = strip(text).toLowerCase();
    const has = (t, x) => new RegExp('(^|[^a-z\u00c0-\uffff0-9])' + x.replace(/\$$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (x.endsWith('$') ? '(?![a-z\u00c0-\uffff0-9])' : '')).test(t); // word start, so "excel" never matches "excellent"... unless a stem
    if (phrase.length > 3 && (has(ti, phrase + '$') || has(ab, phrase + '$') || (phrase.length > 8 && (has(ti, phrase) || has(ab, phrase))))) return true;
    if (!words.length) return false;
    const inT = words.filter(x => has(ti, x)).length, inA = words.filter(x => has(ab, x)).length;
    return inT === words.length || (words.length >= 2 && inT >= 1 && inT + inA >= words.length + 1) || (words.length === 1 && inA > 0 && inT > 0); };
}
const mwq = q => String(q).replace(/c\+\+/gi, 'intitle:C++'); // MediaWiki search drops '++'
async function wikipedia(q, n = 2, relQ) {
  const s = await getJSON(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(mwq(q))}&format=json&srlimit=${n + 1}&origin=*`);
  const titles = ((s.query || {}).search || []).map(x => x.title).slice(0, n + 1), rel = relevance(relQ || q);
  const out = await Promise.all(titles.map(t => getJSON('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(t.replace(/ /g, '_'))).catch(() => null)));
  return out.filter(x => x && x.extract && x.type !== 'disambiguation' && rel(x.title, x.extract)).slice(0, n).map(x => ({ type: 'encyclopedia', tier: 'supplementary', title: x.title, publisher: 'Wikipedia', url: (x.content_urls && x.content_urls.desktop && x.content_urls.desktop.page) || 'https://en.wikipedia.org/wiki/' + encodeURIComponent(x.title), excerpt: clip(x.extract, 900) }));
}
// Open textbooks: Wikibooks / Wikiversity (MediaWiki API, intro extracts)
async function wikibooks(q, n = 3, site = 'wikibooks', relQ) {
  const j = await getJSON(`https://en.${site}.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(mwq(q))}&gsrlimit=${n + 3}&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exchars=900&exlimit=max&format=json&origin=*`);
  const rel = relevance(relQ || q), pages = Object.values((j.query || {}).pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  return pages.filter(x => x.extract && x.extract.replace(/\s+/g, ' ').trim().length > 120 && rel(x.title, x.extract)).slice(0, n).map(x => ({ type: 'textbook', tier: 'textbook', title: x.title, publisher: site === 'wikibooks' ? 'Wikibooks (open textbook)' : 'Wikiversity (open course)', url: x.fullurl || `https://en.${site}.org/wiki/` + encodeURIComponent(x.title.replace(/ /g, '_')), excerpt: clip(x.extract.replace(/\s+/g, ' ').trim(), 900) }));
}
// Official web documentation for programming topics
async function mdn(q, n = 3, relQ) {
  const j = await getJSON(`https://developer.mozilla.org/api/v1/search?q=${encodeURIComponent(q)}&locale=en-US&size=${n + 3}`);
  const rel = relevance(relQ || q);
  return (j.documents || []).filter(d => d.title && d.summary && d.mdn_url && rel(d.title, d.summary + ' ' + ((d.highlight || {}).body || []).join(' '))).slice(0, n).map(d => ({ type: 'documentation', tier: 'reference', title: d.title, publisher: 'MDN Web Docs (Mozilla)', url: 'https://developer.mozilla.org' + d.mdn_url, excerpt: clip(strip(d.summary), 900) }));
}
// Textbooks to read further: listed, never cited (we only have the catalogue record, not the text)
async function openLibrary(q, n = 2, relQ) {
  const j = await getJSON(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=${n + 4}&fields=key,title,author_name,first_publish_year`);
  const rel = relevance(relQ || q);
  return (j.docs || []).filter(d => d.title && d.key && rel(d.title)).slice(0, n).map(d => ({ type: 'book', tier: 'further', citable: false, title: clip(d.title, 200), authors: (d.author_name || []).slice(0, 2).join(', ') || null, year: d.first_publish_year || null, publisher: 'Open Library catalogue', url: 'https://openlibrary.org' + d.key, excerpt: '' }));
}
async function crossref(q, n = 3) {
  const j = await getJSON(`https://api.crossref.org/works?query=${encodeURIComponent(q)}&rows=${n + 7}&select=DOI,title,author,issued,abstract,container-title,type&filter=has-abstract:true`);
  // relevance guard: every significant word of the topic (stem match) must appear in the title, or the whole topic phrase in the abstract
  const toks = String(q).toLowerCase().split(/[^a-z\u00c0-\uffff0-9]+/).filter(x => x && !/\d/.test(x) && !FILLER.test(x)), phrase = toks.join(' ');
  if (!toks.some(x => x.length > 3)) return []; // e.g. "C++": too short to check relevance in scholarly records
  const words = toks.filter(x => x.length > 3).map(x => x.slice(0, Math.max(4, x.length - 2)));
  const rel = w => { const ti = strip(w.title[0]).toLowerCase(), ab = strip(w.abstract).toLowerCase();
    return (phrase.length > 3 && (ti.includes(phrase) || ab.includes(phrase))) || ((words.length === 1 || words.length >= 3) && words.every(x => ti.includes(x))); };
  return ((j.message || {}).items || []).filter(w => w.DOI && w.title && w.title[0] && !/^https?:/i.test(strip(w.title[0])) && w.abstract && rel(w)).slice(0, n).map(w => {
    const au = (w.author || []).filter(a => a.family).slice(0, 3).map(a => a.family).join(', ') + ((w.author || []).length > 3 ? ' et al.' : '');
    const y = (((w.issued || {})['date-parts'] || [[]])[0] || [])[0];
    return { type: 'scholarly', tier: 'scholarly', title: clip(strip(w.title[0]), 200), authors: au || null, year: y || null, publisher: clip((w['container-title'] || [])[0] || '', 120) || null, url: 'https://doi.org/' + w.DOI, doi: w.DOI, excerpt: clip(strip(w.abstract).replace(/^abstract\s*/i, ''), 900) };
  });
}
// ---- Curated, subject-specific sources (fixed real pages; the excerpt is read live from the page, never written by us) ----
// Arabic and Qur'anic learning is split into strands so each lesson draws on the right kind of material.
const STRAND = { msa: 'Modern Standard Arabic', classical: 'Classical Arabic', quranic: "Qur'anic Arabic", tajweed: 'Tajweed and recitation', history: 'Academic historical research' };
const WB = t => ({ url: 'https://en.wikibooks.org/wiki/' + t.replace(/ /g, '_'), title: t.replace(/\//g, ': '), publisher: 'Wikibooks Arabic (open textbook)', tier: 'textbook', type: 'textbook', wb: t });
const CURATED_ARABIC = [
  { ...WB('Arabic/The Alphabet'), strand: 'msa', keys: /letter|alphabet|sound set|starting check|script|read/i },
  { ...WB('Arabic/Arabic sounds'), strand: 'msa', keys: /sound|pronunc|letter|starting check|echo/i },
  { ...WB('Arabic/Vowels'), strand: 'msa', keys: /vowel|fat|kasr|damm|harak/i },
  { ...WB('Arabic/LearnRW/Sukuun and Shadda'), strand: 'msa', keys: /suk[uū]n|shadd|long vowel/i },
  { ...WB('Arabic/Basic Phrases'), strand: 'msa', keys: /greet|phrase|goodbye|ask|answer|small talk|speak|conversation/i },
  { ...WB('Arabic/Meeting people'), strand: 'msa', keys: /introduc|meet|greet|yourself|name/i },
  { url: 'https://corpus.quran.com/', title: 'The Quranic Arabic Corpus: word-by-word grammar and morphology', publisher: 'Quranic Arabic Corpus (University of Leeds)', tier: 'reference', type: 'documentation', strand: 'quranic', keys: /surah|word|recall|meaning|qur/i },
  { url: 'https://corpus.quran.com/documentation/phonetic.jsp', title: 'Quranic Arabic Corpus: phonetic transcription', publisher: 'Quranic Arabic Corpus (University of Leeds)', tier: 'reference', type: 'documentation', strand: 'quranic', keys: /pronunc|sound|vowel|echo|listen|letter/i },
  { url: 'https://corpus.quran.com/documentation/pausemarks.jsp', title: 'Quranic Arabic Corpus: pause marks', publisher: 'Quranic Arabic Corpus (University of Leeds)', tier: 'reference', type: 'documentation', strand: 'tajweed', keys: /pause|stop|waqf|page|follow/i },
  { url: 'https://tanzil.net/docs/', title: 'Tanzil: verified Quran text', publisher: 'Tanzil Project', tier: 'reference', type: 'documentation', strand: 'quranic', keys: /surah|page|text|read|follow|recall/i },
  { url: 'https://quran.com/', title: 'Quran.com: read and listen with recitations', publisher: 'Quran.com', tier: 'reference', type: 'documentation', strand: 'tajweed', keys: /listen|echo|recit|surah|model|compare/i }
];
const CURATED_CPP = [
  { url: 'https://en.cppreference.com/w/cpp', title: 'C++ reference', publisher: 'cppreference.com', tier: 'reference', type: 'documentation', citable: false, note: 'Open to read; its text could not be fetched automatically, so it is not used as a citation' },
  { url: 'https://isocpp.org/get-started', title: 'Get started with C++', publisher: 'Standard C++ Foundation (isocpp.org)', tier: 'reference', type: 'documentation', citable: false, note: 'Open to read; not fetched automatically, so not cited' }
];
// Never a foundation for beginner instruction (fringe or contested hypotheses). Kept out of courses; academic courses can still discuss them by name.
const NOT_FOUNDATION = /syro-?aramaic|luxenberg|revisionis[mt]|ancient aliens|flat earth/i;
const stripHtml = h => String(h || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<nav[\s\S]*?<\/nav>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
async function pageText(x) {
  if (x.wb) { const j = await getJSON(`https://en.wikibooks.org/w/api.php?action=query&prop=extracts&explaintext=1&exchars=1200&titles=${encodeURIComponent(x.wb)}&format=json&origin=*`); const pg = Object.values((j.query || {}).pages || {})[0] || {}; return pg.extract || ''; }
  const r = await fetchFn(x.url, { headers: UA, signal: AbortSignal.timeout(7000) }); if (!r.ok) throw new Error('src_' + r.status); return stripHtml(await r.text()).slice(0, 1600);
}
async function curated(list) {
  const out = await Promise.all(list.map(async x => { if (x.citable === false) return { ...x, excerpt: x.note || '' };
    try { const t = (await pageText(x)).replace(/\s+/g, ' ').trim(); return t.length > 80 ? { ...x, excerpt: clip(t, 900) } : null; } catch (e) { return null; } }));
  return out.filter(Boolean).map(({ keys, wb, note, ...x }) => ({ ...x, strand_label: x.strand ? STRAND[x.strand] : undefined, keys: keys ? keys.source : undefined }));
}
const isArabicQuranic = t => /\b(arabic|qur'?an|quranic|tajw[iī]d|surah)\b/i.test(String(t || ''));
// C++ Core Guidelines (Stroustrup & Sutter, isocpp): searched by section heading; text read from the published source
async function cppGuidelines(q, n = 3) {
  const r = await fetchFn('https://raw.githubusercontent.com/isocpp/CppCoreGuidelines/master/CppCoreGuidelines.md', { headers: UA, signal: AbortSignal.timeout(9000) }); if (!r.ok) return [];
  const md = await r.text(), words = String(q).toLowerCase().replace(/c\+\+/g, ' ').split(/[^a-z]+/).filter(w => w.length > 3 && !FILLER.test(w));
  const secs = md.split(/\n(?=#{1,4} )/).map(b => { const h = (b.match(/^#{1,4} (.*)/) || [])[1] || '', a = (h.match(/<a name="([^"]+)"/) || [])[1]; return { a, title: h.replace(/<[^>]+>/g, '').trim(), body: b.slice(h.length + 4, 1800).replace(/<[^>]+>/g, ' ').replace(/[*`#>]/g, '').replace(/\s+/g, ' ').trim() }; }).filter(x => x.a && x.title && x.body.length > 120);
  const score = x => words.reduce((k, w) => k + (x.title.toLowerCase().includes(w) ? 3 : 0) + (x.body.toLowerCase().includes(w) ? 1 : 0), 0);
  const top = words.length ? secs.map(x => [score(x), x]).filter(([k]) => k >= 3).sort((a, b) => b[0] - a[0]).slice(0, n).map(([, x]) => x) : secs.filter(x => /^(In: Introduction|In.aims|P: Philosophy|P\.1:)/.test(x.title)).slice(0, n);
  return top.map(x => ({ type: 'documentation', tier: 'reference', title: 'C++ Core Guidelines: ' + clip(x.title, 140), authors: 'Stroustrup, Sutter (eds.)', publisher: 'Standard C++ Foundation (isocpp)', url: 'https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines#' + x.a, excerpt: clip(x.body, 900) }));
}
// Deterministic subject detection decides which authoritative sources come first
const SUBJECTS = [
  ['religion', /\b(quran|qur'an|hadith|sunnah|tafsir|fiqh|islam|islamic|seerah|aqeedah|aqidah|salah|du'?a|dhikr|tajweed)\b/i], // Arabic on its own is a language course (the Quran/hadith guard still applies via RELIGIOUS)
  ['programming', /(\bc\+\+|\bc#|\bf#)|\b(python|javascript|typescript|java|rust|golang|html|css|sql|react|node(\.js)?|coding|programming|software|algorithms?|data structures?|apis?|git|linux|web dev\w*|kotlin|swift|php|ruby|regex|dom|http)\b/i],
  ['maths', /\b(maths?|mathematics|algebra|calculus|geometry|trigonometry|statistics|probability|arithmetic|equations?|fractions?|matri(x|ces)|number theory|differential|integrals?|vectors?)\b/i],
  ['language', /\b(spanish|french|german|italian|portuguese|mandarin|chinese|japanese|korean|arabic|urdu|punjabi|hindi|bengali|turkish|russian|dutch|polish|greek|swahili|persian|farsi|language|grammar|vocabulary|pronunciation|conversational|fluent|fluency)\b/i],
  ['business', /\b(business|marketing|finance|accounting|bookkeeping|management|leadership|sales|strategy|entrepreneur\w*|economics|startups?|negotiation|investing|operations|project management|budgeting|branding)\b/i],
  ['science', /\b(physics|chemistry|biology|science|anatomy|physiology|neuroscience|astronomy|ecology|genetics|psychology)\b/i]
];
const WEB = /\b(javascript|typescript|html|css|dom|web|http|react|node(\.js)?|svelte|vue|browser|fetch api|websockets?)\b/i;
const subjectOf = t => (SUBJECTS.find(([, re]) => re.test(String(t || ''))) || ['general'])[0];
const TIER = { reference: 1, textbook: 1, scholarly: 2, supplementary: 3, further: 4 };
const ROLE = { reference: 'Official documentation', textbook: 'Open textbook', scholarly: 'Scholarly record', supplementary: 'Encyclopedia (supplementary)', further: 'Further reading (catalogue record, not cited)' };
async function research(topic, extra = []) {
  const subject = subjectOf(topic), q2 = extra[0] || topic, c = p => p.catch(() => []);
  const head = String(topic).replace(/^\s*(i want to |i'd like to )?(learn( about| how to)?|study|master|get better at|improve( my)?|introduction to|intro to|basics of|fundamentals of|how to)\s+/i, '').trim() || topic;
  const core = head.replace(/\s+\b(for|to|so|because|in order|with|as)\b\s.*$/i, '').trim() || head; // the subject itself must match; the purpose helps ranking
  const plan = ({
    programming: () => [...(WEB.test(topic) ? [mdn(topic, 3, core)] : []), wikibooks(topic, 3, undefined, core), ...(core !== topic ? [wikibooks(core, 3, undefined)] : []), crossref(topic, 2), wikipedia(core, 2), openLibrary(core, 2)],
    maths: () => [wikibooks(topic, 3, undefined, core), ...(core !== topic ? [wikibooks(core, 3, undefined)] : []), wikibooks(topic, 1, 'wikiversity', core), ...(core !== topic ? [wikibooks(core, 1, 'wikiversity')] : []), crossref(topic, 2), wikipedia(core, 2), openLibrary(core, 2)],
    science: () => [wikibooks(topic, 3, undefined, core), ...(core !== topic ? [wikibooks(core, 3, undefined)] : []), wikibooks(topic, 1, 'wikiversity', core), ...(core !== topic ? [wikibooks(core, 1, 'wikiversity')] : []), crossref(topic, 2), wikipedia(core, 2), openLibrary(core, 2)],
    language: () => [wikibooks(topic, 3, undefined, core), ...(core !== topic ? [wikibooks(core, 3, undefined)] : []), wikibooks(topic, 1, 'wikiversity', core), ...(core !== topic ? [wikibooks(core, 1, 'wikiversity')] : []), wikipedia(core, 2), openLibrary(core + ' grammar', 2, core)],
    business: () => [wikibooks(topic, 2, undefined, core), ...(core !== topic ? [wikibooks(core, 2, undefined)] : []), wikibooks(topic, 2, 'wikiversity', core), ...(core !== topic ? [wikibooks(core, 2, 'wikiversity')] : []), crossref(topic, 3), wikipedia(core, 2), openLibrary(core, 2)],
    religion: () => [crossref(topic, 2), wikipedia(core, 2), openLibrary(core, 2)],
    general: () => [wikibooks(topic, 2, undefined, core), ...(core !== topic ? [wikibooks(core, 2, undefined)] : []), crossref(topic, 3), wikipedia(core, 2), openLibrary(core, 2)]
  })[subject]().map(c);
  const extraSrc = [isArabicQuranic(topic) ? curated(CURATED_ARABIC) : null, /c\+\+/i.test(topic) ? curated(CURATED_CPP) : null, /c\+\+/i.test(topic) ? cppGuidelines(core, 3) : null].filter(Boolean).map(c);
  const got = (await Promise.all(extraSrc.concat(plan))).flat().filter(x => !NOT_FOUNDATION.test(x.title + ' ' + (x.excerpt || '').slice(0, 200)));
  const seen = new Set(), list = [];
  for (const s of got) { if (seen.has(s.url)) continue; seen.add(s.url); list.push(s); }
  // authoritative first (sort is stable, so the specific query's hits lead); the encyclopedia is capped at two and only supplements
  const cap = { reference: isArabicQuranic(topic) || /c\+\+/i.test(topic) ? 6 : 3, textbook: isArabicQuranic(topic) ? 6 : 4, scholarly: isArabicQuranic(topic) ? 1 : 3, supplementary: isArabicQuranic(topic) ? 0 : 2, further: 2 }, n = {};
  const kept = list.sort((a, b) => TIER[a.tier] - TIER[b.tier]).filter(s => (n[s.tier] = (n[s.tier] || 0) + 1) <= cap[s.tier]).slice(0, isArabicQuranic(topic) ? 12 : 10);
  return kept.map((s, i) => ({ id: 'S' + (i + 1), ...s, role: ROLE[s.tier], retrieved: today() }));
}
research.subjectOf = subjectOf;
const srcText = src => src.filter(s => s.citable !== false).map(s => `[${s.id}] ${s.title}${s.authors ? ' - ' + s.authors : ''}${s.year ? ' (' + s.year + ')' : ''} (${s.publisher || s.type}${s.role ? '; ' + s.role : ''}): ${s.excerpt}`).join('\n');
// Citation support check (deterministic, no AI): a cited source must share real content words with the text it
// supports (beyond the topic's own words). Unsupported citations are dropped and that text is labelled general knowledge.
const STOP = new Set('about above after again against also among because before being below between both could does doing during each every from further have having here into itself just more most other over same should some such than that their theirs them then there these they this those through under until very what when where which while will with would your yours you can like used using make made many much only well into also'.split(' '));
const stems = t => new Set(String(t || '').toLowerCase().split(/[^a-z\u00c0-\uffff0-9]+/).filter(w => w.length > 3 && !STOP.has(w)).map(w => w.slice(0, 6)));
function supports(text, s, topicStems) {
  if (!s || s.citable === false) return false;
  const a = stems(text), b = stems(s.title + ' ' + s.excerpt); let n = 0;
  for (const w of a) if (b.has(w) && !(topicStems && topicStems.has(w))) n++;
  return n >= 3 || (n >= 2 && a.size <= 25);
}
const verified = (ids, text, src, topic) => { const ts = stems(topic); return cites(ids, src).filter(id => supports(text, src.find(x => x.id === id), ts)); };
const cites = (ids, src) => [...new Set((Array.isArray(ids) ? ids : []).map(x => String(x).trim().toUpperCase()).filter(x => src.some(s => s.id === x)))];

// ---------------- syllabus ----------------
const SYL = OBJ({
  title: S('programme title'), summary: S('2 sentences: what they will be able to do at the end'), outcomes: ARR(S('measurable learning outcome'), '3-5 outcomes'),
  modules: ARR(OBJ({ title: S('module title'), why: S('one line: why this module matters for THEIR goal'),
    lessons: ARR(OBJ({ title: S('lesson title'), objectives: ARR(S('objective'), '1-3'), minutes: { type: 'NUMBER', description: 'minutes, fitting their daily time' }, sources: ARR(S('source id like S2 that this lesson draws on; ONLY ids from the list'), '0-3') }), '2-4 lessons') }), '3-5 modules'),
  assessment: S('one line: how progress will be checked (quizzes, spaced reviews, a final project or recap)')
});
async function build(args, progress = async () => true) {
  const topic = clip(String(args.topic || ''), 200).trim(); if (topic.length < 2) throw Object.assign(new Error('Tell Freya what you want to learn.'), { permanent: true });
  const prof = { subject: subjectOf(topic), goal: clip(args.goal || '', 300), level: clip(args.level || 'beginner', 60), minutes: Math.max(5, Math.min(180, parseInt(args.minutes, 10) || 20)), style: clip(args.style || '', 200), mode: args.mode === 'research' ? 'research' : 'teaching' };
  let id = UUID.test(String(args.program_id || '')) ? args.program_id : null;
  if (!id) { const r = await db('las_programs', { method: 'POST', prefer: 'return=representation', body: { topic, profile: prof, status: 'building' } }); id = r[0].id; }
  else await db(`las_programs?id=eq.${id}`, { method: 'PATCH', body: { status: 'building', updated_at: new Date().toISOString() } });
  if (await progress({ step: 'Researching real sources on ' + topic, pct: 15, program_id: id }) === false) return null;
  const src = await research(topic, prof.goal ? [topic + ' ' + prof.goal.split(/\s+/).slice(0, 4).join(' ')] : []);
  if (await progress({ step: `Found ${src.length} sources; designing your syllabus`, pct: 45, program_id: id }) === false) return null;
  const known = await require('./_consolidate').contextLine().catch(() => '');
  const relig = RELIGIOUS.test(topic) ? '\nThis is a religious topic: do NOT write any Quran verse, hadith text or ruling from memory. Lessons may point to where to read (e.g. "Surah Al-Baqarah, verse 255") and must recommend a qualified teacher for rulings.' : '';
  const r = await gen([{ text: `Design a personalised ${prof.mode === 'research' ? 'research-led study' : 'teaching'} programme. British English.
TOPIC: ${topic}
THEIR GOAL: ${prof.goal || 'not stated: assume a practical working understanding'}
LEVEL: ${prof.level}. TIME: about ${prof.minutes} minutes a day. STYLE: ${prof.style || 'clear, practical, examples first'}.
WHAT FREYA KNOWS ABOUT THEM (use to personalise, never quote back): ${clip(known, 1200) || 'little yet'}
SOURCES, most authoritative first (base lessons on documentation, textbooks and scholarly records; an encyclopedia only supplements; cite by id only where the lesson draws on it; never cite anything not listed; if a lesson is general knowledge, give it no sources):
${srcText(src) || '(no sources could be retrieved: give lessons no sources)'}${relig}` }], SYL, { timeout: 40000, maxTokens: 3500, reason: 'low' });
  const mods = (r && Array.isArray(r.modules) ? r.modules : []).slice(0, 5).map((m, mi) => ({ id: 'm' + (mi + 1), title: clip(m.title, 120), why: clip(m.why, 200),
    lessons: (Array.isArray(m.lessons) ? m.lessons : []).slice(0, 4).map((l, li) => { const c = cites(l.sources, src); return { id: `m${mi + 1}l${li + 1}`, title: clip(l.title, 140), objectives: (l.objectives || []).slice(0, 3).map(o => clip(o, 200)), minutes: Math.max(5, Math.min(90, +l.minutes || prof.minutes)), sources: c, general: !c.length }; }) })).filter(m => m.lessons.length);
  if (!mods.length) throw new Error('syllabus_empty');
  const syllabus = { title: clip(r.title || topic, 140), summary: clip(r.summary, 400), outcomes: (r.outcomes || []).slice(0, 5).map(o => clip(o, 200)), assessment: clip(r.assessment, 200), modules: mods };
  await db(`las_programs?id=eq.${id}`, { method: 'PATCH', body: { syllabus, sources: src, status: 'active', hub: { terms: [], notes: [] }, progress: { done: [], scores: {} }, updated_at: new Date().toISOString() } });
  await progress({ step: 'Syllabus ready', pct: 95, program_id: id });
  return { ok: true, program_id: id, title: syllabus.title, modules: mods.length, lessons: mods.reduce((s, m) => s + m.lessons.length, 0), sources: src.length };
}

// ---------------- lessons and assessment ----------------
const LES = OBJ({
  summary: S('two-sentence recap of the lesson in plain words'),
  sections: ARR(OBJ({ heading: S('heading'), text: S('80-160 words, clear and concrete; no invented statistics'), sources: ARR(S('source id from the list, only if the text draws on it'), '0-2') }), '2-4 sections'),
  example: S('one worked example or scenario tied to their goal'),
  key_terms: ARR(OBJ({ term: S('term'), meaning: S('one-line meaning') }), '2-5'),
  exercise: S('one short practice task they can do in a few minutes'),
  quiz: ARR(OBJ({ q: S('question testing understanding, not trivia'), options: ARR(S('option'), 'exactly 4'), answer: { type: 'INTEGER', description: 'index 0-3 of the correct option' }, why: S('one-line explanation'), sources: ARR(S('source id'), '0-1') }), '3-4 questions')
});
const STYLE = {
  language: 'Teach useful phrases first, each with a plain pronunciation guide and an English meaning; a short realistic dialogue as the worked example; the exercise is a speaking or writing task. Quiz on meaning, choosing the right phrase and simple grammar.',
  programming: 'Explain the idea, then a small runnable code example (in the example field, plain text code) with what it prints; the exercise is a tiny coding task; quiz on reading and predicting code, not trivia.',
  maths: 'Build intuition first, then a fully worked example step by step; the exercise is 2-3 practice problems with increasing difficulty; quiz on method and reasoning.',
  science: 'Explain the concept with an everyday example, then the precise idea; the exercise asks them to apply or predict; quiz on understanding, not memorised facts.',
  business: 'Explain the principle, then a short realistic case (a small business or their own goal) as the worked example; the exercise is a decision or a quick calculation; quiz on applying it.',
  religion: 'Explain respectfully and carefully; point to where to read primary texts rather than quoting them; recommend a qualified teacher for rulings.',
  general: 'Examples first, then the idea; one practical exercise; quiz on understanding.'
};
// Adaptive difficulty from demonstrated results (latest quiz scores), never from time spent
function level(p) {
  const pr = p.progress || {}, sc = pr.scores || {}, order = (pr.done || []).filter(id => sc[id] != null).slice(-3).map(id => sc[id]);
  if (!order.length) return { key: 'standard', hint: 'standard for their stated level.' };
  const avg = order.reduce((a, b) => a + b, 0) / order.length, weak = ((p.hub || {}).weak || []).slice(-3).map(w => w.q).join(' | ');
  if (avg >= 85) return { key: 'stretch', hint: `their recent quiz average is ${Math.round(avg)}%: go a step deeper, include one harder question that combines ideas.` };
  if (avg < 60) return { key: 'support', hint: `their recent quiz average is ${Math.round(avg)}%: smaller steps, an extra worked example, briefly revisit what they missed${weak ? ' (' + clip(weak, 300) + ')' : ''}.` };
  return { key: 'standard', hint: `their recent quiz average is ${Math.round(avg)}%: keep the pace.` };
}
const findLesson = (p, lid) => { for (const m of (p.syllabus || {}).modules || []) for (const l of m.lessons) if (l.id === lid) return { m, l }; return null; };
async function lesson(args, progress = async () => true) {
  if (!UUID.test(String(args.program_id || ''))) throw Object.assign(new Error('Unknown programme'), { permanent: true });
  const p = (await db(`las_programs?select=*&id=eq.${args.program_id}`))[0]; if (!p) throw Object.assign(new Error('Unknown programme'), { permanent: true });
  const f = findLesson(p, String(args.lesson_id || '')); if (!f) throw Object.assign(new Error('Unknown lesson'), { permanent: true });
  if (f.l.content) return { ok: true, program_id: p.id, lesson_id: f.l.id, cached: true };
  await progress({ step: 'Writing the lesson: ' + f.l.title, pct: 30 });
  if (needsRefresh(p)) { await refresh({}, p).catch(() => null); const q = (await db(`las_programs?select=*&id=eq.${p.id}`))[0]; if (q) { Object.assign(p, q); } }
  const f2 = findLesson(p, f.l.id); if (f2) { f.l = f2.l; f.m = f2.m; }
  let src = (p.sources || []).filter(x => !x.retired);
  if (!src.some(x => x.tier)) { src = (await upgradeSources(p).catch(() => src)).filter(x => !x.retired); }
  const AUTH = ['reference', 'textbook', 'scholarly'], mine = src.filter(x => f.l.sources.includes(x.id));
  const use = [...new Map([...src.filter(x => AUTH.includes(x.tier)).slice(0, 4), ...mine, ...(mine.length ? [] : src.filter(x => x.citable !== false).slice(0, 2))].map(x => [x.id, x])).values()].slice(0, 6);
  const relig = RELIGIOUS.test(p.topic) ? '\nReligious topic: never write Quran verses, hadith text or rulings from memory; point to where to read and to a qualified teacher.' : '';
  const subject = (p.profile && p.profile.subject) || subjectOf(p.topic), lvl = level(p);
  const r = await gen([{ text: `Write one lesson for ${p.profile.level || 'a beginner'} learner, about ${p.profile.minutes || 20} minutes. British English, warm and clear.
SUBJECT STYLE: ${STYLE[subject] || STYLE.general}
DIFFICULTY: ${lvl.hint}
PROGRAMME: ${p.syllabus.title}. MODULE: ${f.m.title}. LESSON: ${f.l.title}. OBJECTIVES: ${f.l.objectives.join('; ')}. THEIR GOAL: ${p.profile.goal || 'practical understanding'}.
Cite only these sources by id, and only where the text actually draws on that source's content (citations are checked against the source text and removed if unsupported); prefer documentation, textbooks and scholarly records over the encyclopedia; never invent a source, quote or statistic:
${srcText(use) || '(none: no citations)'}${relig}` }], LES, { timeout: 40000, maxTokens: 3000, reason: 'low' });
  const content = {
    summary: clip(r.summary, 400),
    sections: (r.sections || []).slice(0, 4).map(x => { const text = clip(x.text, 1400), v = verified(x.sources, x.heading + ' ' + text, src, p.topic); return { heading: clip(x.heading, 120), text, sources: v, verified: v.length > 0, dropped: cites(x.sources, src).length - v.length }; }),
    example: clip(r.example, 900), key_terms: (r.key_terms || []).slice(0, 5).map(k => ({ term: clip(k.term, 60), meaning: clip(k.meaning, 200) })), exercise: clip(r.exercise, 500),
    quiz: (r.quiz || []).filter(q => q && Array.isArray(q.options) && q.options.length === 4 && Number.isInteger(+q.answer) && +q.answer >= 0 && +q.answer < 4).slice(0, 4).map(q => ({ q: clip(q.q, 300), options: q.options.map(o => clip(o, 160)), answer: +q.answer, why: clip(q.why, 300), sources: verified(q.sources, q.q + ' ' + q.why + ' ' + q.options[+q.answer], src, p.topic) })),
    difficulty: lvl.key,
    written_at: new Date().toISOString()
  };
  if (!content.sections.length || !content.quiz.length) throw new Error('lesson_incomplete');
  // Re-read and patch only this lesson (another lesson may have been written meanwhile)
  const fresh = (await db(`las_programs?select=syllabus,hub&id=eq.${p.id}`))[0];
  const fl = findLesson(fresh, f.l.id); fl.l.content = content;
  const vs = content.sections.filter(x => x.verified).length; fl.l.verified = vs; fl.l.general = vs === 0; // the label follows what the text actually draws on
  fl.l.sources = [...new Set(content.sections.flatMap(x => x.sources))];
  const hub = fresh.hub || { terms: [], notes: [] };
  for (const k of content.key_terms) if (!(hub.terms || []).some(t => t.term.toLowerCase() === k.term.toLowerCase())) (hub.terms = hub.terms || []).push({ ...k, lesson: f.l.id });
  if (content.summary) { hub.summaries = (hub.summaries || []).filter(x => x.lesson !== f.l.id); hub.summaries.push({ lesson: f.l.id, title: f.l.title, text: content.summary }); }
  if (content.example) { hub.examples = (hub.examples || []).filter(x => x.lesson !== f.l.id); hub.examples.push({ lesson: f.l.id, title: f.l.title, text: content.example }); }
  await db(`las_programs?id=eq.${p.id}`, { method: 'PATCH', body: { syllabus: fresh.syllabus, hub, updated_at: new Date().toISOString() } });
  return { ok: true, program_id: p.id, lesson_id: f.l.id };
}
async function upgradeSources(p) {
  const old = (p.sources || []).map(x => x.tier ? x : { ...x, tier: x.type === 'scholarly' ? 'scholarly' : 'supplementary', role: x.type === 'scholarly' ? ROLE.scholarly : ROLE.supplementary });
  const fresh = await research(p.topic), urls = new Set(old.map(x => x.url));
  let n = old.length; const add = fresh.filter(x => !urls.has(x.url)).map(x => ({ ...x, id: 'S' + (++n) }));
  const all = old.concat(add);
  await db(`las_programs?id=eq.${p.id}`, { method: 'PATCH', body: { sources: all } });
  return all;
}
// ---- Safe in-place research refresh for an existing course ----
// Re-researches the topic, retires unsuitable sources (kept on file with the reason, ids unchanged so old citations
// still resolve), maps every lesson to sources that match its own title and objectives, and marks already-written
// lessons for rewriting so their text and citations are regenerated together on next open. Progress, quiz scores,
// spaced-repetition state, notes and key terms are untouched; nothing is deleted.
const RESEARCH_V = 2;
function retireReason(x, topic) {
  if (NOT_FOUNDATION.test(x.title + ' ' + (x.excerpt || '').slice(0, 300))) return 'Contested academic hypothesis: not a foundation for beginner instruction';
  if ((x.publisher === 'Wikipedia' || x.type === 'encyclopedia' || x.tier === 'supplementary') && isArabicQuranic(topic)) return 'General encyclopedia article: replaced by subject-specific teaching sources';
  return null;
}
function needsRefresh(p) { return p && p.syllabus && (p.hub || {}).research_v !== RESEARCH_V && ((p.sources || []).some(x => !x.retired && (!x.tier || retireReason(x, p.topic))) || (/c\+\+/i.test(p.topic) && !(p.sources || []).some(x => x.tier === 'reference'))); }
function mapLesson(l, live, topic) {
  const text = [l.title].concat(l.objectives || []).join(' '), ts = stems(topic);
  const scored = live.filter(x => x.citable !== false).map(x => [x, (x.keys && new RegExp(x.keys, 'i').test(text) ? 4 : 0) + (supports(text, x, ts) ? 2 : 0) + (3 - (TIER[x.tier] || 3))]).filter(([, k]) => k >= 4);
  return scored.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([x]) => x.id);
}
async function refresh(b, given) {
  const id = given ? given.id : String(b.program_id || ''); if (!UUID.test(id)) return { ok: false, error: 'Unknown programme' };
  const p = given || (await db(`las_programs?select=*&id=eq.${id}`))[0]; if (!p) return { ok: false, error: 'Unknown programme' };
  const fresh = await research(p.topic).catch(() => []);
  if (!fresh.length) return { ok: false, error: "I couldn't reach the research sources just now, so nothing was changed." };
  const old = (p.sources || []).map(x => ({ ...x })), byUrl = new Map(old.map(x => [x.url, x]));
  let n = old.reduce((m, x) => Math.max(m, +String(x.id).slice(1) || 0), 0); const added = [];
  for (const f of fresh) { const o = byUrl.get(f.url); if (o) { Object.assign(o, { ...f, id: o.id }); delete o.retired; delete o.retired_reason; } else { const x = { ...f, id: 'S' + (++n) }; old.push(x); added.push(x.id); } }
  const freshUrls = new Set(fresh.map(x => x.url)), retired = [];
  for (const x of old) { if (freshUrls.has(x.url)) continue; const why = retireReason(x, p.topic) || (!x.tier ? 'Older research replaced by subject-specific sources' : null); if (why && !x.retired) { x.retired = true; x.retired_reason = why; x.retired_at = today(); retired.push(x.title); } }
  const live = old.filter(x => !x.retired);
  const fs2 = (await db(`las_programs?select=syllabus,hub&id=eq.${p.id}`))[0] || p, hub = fs2.hub || {}, rewrite = [], remapped = [];
  for (const m of (fs2.syllabus || {}).modules || []) for (const l of m.lessons) {
    const before = (l.sources || []).join(','); l.sources = mapLesson(l, live, p.topic); if (l.sources.join(',') !== before) remapped.push(l.id);
    if (l.content) { (l.previous_versions = l.previous_versions || []).push({ written_at: l.content.written_at || null, archived_at: new Date().toISOString(), reason: 'research refresh', summary: l.content.summary || '' }); delete l.content; l.rewrite = 'pending'; rewrite.push(l.id);
      hub.summaries = (hub.summaries || []).filter(x => x.lesson !== l.id); hub.examples = (hub.examples || []).filter(x => x.lesson !== l.id); }
  }
  hub.research_v = RESEARCH_V; (hub.research_log = hub.research_log || []).push({ at: new Date().toISOString(), added: added.length, retired, remapped: remapped.length, rewrite: rewrite.length });
  await db(`las_programs?id=eq.${p.id}`, { method: 'PATCH', body: { sources: old, syllabus: fs2.syllabus, hub, updated_at: new Date().toISOString() } });
  return { ok: true, program_id: p.id, added: added.length, retired, remapped: remapped.length, rewrite };
}
// Spaced repetition (SM-2 style, simplified): strong answers push the next review out, weak ones bring it back tomorrow.
const STEPS = [1, 3, 7, 14, 30, 60], MASTERY = 80;
async function submitQuiz(b) {
  if (!UUID.test(String(b.program_id || ''))) return { ok: false, error: 'Unknown programme' };
  const p = (await db(`las_programs?select=*&id=eq.${b.program_id}`))[0]; if (!p) return { ok: false, error: 'Unknown programme' };
  const f = findLesson(p, String(b.lesson_id || '')); if (!f || !f.l.content) return { ok: false, error: 'Lesson not ready' };
  const quiz = f.l.content.quiz, ans = Array.isArray(b.answers) ? b.answers : [];
  const marks = quiz.map((q, i) => ({ correct: +ans[i] === q.answer, answer: q.answer, why: q.why, sources: q.sources }));
  const score = marks.filter(m => m.correct).length / quiz.length;
  const prev = await db(`las_attempts?select=score&program_id=eq.${p.id}&item=eq.${f.l.id}&order=id.desc&limit=10`).catch(() => []);
  const streak = (() => { let n = 0; for (const a of prev) { if (+a.score >= 0.8) n++; else break; } return n; })();
  const days = score >= 0.8 ? STEPS[Math.min(streak + 1, STEPS.length - 1)] : score >= 0.5 ? 2 : 1; // first strong result: 3 days, then 7, 14, 30, 60
  const next = addDays(days), kind = b.review ? 'review' : 'quiz';
  await db('las_attempts', { method: 'POST', body: { program_id: p.id, item: f.l.id, kind, score, detail: { answers: ans.slice(0, 4) }, next_review: next } });
  const pr = p.progress || { done: [], scores: {} }; pr.done = pr.done.filter(x => x !== f.l.id).concat(f.l.id); // most recent last, so difficulty follows the latest results
  pr.scores = pr.scores || {}; pr.scores[f.l.id] = Math.round(score * 100);
  const total = p.syllabus.modules.reduce((s, m) => s + m.lessons.length, 0);
  // weak areas: each missed question becomes a revision item; answering it correctly later clears it
  const hub = p.hub || { terms: [], notes: [] }; hub.weak = (hub.weak || []).filter(w => !(w.lesson === f.l.id && marks.some((m, i) => m.correct && quiz[i].q === w.q)));
  marks.forEach((m, i) => { if (!m.correct && !hub.weak.some(w => w.lesson === f.l.id && w.q === quiz[i].q)) hub.weak.push({ lesson: f.l.id, title: f.l.title, q: quiz[i].q, right: quiz[i].options[quiz[i].answer], why: quiz[i].why, at: today() }); });
  hub.weak = hub.weak.slice(-40);
  const mastered = Object.values(pr.scores).filter(v => v >= MASTERY).length, ach = new Set((hub.achievements || []).map(a => a.key)), gained = [];
  const award = (key, title) => { if (!ach.has(key)) { ach.add(key); gained.push({ key, title, at: today() }); } };
  award('first', 'First lesson completed');
  if (score * 100 >= MASTERY) award('mastery1', 'First lesson understood (80%+ on its quiz)');
  if (score === 1) award('perfect', 'A perfect quiz');
  if (mastered >= 5) award('mastery5', 'Five lessons understood on assessment');
  for (const m of p.syllabus.modules) if (m.lessons.every(l => (pr.scores[l.id] || 0) >= MASTERY)) award('mod:' + m.id, 'Module understood on assessment: ' + m.title);
  if (pr.done.length >= total) award('complete', 'Course completed');
  hub.achievements = (hub.achievements || []).concat(gained);
  await db(`las_programs?id=eq.${p.id}`, { method: 'PATCH', body: { progress: pr, hub, status: pr.done.length >= total ? 'completed' : p.status === 'completed' ? 'active' : p.status, updated_at: new Date().toISOString() } });
  return { ok: true, score: Math.round(score * 100), mastered: score * 100 >= MASTERY, practical: ['programming', 'language', 'business'].includes((p.profile && p.profile.subject) || subjectOf(p.topic)), assessed_note: 'An 80% quiz shows assessed understanding, not proven practical skill.', marks, next_review: next, review_in_days: days, done: pr.done.length, mastered_count: mastered, total, weak: hub.weak.filter(w => w.lesson === f.l.id).length, achievements: gained, next_difficulty: level({ progress: pr, hub }).key };
}
async function due() {
  const rows = await db(`las_attempts?select=program_id,item,score,next_review,created_at&order=id.desc&limit=400`).catch(() => []);
  const latest = new Map(); for (const a of rows) { const k = a.program_id + '|' + a.item; if (!latest.has(k)) latest.set(k, a); }
  const d = today(), items = [...latest.values()].filter(a => a.next_review && a.next_review <= d);
  if (!items.length) return [];
  const ps = await db(`las_programs?select=id,topic,syllabus,status&id=in.(${[...new Set(items.map(i => i.program_id))].join(',')})`).catch(() => []);
  return items.map(a => { const p = ps.find(x => x.id === a.program_id); if (!p || p.status === 'archived') return null; const f = findLesson(p, a.item); return f && { program_id: p.id, topic: p.topic, lesson_id: a.item, lesson: f.l.title, last_score: Math.round(+a.score * 100), due: a.next_review }; }).filter(Boolean);
}
// Views (quiz answers removed until submitted)
const publicLesson = l => { if (!l.content) return l; const c = l.content; return { ...l, content: { ...c, quiz: c.quiz.map(q => ({ q: q.q, options: q.options, sources: q.sources })) } }; };
async function list() {
  const [rows, dueL, sug] = await Promise.all([db('las_programs?select=id,topic,profile,syllabus,progress,hub,status,updated_at,created_at&status=neq.archived&order=updated_at.desc&limit=20'), due(), suggestions().catch(() => [])]);
  const programs = rows.map(p => {
    const ls = ((p.syllabus || {}).modules || []).flatMap(m => m.lessons), total = ls.length, pr = p.progress || {}, sc = pr.scores || {}, done = pr.done || [];
    const next = ls.find(l => !done.includes(l.id)) || ls.find(l => (sc[l.id] || 0) < MASTERY) || null, H = p.hub || {};
    return { id: p.id, topic: p.topic, title: (p.syllabus || {}).title || p.topic, status: p.status, mode: (p.profile || {}).mode, subject: (p.profile || {}).subject || subjectOf(p.topic), done: done.length, total,
      mastered: ls.filter(l => (sc[l.id] || 0) >= MASTERY).length, weak: (H.weak || []).length, achievements: (H.achievements || []).length,
      next: next && { id: next.id, title: next.title }, updated_at: p.updated_at };
  });
  const have = programs.map(p => (p.topic + ' ' + p.title).toLowerCase());
  return { programs, due: dueL, suggested: sug.filter(x => !have.some(h => h.includes(x.skill.toLowerCase()))).slice(0, 3) };
}
// Skills a saved Future needs (from its milestones and linked steps), so LAS can offer to teach them. Deterministic.
async function suggestions() {
  const rows = await db('neuro_futures?select=id,question,bank&saved=eq.true&status=eq.tracking&order=created_at.desc&limit=10');
  const out = [], seen = new Set();
  for (const r of rows) {
    const bk = r.bank || {}, texts = [].concat(bk.milestones || [], bk.steps || []).map(x => typeof x === 'string' ? x : (x && (x.title || x.text || x.what)) || '');
    for (const t of texts) {
      const m = String(t).match(/\b(?:learn|study|take a course in|practise|practice|get better at|improve (?:my|your)|master|train in|build skills? in)\s+(?:the\s+|basic\s+|some\s+)?([a-z][a-z0-9+#' -]{2,40}?)(?=[.,;:()]|\s+(?:to|for|by|so|and|in|at|on|within|before|each|every)\b|$)/i);
      if (!m) continue; const skill = m[1].trim().replace(/\s+/g, ' '); const k = skill.toLowerCase();
      if (seen.has(k) || /^(it|this|that|more|how)$/.test(k)) continue; seen.add(k);
      out.push({ skill, future_id: r.id, objective: clip(bk.objective || r.question || '', 120), from: clip(t, 160) });
    }
  }
  return out;
}
async function get(id) {
  if (!UUID.test(String(id))) return { ok: false, error: 'Unknown programme' };
  let p = (await db(`las_programs?select=*&id=eq.${id}`))[0]; if (!p) return { ok: false, error: 'Unknown programme' };
  if (needsRefresh(p)) { const r = await refresh({}, p).catch(() => null); if (r && r.ok) p = (await db(`las_programs?select=*&id=eq.${id}`))[0]; }
  const syl = p.syllabus ? { ...p.syllabus, modules: p.syllabus.modules.map(m => ({ ...m, lessons: m.lessons.map(publicLesson) })) } : null;
  const TR = x => TIER[x.tier] || (x.type === 'scholarly' ? 2 : 3); // authoritative first on screen; ids (and citations) unchanged
  return { ok: true, id: p.id, topic: p.topic, profile: p.profile, status: p.status, syllabus: syl, sources: (p.sources || []).filter(x => !x.retired).sort((a, b) => TR(a) - TR(b)), retired_sources: (p.sources || []).filter(x => x.retired).map(x => ({ id: x.id, title: x.title, publisher: x.publisher, reason: x.retired_reason, at: x.retired_at })), hub: p.hub, progress: p.progress, created_at: p.created_at };
}
async function note(b) {
  if (!UUID.test(String(b.program_id || ''))) return { ok: false };
  const p = (await db(`las_programs?select=hub&id=eq.${b.program_id}`))[0]; if (!p) return { ok: false, error: 'Unknown programme' };
  const hub = p.hub || { terms: [], notes: [] }, t = clip(String(b.text || ''), 600).trim();
  if (b.remove != null) hub.notes = (hub.notes || []).filter((_, i) => i !== +b.remove); else if (t) (hub.notes = hub.notes || []).push({ text: t, at: new Date().toISOString() });
  await db(`las_programs?id=eq.${b.program_id}`, { method: 'PATCH', body: { hub } }); return { ok: true, hub };
}
async function archive(b) { if (!UUID.test(String(b.program_id || ''))) return { ok: false }; await db(`las_programs?id=eq.${b.program_id}`, { method: 'PATCH', body: { status: 'archived' } }); return { ok: true }; }
async function contextLine() {
  const L = await list().catch(() => null); if (!L || !L.programs.length) return '';
  return L.programs.slice(0, 4).map(p => `"${p.title}" ${p.done}/${p.total} lessons, ${p.mastered} understood on assessment (quiz 80%+; not proof of practical skill)${p.weak ? ', ' + p.weak + ' to revise' : ''}${p.status === 'building' ? ' (building)' : ''}`).join('; ') + (L.due.length ? `. Reviews due: ${L.due.slice(0, 3).map(d => d.lesson).join(', ')}` : '');
}
module.exports = { refresh, needsRefresh, NOT_FOUNDATION, CURATED_ARABIC, upgradeSources, research, subjectOf, supports, verified, level, suggestions, build, lesson, submitQuiz, due, list, get, note, archive, contextLine, cites, _setGen, _setFetch, STEPS };
const SX = require('./_seamless');
SX.register('las_build', (a, p) => build(a, p));
SX.register('las_lesson', (a, p) => lesson(a, p));
