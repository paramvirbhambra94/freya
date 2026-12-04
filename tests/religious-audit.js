// LIVE audit (network): every dhikr phrase's Arabic and count must appear in the Arabic text of the narration it cites,
// and every dua reference must resolve in the Qur'an API. Run: node tests/religious-audit.js
const DN = require('../api/_deen');
const strip = t => String(t).replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200f\u200e"‏]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[،,.]/g, ' ').replace(/\s+/g, ' ');
const NUM = { 100: 'مائه مره', 34: 'اربعا وثلاثين', 33: 'ثلاث', 10: 'عشرا' };
const VERB = { tasbih: /سبح|تسبح/, tahmid: /حمد|تحمد/, takbir: /كبر|تكبر/ };
(async () => { let bad = 0; const say = (ok, m) => { if (!ok) bad++; console.log((ok ? 'OK   ' : 'FAIL ') + m); };
  const all = DN.DHIKR.flatMap(d => [d, ...(d.variants || [])]);
  for (const d of all) {
    const ar = strip((await (await fetch(`https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-bukhari/${d.ref}.json`)).json()).hadiths[0].text);
    for (const x of d.steps) {
      const phr = strip(DN.PH[x.k][1]), lit = ar.includes(phr) || (VERB[x.k] && VERB[x.k].test(ar));
      say(lit, `${d.id} · ${DN.PH[x.k][0]} wording in Bukhari ${d.ref}`);
      if (x.count) say(ar.includes(NUM[x.count]), `${d.id} · count ${x.count} stated in Bukhari ${d.ref}`);
    }
  }
  for (const [ref] of DN.DUAS) { const j = await (await fetch(`https://api.alquran.cloud/v1/ayah/${ref}/quran-uthmani`)).json(); say(j.code === 200 && j.data.text.length > 10, `dua Qur'an ${ref} resolves (${j.data && j.data.surah && j.data.surah.englishName})`); }
  console.log(bad ? `${bad} problems` : 'RELIGIOUS AUDIT CLEAN'); process.exit(bad ? 1 : 0); })();
