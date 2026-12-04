// Deen (Islamic Mode only): today's salah with start vs jama'ah times, honest records (verified by Freya / self-reported /
// no record — a prayer is never assumed missed), Quran from a verified API, Quranic duas and dhikr with checked sources,
// My Deen Journey (no scores), Spiritual Support and the accountability style. Private to each account.
const { db, getProfile, setProfile, london } = require('./_db');
const { NAMES, toMin } = require('./_prayer');
const DONE = ['done', 'prayed', 'jamaah', 'qada'];
const cap = n => n[0].toUpperCase() + n.slice(1);
const STYLES = ['gentle', 'balanced', 'firm'];
const err = (status, msg) => Object.assign(new Error(msg), { status });

let _fetch = (...a) => fetch(...a);
const cache = new Map();
async function getJSON(url, ttl = 7 * 864e5) {
  const c = cache.get(url); if (c && Date.now() - c.t < ttl) return c.v;
  const r = await _fetch(url, { headers: { accept: 'application/json', 'user-agent': 'Neuro/1.0 (freya-black.vercel.app)' }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw err(502, 'source_' + r.status);
  const v = await r.json(); cache.set(url, { t: Date.now(), v }); if (cache.size > 400) cache.delete(cache.keys().next().value); return v;
}

async function guard() { const p = await getProfile(); if (!require('./_neuro').islamicOn(p || {})) throw err(403, 'Islamic Mode is off'); return p; }

// ---------- Quran (AlQuran.cloud API: Tanzil Uthmani text, Saheeh International translation, Mishary Alafasy audio) ----------
const QAPI = 'https://api.alquran.cloud/v1';
const QSRC = { name: 'AlQuran.cloud', text: 'Tanzil Uthmani text', translation: 'Saheeh International', url: 'https://alquran.cloud' };
const refOk = r => /^\d{1,3}:\d{1,3}$/.test(r) && +r.split(':')[0] >= 1 && +r.split(':')[0] <= 114;
async function ayah(ref) {
  if (!refOk(ref)) throw err(400, 'bad_ref');
  const j = await getJSON(`${QAPI}/ayah/${ref}/editions/quran-uthmani,en.sahih`);
  const [ar, en] = j.data;
  return { ref, surah: ar.surah.englishName, surah_no: ar.surah.number, ayah: ar.numberInSurah, arabic: ar.text, english: en.text, source: QSRC, link: `https://quran.com/${ref.replace(':', '/')}` };
}
async function quranIndex() {
  await guard();
  const j = await getJSON(`${QAPI}/surah`, 30 * 864e5);
  return { surahs: j.data.map(s => ({ n: s.number, name: s.englishName, meaning: s.englishNameTranslation, arabic: s.name, ayahs: s.numberOfAyahs, type: s.revelationType })), source: QSRC };
}
const BISM = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
// The API prefixes ayah 1 of most surahs with the basmala (it is not part of that ayah): show it once, above.
const clean = (t, n, k) => { t = String(t).replace(/\ufeff/g, ''); return n !== 1 && n !== 9 && k === 1 && t.startsWith(BISM + ' ') ? t.slice(BISM.length + 1) : t; };
async function surah(n) {
  await guard();
  n = Math.round(+n); if (!(n >= 1 && n <= 114)) throw err(400, 'bad_surah');
  const j = await getJSON(`${QAPI}/surah/${n}/editions/quran-uthmani,en.sahih,ar.alafasy`, 30 * 864e5);
  const [ar, en, au] = j.data;
  return { n, name: ar.englishName, meaning: ar.englishNameTranslation, arabic_name: ar.name, type: ar.revelationType, source: { ...QSRC, audio: 'Mishary Alafasy' },
    bismillah: n !== 1 && n !== 9 ? BISM : null,
    ayahs: ar.ayahs.map((a, i) => ({ n: a.numberInSurah, arabic: clean(a.text, n, a.numberInSurah), english: en.ayahs[i].text, audio: (au.ayahs[i] || {}).audio || null })) };
}

// ---------- Duas: from the Qur'an only, so every word is fetched from the verified text above ----------
const DUAS = [
  ['2:201', 'Good in this life and the next', 'Any time; a complete dua'],
  ['20:114', 'Increase me in knowledge', 'Before study or learning'],
  ['21:87', 'The dua of Yunus', 'In distress or regret'],
  ['3:8', 'Keep our hearts steady', 'For steadfastness in faith'],
  ['7:23', 'The dua of Adam', 'Seeking forgiveness'],
  ['14:40', 'Make me steadfast in prayer', 'For your salah and your family'],
  ['25:74', 'Comfort in family', 'For spouse and children'],
  ['17:24', 'Mercy for parents', 'For your mother and father'],
  ['28:24', 'In need of good', 'When you need provision or help'],
  ['2:286', 'Do not burden us', 'When things feel heavy']
];
async function duas() {
  await guard();
  const out = await Promise.all(DUAS.map(async ([ref, title, when]) => { try { return { ...(await ayah(ref)), title, when }; } catch (e) { return null; } }));
  return { duas: out.filter(Boolean), source: QSRC, note: 'Text fetched from the Qur\'an; translation Saheeh International.' };
}

// ---------- Dhikr: verification layer ----------
// Every formulation corresponds to one narration in Sahih al-Bukhari (all graded sahih), with its exact number, and the
// count it gives (null = the narration gives no number: free count). Authentic variations are kept as separate,
// individually sourced formulations, never merged. The Arabic of each phrase was checked against the Arabic text of the
// cited narration (tests/religious-audit.js); the narration itself is fetched live (fawazahmed0 hadith-api, Muhsin Khan).
const HAPI = 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/eng-bukhari';
const PH = {
  tasbih: ['SubhanAllah', 'سُبْحَانَ اللَّهِ', 'Glory be to Allah'],
  tahmid: ['Alhamdulillah', 'الْحَمْدُ لِلَّهِ', 'All praise is for Allah'],
  takbir: ['Allahu Akbar', 'اللَّهُ أَكْبَرُ', 'Allah is the Greatest'],
  wabihamdihi: ['SubhanAllahi wa bihamdihi', 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ', 'Glory be to Allah and praise be to Him'],
  azim: ['SubhanAllahil-Azim', 'سُبْحَانَ اللَّهِ الْعَظِيمِ', 'Glory be to Allah, the Magnificent'],
  tahlil: ["La ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamd, wa huwa 'ala kulli shay'in qadir", 'لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَىٰ كُلِّ شَيْءٍ قَدِيرٌ', 'None has the right to be worshipped but Allah alone, without partner; His is the dominion and His is the praise, and He has power over all things']
};
const st = (k, count) => ({ k, count });
const DHIKR = [
  { id: 'after_salah', title: 'After every prayer', when: 'After each obligatory prayer', steps: [st('tasbih', 33), st('tahmid', 33), st('takbir', 33)], ref: 843, key: 'thirty three',
    note: 'The companions differed on the count; the Prophet ﷺ clarified: say them until there are thirty-three of each.',
    variants: [{ id: 'after_salah_10', title: 'Ten of each', steps: [st('tasbih', 10), st('tahmid', 10), st('takbir', 10)], ref: 6329, key: 'ten times', note: 'Another authentic narration in Sahih al-Bukhari gives ten of each after every prayer.' }] },
  { id: 'before_sleep', title: 'Before sleep', when: 'When going to bed', steps: [st('takbir', 34), st('tasbih', 33), st('tahmid', 33)], ref: 3705, key: 'thirty-four',
    note: 'Taught to Ali and Fatimah (may Allah be pleased with them): Allahu Akbar 34 times, SubhanAllah 33 and Alhamdulillah 33.',
    variants: [{ id: 'before_sleep_6318', title: 'Thirty-three of each', steps: [st('takbir', 33), st('tasbih', 33), st('tahmid', 33)], ref: 6318, key: 'go to your beds', note: 'In this narration of the same event each is said 33 times; Ibn Sirin added that the tasbih is 34.' }] },
  { id: 'subhanallahi_wa_bihamdihi', title: 'Daily remembrance', when: 'One hundred times in a day', steps: [st('wabihamdihi', 100)], ref: 6405, note: 'Whoever says it one hundred times a day has his sins forgiven, even if they are like the foam of the sea.' },
  { id: 'two_words', title: 'Light on the tongue', when: 'Any time; no number is given', steps: [st('wabihamdihi', null), st('azim', null)], ref: 6682, key: 'two words', note: 'Two phrases light on the tongue, heavy in the Balance and beloved to the Most Merciful. Also narrated in Bukhari 6406 (with the phrases in the other order) and 7563.', also: [6406, 7563] },
  { id: 'tahlil', title: 'Tahlil', when: 'One hundred times in a day', steps: [st('tahlil', 100)], ref: 6403, note: 'Its reward equals freeing ten slaves; one hundred good deeds are written, one hundred sins removed, and it is a protection from Shaytan that day until evening.' }
];
async function hadith(n, key) {
  const j = await getJSON(`${HAPI}/${n}.json`, 30 * 864e5); const h = (j.hadiths || [])[0];
  if (!h || +h.hadithnumber !== +n) throw err(502, 'hadith_mismatch');
  const full = String(h.text).replace(/\s+/g, ' ').trim(); let text = full;
  if (full.length > 700) { const at = key ? full.indexOf(key) : -1; const st = at > 0 ? Math.max(0, full.lastIndexOf('. ', at - 160) + 2) : 0; text = (st > 0 ? '… ' : '') + full.slice(st, st + 640) + (st + 640 < full.length ? ' …' : ''); }
  return { collection: 'Sahih al-Bukhari', number: n, grade: 'Sahih', text, link: `https://sunnah.com/bukhari:${n}`, source: 'hadith-api (Muhsin Khan translation)' };
}
const shape = d => ({ ...d, steps: d.steps.map(x => { const [phrase, arabic, meaning] = PH[x.k]; return { phrase, arabic, meaning, count: x.count }; }) });
async function withSource(d) { let src = null; try { src = await hadith(d.ref, d.key); } catch (e) {} return { ...shape(d), source: src || { collection: 'Sahih al-Bukhari', number: d.ref, grade: 'Sahih', link: `https://sunnah.com/bukhari:${d.ref}`, text: null } }; }
async function dhikr() {
  await guard();
  return { dhikr: await Promise.all(DHIKR.map(async d => ({ ...(await withSource(d)), variants: await Promise.all((d.variants || []).map(withSource)) }))),
    note: 'Wording, counts and references are fixed and checked; Freya never generates them. For rulings, ask a qualified scholar.' };
}

// ---------- Spiritual Support ----------
const SUPPORT = ['94:5', '94:6', '13:28', '2:286', '65:3', '39:53', '2:153', '2:186', '3:173'];
async function support() {
  await guard();
  const ayat = (await Promise.all(SUPPORT.map(r => ayah(r).catch(() => null)))).filter(Boolean);
  return { ayat, source: QSRC, help: [{ name: 'Samaritans', detail: 'Free, 24/7, any reason', tel: '116123', label: '116 123' }, { name: 'Emergency', detail: 'If you or someone is in danger', tel: '999', label: '999' }] };
}
const verseOfDay = () => { const all = [...SUPPORT, ...DUAS.map(d => d[0])]; return all[Math.floor(Date.now() / 864e5) % all.length]; };

// ---------- Salah: honest records ----------
async function selfReports(since) { return db(`deen_logs?select=ref,day,created_at&kind=eq.salah_self&day=gte.${since}`).catch(() => []); }
function shift(date, d) { const x = new Date(date + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); }
function classify(log, self) {
  if (log && DONE.includes(log.status) && log.evidence && log.evidence !== 'self') return { record: 'verified', label: (log.evidence === 'masjid' ? 'Camera-assisted record · masjid photo' : 'Camera-assisted record') + (log.status === 'qada' ? ' · qada' : '') };
  if (self) return { record: 'self', label: 'Self-reported' };
  if (log && log.status === 'missed') return { record: 'told', label: 'You told Freya you missed it' };
  return null;
}
async function today() {
  const profile = await guard();
  const { getSchedule } = require('./_prayer'); let sc = null, needsLocation = false, unavailable = false;
  try { sc = await getSchedule(profile); } catch (e) { needsLocation = e.code === 'no_location'; unavailable = e.code === 'masjid_unavailable'; }
  const L = sc ? sc.now : require('./_prayer').nowIn(profile.salah_tz && require('./_prayer').validTz(profile.salah_tz) ? profile.salah_tz : 'UTC');
  const hs = await db('habits?select=id,name&kind=eq.prayer&active=eq.true');
  const logs = hs.length ? await db(`habit_logs?select=habit_id,day,status,evidence&day=gte.${shift(L.date, -6)}&habit_id=in.(${hs.map(h => h.id).join(',')})`) : [];
  const selfs = await selfReports(shift(L.date, -6));
  const byKey = (day, p) => { const h = hs.find(x => x.name.toLowerCase() === p); return h && logs.find(l => l.habit_id === h.id && l.day === day); };
  const now = L.min, t = sc && sc.today;
  const prayers = NAMES.map((p, i) => {
    const pt = t && t.prayers && t.prayers[p]; const start = pt ? pt.adhan : null, jamaah = pt && pt.iqamah ? pt.iqamah : null;
    const end = !t ? null : p === 'fajr' ? (t.sunrise || null) : i < 4 ? t.prayers[NAMES[i + 1]].adhan : null;
    const c = classify(byKey(L.date, p), selfs.some(s => s.day === L.date && s.ref === p));
    let state = c ? c.record : !start ? 'unknown' : now < toMin(start) ? 'later' : (end ? now < toMin(end) : true) ? 'now' : 'no_record';
    const label = c ? c.label : { later: 'Later', now: end ? `Now · until ${end}` : 'Now', no_record: 'No record', unknown: '' }[state];
    return { prayer: p, name: p === 'dhuhr' && t && t.jumuah && t.jumuah.length ? "Dhuhr · Jumu'ah" : cap(p), start, jamaah, jumuah: p === 'dhuhr' && t ? t.jumuah || null : null, state, label };
  });
  const week = [...Array(7)].map((_, k) => { const day = shift(L.date, k - 6); return { day, prayers: NAMES.map(p => { const c = classify(byKey(day, p), selfs.some(s => s.day === day && s.ref === p)); return c ? c.record : 'none'; }) }; });
  return { prayers, week, next: sc && sc.next, needsLocation, unavailable, tz: sc ? sc.tz : null, source: sc ? sc.source.label : null, location: sc ? sc.source.location : null, source_note: sc ? sc.source.note || null : null, travelling: !!(sc && sc.travelling), prefs: sc ? sc.prefs : require('./_prayer').prefs(profile), mosque: sc ? sc.mosque : null, style: STYLES.includes(profile.deen_style) ? profile.deen_style : 'balanced' };
}
async function home() {
  await guard();
  const [t, last, j] = await Promise.all([today(), db('deen_logs?select=ref,data,created_at&kind=eq.quran&order=id.desc&limit=1').catch(() => []), journey(8)]);
  let v = null; try { v = await ayah(verseOfDay()); } catch (e) {}
  return { ...t, reading: last[0] ? { surah: last[0].data.surah, name: last[0].data.name, ayah: last[0].data.ayah } : null, verse: v, journey: j.items };
}

// Freya records a self-report (his word, labelled as such; never upgraded to "verified"). Only once the prayer has started.
async function selfReport({ prayer } = {}) {
  const profile = await guard(); prayer = String(prayer || '').toLowerCase(); if (!NAMES.includes(prayer)) return { ok: false, error: 'Which prayer?' };
  let sc; try { sc = await require('./_prayer').getSchedule(profile); } catch (e) { return { ok: false, error: 'Set your location first, so I know when prayers start where you are.' }; } const L = sc.now;
  if (sc && sc.today && L.min < toMin(sc.today.prayers[prayer].adhan)) return { ok: false, error: `${cap(prayer)} hasn't started yet.` };
  const ex = await db(`deen_logs?select=id&kind=eq.salah_self&ref=eq.${prayer}&day=eq.${L.date}`);
  if (!ex.length) await db('deen_logs', { method: 'POST', body: { kind: 'salah_self', ref: prayer, data: { note: 'Self-reported to Freya' }, day: L.date } });
  return { ok: true, prayer, record: 'self', say: `${cap(prayer)} noted as self-reported.` };
}

const KINDS = ['quran', 'dhikr', 'dua', 'reflection', 'journey'];
async function log(b = {}) {
  await guard(); const kind = String(b.kind || ''); if (!KINDS.includes(kind)) return { ok: false, error: 'bad_kind' };
  const d = b.data && typeof b.data === 'object' ? b.data : {}, data = {};
  if (kind === 'quran') { const s = Math.round(+d.surah), a = Math.round(+d.ayah); if (!(s >= 1 && s <= 114 && a >= 1 && a <= 286)) return { ok: false, error: 'bad_ref' }; Object.assign(data, { surah: s, ayah: a, name: String(d.name || '').slice(0, 60) }); }
  if (kind === 'dhikr') { const n = Math.round(+d.count); if (!(n >= 1 && n <= 10000)) return { ok: false, error: 'bad_count' }; Object.assign(data, { id: String(d.id || '').slice(0, 40), title: String(d.title || '').slice(0, 80), count: n }); }
  if (kind === 'dua') Object.assign(data, { ref: String(d.ref || '').slice(0, 10), title: String(d.title || '').slice(0, 80) });
  if (kind === 'reflection' || kind === 'journey') { const t = String(d.text || '').trim().slice(0, 1200); if (t.length < 2) return { ok: false, error: 'empty' }; data.text = t; if (d.by === 'freya') data.by = 'freya'; }
  if (kind === 'quran') { // one "continue reading" row per day, moved forward
    const L = london(), ex = await db(`deen_logs?select=id&kind=eq.quran&day=eq.${L.date}&order=id.desc&limit=1`);
    if (ex.length) { await db(`deen_logs?id=eq.${ex[0].id}`, { method: 'PATCH', body: { data, ref: data.surah + ':' + data.ayah } }); return { ok: true, kind }; }
  }
  await db('deen_logs', { method: 'POST', body: { kind, ref: data.ref || (data.surah ? data.surah + ':' + data.ayah : data.id || null), data } });
  return { ok: true, kind };
}
async function setStyle({ style } = {}) { await guard(); if (!STYLES.includes(style)) return { ok: false, error: 'bad_style' }; await setProfile('deen_style', style); return { ok: true, style }; }

// My Deen Journey: what happened, in words. No scores, streaks or percentages.
async function journey(limit = 30) {
  const rows = await db(`deen_logs?select=id,kind,ref,data,day,created_at&kind=neq.salah_self&order=id.desc&limit=${Math.min(60, limit)}`).catch(() => []);
  const progs = await db("las_programs?select=id,topic,syllabus,status,updated_at&status=neq.archived&order=updated_at.desc&limit=20").catch(() => []);
  const RE = /\b(quran|qur'an|hadith|sunnah|tafsir|fiqh|islam|islamic|seerah|aqeedah|aqidah|salah|dua|dhikr|tajweed|arabic|prophet|deen)\b/i;
  const words = r => r.kind === 'quran' ? `Read Surah ${r.data.name || r.data.surah}, up to ayah ${r.data.ayah}` : r.kind === 'dhikr' ? `${r.data.title || 'Dhikr'}: ${r.data.count} remembrances` : r.kind === 'dua' ? `Made the dua "${r.data.title}" (Qur'an ${r.data.ref})` : r.data.text;
  const items = rows.map(r => ({ id: r.id, kind: r.kind, day: r.day, text: words(r), by: r.data.by || null }));
  const learning = progs.filter(p => RE.test(p.topic)).map(p => ({ id: p.id, title: (p.syllabus && p.syllabus.title) || p.topic, status: p.status }));
  return { items, learning };
}

async function contextLine() {
  try {
    const p = await getProfile(); if (!require('./_neuro').islamicOn(p || {})) return '';
    const t = await today(); const rec = t.prayers.filter(x => ['verified', 'self', 'told'].includes(x.state)).map(x => `${x.name} (${x.label})`).join(', ') || 'nothing recorded yet';
    return `Deen: accountability style ${t.style}. Today's records: ${rec}. A prayer with no record is NOT a missed prayer: never assume or say it was missed.`;
  } catch (e) { return ''; }
}

module.exports = { guard, today, home, ayah, quranIndex, surah, duas, dhikr, support, selfReport, log, setStyle, journey, contextLine, STYLES, DUAS, DHIKR, PH, SUPPORT, _setFetch: f => { _fetch = f; cache.clear(); } };
