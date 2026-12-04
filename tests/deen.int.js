// Deen against the local stack: Islamic Mode gate (on vs off accounts), honest salah records (verified / self-reported /
// no record; never assumed missed), Quran + duas from the verified API (stubbed here), dhikr sources checked by number,
// journey without scores, style, nudge governor, isolation.
const D = require('../api/_db'), DN = require('../api/_deen'), LIFE = require('../api/_life');
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? ' :: ' + x : '')); } };
const A = { uid: 'a1500000-0000-4000-8000-0000000000a1', owner: false, role: 'tester', name: 'Isl on Tester', first: 'Isl' };
const B = { uid: 'a1500000-0000-4000-8000-0000000000a0', owner: false, role: 'tester', name: 'Isl off Tester', first: 'Isl' };
const J = o => ({ ok: true, status: 200, json: async () => o });
const urls = [];
const AY = r => ({ number: 1, text: 'AR ' + r, numberInSurah: +r.split(':')[1], surah: { number: +r.split(':')[0], englishName: 'Surah' + r.split(':')[0] } });
DN._setFetch(async u => { urls.push(u);
  let m;
  if ((m = u.match(/\/ayah\/(\d+:\d+)\/editions/))) return J({ data: [AY(m[1]), { ...AY(m[1]), text: 'EN ' + m[1] }] });
  if (/\/surah$/.test(u)) return J({ data: [{ number: 1, englishName: 'Al-Faatiha', englishNameTranslation: 'The Opening', name: 'سورة الفاتحة', numberOfAyahs: 7, revelationType: 'Meccan' }] });
  if ((m = u.match(/\/surah\/(\d+)\/editions/))) { const ay = [1, 2, 3].map(n => ({ numberInSurah: n, text: 'A' + n })); return J({ data: [{ englishName: 'Al-Ikhlaas', englishNameTranslation: 'Sincerity', name: 'سورة الإخلاص', revelationType: 'Meccan', ayahs: ay }, { ayahs: ay.map(a => ({ ...a, text: 'E' + a.numberInSurah })) }, { ayahs: ay.map(a => ({ ...a, audio: 'https://cdn/a' + a.numberInSurah + '.mp3' })) }] }); }
  if ((m = u.match(/eng-bukhari\/(\d+)\.json/))) return J({ hadiths: [{ hadithnumber: +m[1] === 6403 ? 9999 : +m[1], text: 'Narrated ... ' + m[1] }] });
  return { ok: false, status: 404, json: async () => ({}) };
});
(async () => {
  // ---- Islamic Mode OFF account: nothing Deen is reachable ----
  await D.runAs(B, async () => {
    await D.setProfile('neuro_islamic_mode', 'false');
    for (const [n, f] of [['home', () => DN.home()], ['quran', () => DN.surah(1)], ['duas', () => DN.duas()], ['self report', () => DN.selfReport({ prayer: 'fajr' })], ['log', () => DN.log({ kind: 'reflection', data: { text: 'x y' } })]]) {
      let st = 0; try { await f(); } catch (e) { st = e.status; } ok(st === 403, 'Islamic Mode off: ' + n + ' is refused', st);
    }
    ok((await DN.contextLine()) === '', 'Islamic Mode off: Freya gets no Deen context');
  });
  // ---- Islamic Mode ON account ----
  await D.runAs(A, async () => {
    await D.setProfile('neuro_islamic_mode', 'true');
    const have = await D.db('habits?select=id&kind=eq.prayer'); if (!have.length) await D.db('habits', { method: 'POST', body: ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map((name, i) => ({ name, kind: 'prayer', sort: i + 1 })) });
    await D.db('deen_logs?id=gte.0', { method: 'DELETE' });
    const hs = await D.db('habits?select=id,name&kind=eq.prayer'); await D.db(`habit_logs?habit_id=in.(${hs.map(h => h.id).join(',')})`, { method: 'DELETE' });
    // no location set: nothing is assumed (no default city, no owner masjid), times are not invented
    await D.setProfile('salah_location', ''); await D.setProfile('mosque_slug', ''); await D.setProfile('travel_location', '');
    let t0 = await DN.today();
    ok(t0.needsLocation === true && t0.prayers.every(p => !p.start), 'no location: Deen asks for one and shows no made-up times', JSON.stringify(t0.prayers[0]));
    ok(!/Tyseley|Al Furqan|MahmudSabir|London/.test(JSON.stringify(t0)), 'no location: no owner masjid or default city leaks in');
    const r0 = await DN.selfReport({ prayer: 'dhuhr' }); ok(r0.ok === false, 'no location: self-report refused until times exist');
    // a user in Karachi (UTC+5, Karachi method, Hanafi Asr chosen)
    await D.setProfile('salah_location', JSON.stringify({ lat: 24.8607, lng: 67.0011, tz: 'Asia/Karachi', label: 'Karachi, Sindh, Pakistan' }));
    await D.setProfile('salah_method', 'KARACHI'); await D.setProfile('salah_asr', 'hanafi');
    const PR = require('../api/_prayer'), L = PR.nowIn('Asia/Karachi');
    let t = await DN.today();
    ok(t.tz === 'Asia/Karachi' && /Karachi/.test(t.source) && /Hanafi Asr/.test(t.source) && t.location === 'Karachi, Sindh, Pakistan', 'times are for the user\'s own city, method and Asr school, with the source shown', t.source + ' | ' + t.location);
    const ref = PR.calcTimes(L.y, L.m, L.d, 24.8607, 67.0011, 'Asia/Karachi', { method: 'KARACHI', asr: 'hanafi' });
    ok(t.prayers.find(p => p.prayer === 'asr').start === ref.asr && t.prayers.every(p => p.jamaah == null), "calculated times only: no jama'ah is ever invented", ref.asr);
    ok(t.prayers.length === 5 && t.prayers.every(p => p.start && /^\d\d:\d\d$/.test(p.start)), 'five prayers with start times', JSON.stringify(t.prayers[0]));
    ok(t.prayers.every(p => 'jamaah' in p), "each prayer carries a jama'ah field (null when the masjid has none)");
    ok(t.prayers.every(p => p.state !== 'missed' && !/missed/i.test(p.label)), 'nothing is ever assumed missed', t.prayers.map(p => p.label).join('|'));
    const past = t.prayers.filter(p => p.state === 'no_record');
    ok(past.every(p => p.label === 'No record'), 'past prayers with no record say "No record"');
    // verified record
    const fajr = hs.find(h => h.name === 'Fajr');
    await D.db('habit_logs', { method: 'POST', body: { habit_id: fajr.id, day: L.date, status: 'jamaah', evidence: 'masjid', verified_at: new Date().toISOString() } });
    // self-report on a prayer that has started (fajr has always started by afternoon; use whichever is started)
    const started = t.prayers.filter(p => p.state !== 'later' && p.prayer !== 'fajr').map(p => p.prayer)[0];
    const notStarted = t.prayers.find(p => p.state === 'later');
    if (started) { const r = await DN.selfReport({ prayer: started }); ok(r.ok && r.record === 'self', 'self-report recorded as self-reported', JSON.stringify(r)); await DN.selfReport({ prayer: started }); ok((await D.db(`deen_logs?select=id&kind=eq.salah_self&ref=eq.${started}`)).length === 1, 'self-report is not duplicated'); }
    if (notStarted) { const r = await DN.selfReport({ prayer: notStarted.prayer }); ok(r.ok === false, 'cannot self-report a prayer that has not started'); }
    t = await DN.today();
    const f = t.prayers.find(p => p.prayer === 'fajr');
    ok(f.state === 'verified' && /Camera-assisted record/.test(f.label) && /masjid/.test(f.label), 'verified record is labelled "Camera-assisted record · at the masjid"', f.label);
    if (started) { const s = t.prayers.find(p => p.prayer === started); ok(s.state === 'self' && s.label === 'Self-reported', 'self-reported record is labelled separately', s.label); }
    ok(t.week.length === 7 && t.week[6].day === L.date && t.week[6].prayers[0] === 'verified', 'week view: records only, no totals');
    ok(!JSON.stringify(t).match(/score|percent|streak/i), 'no scores, percentages or streaks in the Deen payload');
    // self-report never upgrades to verified and verification still possible
    const habitRow = (await D.db(`habit_logs?select=habit_id&day=eq.${L.date}&habit_id=in.(${hs.map(h => h.id).join(',')})`)).length;
    ok(habitRow === 1, 'self-reports never write to the evidence tracker', habitRow);
    // Quran / duas / dhikr from sources
    const s = await DN.surah(112); ok(s.ayahs.length === 3 && s.ayahs[0].english === 'E1' && s.ayahs[0].audio && s.source.translation === 'Saheeh International', 'surah from the verified API with translation and audio');
    let bad = 0; try { await DN.surah(115); } catch (e) { bad = e.status; } ok(bad === 400, 'surah 115 rejected');
    const d = await DN.duas(); ok(d.duas.length === DN.DUAS.length && d.duas.every(x => x.arabic.startsWith('AR ') && x.english.startsWith('EN ') && /quran\.com/.test(x.link)), 'every dua is fetched from the Qur\'an text, with a link');
    const x = await DN.dhikr(); const tah = x.dhikr.find(y => y.id === 'tahlil');
    { const by = id => x.dhikr.find(y => y.id === id), cnt = d => d.steps.map(z => z.count).join();
      ok(cnt(by('before_sleep')) === '34,33,33' && by('before_sleep').ref === 3705 && by('before_sleep').variants[0].ref === 6318 && cnt(by('before_sleep').variants[0]) === '33,33,33', 'bedtime dhikr: 34 takbir (Bukhari 3705), with the authentic 33-each narration (6318) kept as its own variant');
      ok(cnt(by('after_salah')) === '33,33,33' && by('after_salah').steps[0].phrase === 'SubhanAllah' && by('after_salah').variants[0].ref === 6329 && cnt(by('after_salah').variants[0]) === '10,10,10', 'post-salah: tasbih, tahmid, takbir 33 each (843); ten-each narration (6329) kept');
      ok(by('two_words').ref === 6682 && by('two_words').steps.map(z => z.phrase).join('|') === 'SubhanAllahi wa bihamdihi|SubhanAllahil-Azim' && by('two_words').steps.every(z => z.count === null), 'Light on the Tongue: wording in the order of Bukhari 6682, no invented count');
      ok(by('tahlil').steps[0].count === 100 && /wahdahu la sharika lah/.test(by('tahlil').steps[0].phrase), 'Tahlil: full wording, 100 a day (6403)');
      ok(x.dhikr.every(d => d.steps.every(z => z.arabic && z.phrase && z.meaning) && d.source.grade === 'Sahih' && d.source.collection === 'Sahih al-Bukhari'), 'every dhikr has Arabic, transliteration, meaning, collection, number and grade'); }
    ok(x.dhikr.filter(y => y.source.text).length === DN.DHIKR.length - 1 && tah.source.text === null && /sunnah\.com\/bukhari:6403/.test(tah.source.link), 'dhikr sources checked by number: a mismatched narration is dropped, never shown');
    const sp = await DN.support(); ok(sp.ayat.length === DN.SUPPORT.length && sp.help.some(h => h.tel === '116123'), 'spiritual support: verified ayat and real helplines');
    // journey + logs
    ok((await DN.log({ kind: 'quran', data: { surah: 112, ayah: 2, name: 'Al-Ikhlaas' } })).ok, 'reading position saved');
    await DN.log({ kind: 'quran', data: { surah: 112, ayah: 3, name: 'Al-Ikhlaas' } });
    ok((await D.db('deen_logs?select=id&kind=eq.quran')).length === 1, 'one continue-reading row per day, moved forward');
    ok((await DN.log({ kind: 'dhikr', data: { id: 'after_salah', title: 'After every prayer', count: 99 } })).ok, 'dhikr session saved');
    ok((await DN.log({ kind: 'reflection', data: { text: 'Grateful for Fajr in jama\'ah today', by: 'freya' } })).ok, 'reflection saved');
    ok((await DN.log({ kind: 'score', data: {} })).ok === false, 'unknown kinds refused');
    const j = await DN.journey(); ok(j.items.length === 3 && j.items.some(i => /Al-Ikhlaas, up to ayah 3/.test(i.text)) && j.items.some(i => /99 remembrances/.test(i.text)) && !j.items.some(i => i.kind === 'salah_self'), 'journey in words, without salah tallies', JSON.stringify(j.items.map(i => i.text)));
    const h = await DN.home(); ok(h.reading && h.reading.ayah === 3 && h.verse && h.verse.arabic, 'home: continue reading + verse of the day');
    ok((await DN.setStyle({ style: 'firm' })).ok && (await DN.today()).style === 'firm', 'accountability style saved');
    ok((await DN.setStyle({ style: 'harsh' })).ok === false, 'only gentle / balanced / firm');
    const cl = await DN.contextLine(); ok(/style firm/.test(cl) && /NOT a missed prayer/.test(cl), 'Freya context: style + never-assume-missed rule', cl);
    // ---- nudge governor ----
    await D.setProfile('nudge_log', '[]'); await D.setProfile('nudge_level', 'fewer'); await D.setProfile('private_until', '');
    const day = new Date(); day.setUTCHours(12, 0, 0, 0); const T = +day; // 12:00 UTC = 12:00 UK in winter
    const g1 = await LIFE.governor({ priority: 'high', tag: 'money-low' }, T); ok(g1.ok, 'first heads-up passes');
    ok((await LIFE.governor({ priority: 'high', tag: 'commit' }, T + 5 * 6e4)).reason === 'cooldown', 'cooldown between heads-ups');
    ok((await LIFE.governor({ priority: 'high', tag: 'money-low' }, T + 30 * 6e4)).reason === 'duplicate_topic', 'same topic not repeated within hours');
    ok((await LIFE.governor({ priority: 'high', tag: 'a' }, T + 30 * 6e4)).ok && (await LIFE.governor({ priority: 'high', tag: 'b' }, T + 60 * 6e4)).ok, 'different topics after the cooldown pass');
    ok((await LIFE.governor({ priority: 'high', tag: 'c' }, T + 90 * 6e4)).reason === 'daily_limit', 'daily limit respected ("fewer" = 3)');
    ok((await LIFE.governor({ priority: 'critical', tag: 'x' }, T + 91 * 6e4)).ok, 'critical alerts always pass');
    await D.setProfile('nudge_log', '[]');
    const night = new Date(day); night.setUTCHours(23, 30); ok((await LIFE.governor({ priority: 'high', tag: 'n' }, +night)).reason === 'quiet_hours', 'quiet hours hold heads-ups');
    await D.setProfile('private_until', new Date(T + 36e5).toISOString()); ok((await LIFE.governor({ priority: 'high', tag: 'p' }, T)).reason === 'private', 'private mode holds heads-ups');
    await D.setProfile('private_until', ''); await D.setProfile('nudge_log', '[]'); await D.setProfile('nudge_level', 'normal');
    globalThis.__aRows = (await D.db('deen_logs?select=id')).map(r => r.id);
  });
  // ---- isolation ----
  await D.runAs(B, async () => {
    await D.setProfile('neuro_islamic_mode', 'true');
    const rows = await D.db('deen_logs?select=id'); ok(!rows.some(r => globalThis.__aRows.includes(r.id)), "another account never sees these Deen records");
    const j = await DN.journey(); ok(!j.items.some(i => /Grateful for Fajr/.test(i.text)), 'not in their journey');
    await D.setProfile('neuro_islamic_mode', 'false');
  });
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
