// LIVE cross-check (network): our deterministic calculation vs AlAdhan for cities worldwide, methods and Asr schools.
// Run: node tests/salah-aladhan.js   (tolerance 3 minutes; AlAdhan is the reference the directive asked to evaluate)
const P = require('../api/_prayer');
const CASES = [
  ['London', 51.5074, -0.1278, 'Europe/London', 'MWL', 3, 'standard'], ['Birmingham (Hanafi)', 52.4486, -1.848, 'Europe/London', 'MWL', 3, 'hanafi'],
  ['New York', 40.7128, -74.006, 'America/New_York', 'ISNA', 2, 'standard'], ['Karachi', 24.8607, 67.0011, 'Asia/Karachi', 'KARACHI', 1, 'hanafi'],
  ['Makkah', 21.4225, 39.8262, 'Asia/Riyadh', 'MAKKAH', 4, 'standard'], ['Cairo', 30.0444, 31.2357, 'Africa/Cairo', 'EGYPT', 5, 'standard'],
  ['Jakarta', -6.2088, 106.8456, 'Asia/Jakarta', 'SINGAPORE', 11, 'standard'], ['Sydney', -33.8688, 151.2093, 'Australia/Sydney', 'MWL', 3, 'standard'],
  ['Istanbul', 41.0082, 28.9784, 'Europe/Istanbul', 'TURKEY', 13, 'standard'], ['Dubai', 25.2048, 55.2708, 'Asia/Dubai', 'DUBAI', 16, 'standard'], ['Oslo (high latitude)', 59.9139, 10.7522, 'Europe/Oslo', 'MWL', 3, 'standard']
];
const day = process.argv[2] || '2026-12-04', [y, m, d] = day.split('-').map(Number);
(async () => { let bad = 0;
  for (const [name, lat, lng, tz, method, aMethod, asr] of CASES) {
    const ours = P.calcTimes(y, m, d, lat, lng, tz, { method, asr });
    const j = await (await fetch(`https://api.aladhan.com/v1/timings/${String(d).padStart(2, '0')}-${String(m).padStart(2, '0')}-${y}?latitude=${lat}&longitude=${lng}&method=${aMethod}&school=${asr === 'hanafi' ? 1 : 0}&timezonestring=${tz}`)).json();
    const T = j.data.timings, diffs = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map(k => [k, ours[k.toLowerCase()], T[k].slice(0, 5)]);
    const worst = Math.max(...diffs.map(([, a, b]) => Math.abs(P.toMin(a) - P.toMin(b))));
    if (worst > 3) bad++;
    console.log(`${worst <= 3 ? 'OK  ' : 'FAIL'} ${name} (${method}, ${asr} Asr) max diff ${worst} min  ` + diffs.map(([k, a, b]) => `${k} ${a}/${b}`).join(' '));
  }
  console.log(bad ? bad + ' cities off' : 'ALADHAN CROSS-CHECK CLEAN'); process.exit(bad ? 1 : 0); })();
