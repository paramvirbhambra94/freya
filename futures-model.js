// FUTURES scenario model (shared by the server and the browser, so what-if levers re-run the same maths live).
// Monte Carlo over each route: chance of success adjusted by what he can actually put in (hours, savings, time),
// outcome drawn from a success/fail spread with noise. Seeded, so the same inputs always give the same picture.
// This is scenario modelling from stated parameters, not prediction; every count reported is a run actually done.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FuturesModel = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : (v != null && v !== '' && isFinite(+v) ? +v : d));
  function rng(seed) { // mulberry32
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hash(s) { let h = 2166136261; s = String(s || ''); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function gauss(r) { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  const LEVERS = [
    { key: 'hours_per_week', label: 'Hours a week', min: 0, max: 60, step: 1, unit: 'h' },
    { key: 'savings_per_month', label: 'Put aside a month', min: 0, max: 3000, step: 25, unit: '£' },
    { key: 'timeline_months', label: 'Timeline', min: 1, max: 60, step: 1, unit: 'mo' },
    { key: 'risk_appetite', label: 'Risk appetite', min: 0, max: 100, step: 5, unit: '%' }
  ];
  function normLevers(l, d) {
    l = l || {}; d = d || {};
    const out = {};
    for (const L of LEVERS) out[L.key] = clamp(num(l[L.key], num(d[L.key], L.key === 'timeline_months' ? 12 : L.key === 'risk_appetite' ? 50 : 0)), L.min, L.max);
    return out;
  }
  // Route parameters are clamped so a bad model output can never produce absurd numbers.
  function normRoute(r) {
    const sv = num(r.success_value, 0), fv = num(r.fail_value, 0);
    return {
      name: String(r.name || 'Route').slice(0, 80),
      p_success: clamp(num(r.p_success, 0.5), 0.01, 0.99),
      success_value: sv, fail_value: fv,
      months_to_result: clamp(num(r.months_to_result, num(r.time_months, 6)), 0.25, 120),
      volatility: clamp(num(r.volatility, 0.3), 0, 1),
      hours_per_week: clamp(num(r.hours_per_week, 0), 0, 80),
      savings_per_month: clamp(num(r.savings_per_month, 0), 0, 100000)
    };
  }
  // How the levers move a route's chance of working.
  function adjustedP(rt, lv) {
    let p = rt.p_success;
    const fit = (have, need) => need <= 0 ? 1 : clamp(0.35 + 0.65 * Math.min(have / need, 1.6), 0.35, 1.2);
    p *= fit(lv.hours_per_week, rt.hours_per_week);
    p *= fit(lv.savings_per_month, rt.savings_per_month);
    const t = lv.timeline_months / rt.months_to_result; // less time than it needs = less likely to land by then
    p *= t >= 1 ? Math.min(1.1, 1 + 0.05 * Math.log2(t)) : Math.pow(clamp(t, 0.05, 1), 0.8);
    return clamp(p, 0.01, 0.99);
  }
  function pct(sorted, q) { if (!sorted.length) return 0; const i = clamp((sorted.length - 1) * q, 0, sorted.length - 1), lo = Math.floor(i), hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); }
  function simulate(routes, levers, opts) {
    opts = opts || {};
    const runs = clamp(Math.round(num(opts.runs, 2000)), 50, 20000);
    const lv = normLevers(levers, opts.defaults);
    const appetite = lv.risk_appetite / 100;
    const seed = num(opts.seed, hash(JSON.stringify(routes.map(r => r.name))));
    const out = routes.map((raw, idx) => {
      const rt = normRoute(raw), r = rng(seed + idx * 7919);
      const p = adjustedP(rt, lv);
      const spread = Math.abs(rt.success_value - rt.fail_value) || Math.max(1, Math.abs(rt.success_value) * 0.5);
      const vals = new Array(runs); let wins = 0;
      for (let i = 0; i < runs; i++) {
        const win = r() < p; if (win) wins++;
        vals[i] = (win ? rt.success_value : rt.fail_value) + gauss(r) * rt.volatility * spread * 0.25;
      }
      vals.sort((a, b) => a - b);
      const mean = vals.reduce((s, v) => s + v, 0) / runs;
      const p10 = pct(vals, 0.1), p50 = pct(vals, 0.5), p90 = pct(vals, 0.9);
      // Lower appetite punishes a bad downside harder.
      const score = mean - (1 - appetite) * 1.2 * Math.max(0, mean - p10);
      const bins = 16, lo = vals[0], hi = vals[runs - 1], w = (hi - lo) / bins || 1, hist = new Array(bins).fill(0);
      for (const v of vals) hist[Math.min(bins - 1, Math.floor((v - lo) / w))]++;
      return { name: rt.name, runs, p_success: Math.round(wins / runs * 1000) / 10, p_model: Math.round(p * 1000) / 10, mean, p10, p50, p90, score, hist, lo, hi };
    });
    const ranked = out.slice().sort((a, b) => b.score - a.score);
    ranked.forEach((r, i) => { r.rank = i + 1; });
    return { runs_total: runs * routes.length, runs_per_route: runs, levers: lv, routes: out, winner: ranked[0] ? ranked[0].name : null };
  }
  function fmt(v, unit) {
    const n = Math.round(+v || 0), neg = n < 0, a = Math.abs(n);
    if (unit === '£') return (neg ? '−' : '') + '£' + a.toLocaleString('en-GB');
    return (neg ? '−' : '') + (Math.abs(v) < 100 ? Math.round(Math.abs(v) * 10) / 10 : a).toLocaleString('en-GB') + (unit ? ' ' + unit : '');
  }
  // Plain-English account of what moved between two runs (Freya reads this out when he drags a lever).
  function explain(before, after, unit) {
    if (!before || !after) return '';
    const f = v => fmt(v, unit);
    const lines = [];
    const changed = LEVERS.filter(L => before.levers[L.key] !== after.levers[L.key]).map(L => `${L.label.toLowerCase()} ${before.levers[L.key]}→${after.levers[L.key]}${L.unit === '%' ? '%' : ' ' + L.unit}`);
    if (changed.length) lines.push('Changed ' + changed.join(', ') + '.');
    after.routes.forEach((a, i) => {
      const b = before.routes[i]; if (!b) return;
      const dp = Math.round((a.p_success - b.p_success) * 10) / 10;
      if (Math.abs(dp) >= 2) lines.push(`${a.name}: chance ${b.p_success}% → ${a.p_success}%, likely outcome ${f(b.p50)} → ${f(a.p50)}.`);
    });
    if (before.winner !== after.winner) lines.push(`The lead changed: ${after.winner} now wins (was ${before.winner}).`);
    else if (lines.length) lines.push(`${after.winner} still wins.`);
    return lines.join(' ') || 'No meaningful change.';
  }
  return { simulate, explain, fmt, normLevers, normRoute, adjustedP, LEVERS, hash };
});
