// Salah alerts: preferences and the deterministic "what is due now" rule used by the 5-minute cron.
const P = require('../api/_prayer');
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? ' :: ' + JSON.stringify(x) : '')); } };
const today = { prayers: { fajr: { adhan: '06:10', iqamah: '06:40' }, dhuhr: { adhan: '12:05', iqamah: '12:30' }, asr: { adhan: '13:50' }, maghrib: { adhan: '15:55', iqamah: '16:00' }, isha: { adhan: '17:40', iqamah: '19:30' } } };
const due = (al, hm, logged, t = today) => P.salahAlertsDue(P.alertPrefs({ salah_alerts: JSON.stringify(al) }), t, P.toMin(hm), new Set(logged || []), 'Al-Furqan');
ok(!P.alertPrefs({}).set && P.alertPrefs({}).start === false, 'off by default (nothing sent until switched on)');
ok(P.salahAlertsDue(P.alertPrefs({}), today, P.toMin('06:12'), new Set()).length === 0, 'no alerts with no preferences');
const st = due({ start: true }, '06:12'); ok(st.length === 1 && st[0].key === 'sa-start' && /Fajr has begun \(06:10\)/.test(st[0].msg.body), 'start alert inside the window', st);
ok(due({ start: true }, '06:09').length === 0 && due({ start: true }, '06:25').length === 0, 'no start alert before the time or after its 15-minute window');
const ad = due({ start: true, advance: 10 }, '12:00'); ok(ad.length === 1 && ad[0].key === 'sa-adv' && /in 5 min/.test(ad[0].msg.title), 'advance reminder 10 minutes before (cron 5 min later says 5 min)', ad);
ok(due({ advance: 10 }, '11:54').length === 0, 'advance reminder not sent too early');
const jm = due({ jamaah: true, jamaah_before: 15 }, '12:20'); ok(jm.length === 1 && jm[0].key === 'sa-jam' && /12:30 · Al-Furqan/.test(jm[0].msg.body), "jama'ah reminder from the masjid's own time", jm);
ok(due({ jamaah: true }, '14:00').length === 0, "no jama'ah reminder where the masjid gives no jama'ah time (never invented)");
ok(due({ start: true }, '06:12', ['fajr']).length === 0, 'no alert for a prayer already recorded');
ok(due({ start: true, prayers: ['isha'] }, '06:12').length === 0 && due({ start: true, prayers: ['isha'] }, '17:41').length === 1, 'per-prayer choice respected');
const jt = { ...today, jumuah: ['13:15', '14:00'] }; const j = due({ start: true, jamaah: true }, '12:06', [], jt); ok(j.length === 1 && /Jumu'ah today at 13:15 and 14:00/.test(j[0].msg.body), "Friday: Jumu'ah times instead of a dhuhr jama'ah", j);
const moved = { prayers: { ...today.prayers, fajr: { adhan: '06:30', iqamah: '07:00' } } };
ok(due({ start: true }, '06:12', [], moved).length === 0 && due({ start: true }, '06:31', [], moved).length === 1, 'changed times (location, method or timetable) reschedule automatically');
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
