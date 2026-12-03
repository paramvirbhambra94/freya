// FUTURES section API (scoped to the signed-in user; owner-only data sources are gated inside _futures).
const { readBody } = require('./_db');
const { requireAuth, withUser } = require('./_auth');
const F = require('./_futures');

module.exports = withUser(async (req, res) => {
  if (!(await requireAuth(req, res))) return;
  try {
    if (req.method === 'GET') {
      const q = req.query || {};
      if (q.view === 'due') { const rows = await F.dueSummary(); return res.status(200).json({ due: rows.length, items: rows.map(r => ({ id: r.id, question: r.question, chosen: r.chosen, next_checkin: r.next_checkin })) }); }
      if (q.view === 'opener') return res.status(200).json(await F.opener());
      if (q.view === 'bank') return res.status(200).json(await F.bankView());
      if (q.view === 'session') return res.status(200).json(await require('./_fsession').op({ op: 'get' }));
      if (q.view === 'task') return res.status(200).json(await require('./_seamless').get(String(q.id || '')));
      if (q.view === 'get') { const r = await F.get(q.id); return res.status(r.ok ? 200 : 404).json(r); }
      return res.status(200).json(await F.list());
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const b = await readBody(req);
    const SX = require('./_seamless');
    const A = { clarify: F.clarify, analyse: x => F.analyse(x), save: F.save, checkin: F.checkin, remove: x => F.remove(x.id), archive: F.archive,
      session: x => require('./_fsession').op(x),
      // Async build: start (deduped: the same question + answers while one is running returns that task), then run it
      // inside this function's 60s budget while the client polls real progress and Freya keeps talking.
      analyse_start: x => { const question = String(x.question || '').slice(0, 600), answers = (Array.isArray(x.answers) ? x.answers : []).slice(0, 6);
        return SX.start({ kind: 'futures', args: { question, answers, levers: x.levers || null }, dedupe: 'futures:' + require('crypto').createHash('sha1').update(question + JSON.stringify(answers)).digest('hex').slice(0, 20) }); },
      task_run: x => SX.runTask(String(x.id || '')).then(t => ({ ok: true, task: t && { id: t.id, status: t.status } })),
      task_cancel: x => SX.cancel(String(x.id || '')) }[b.action];
    if (!A) return res.status(400).json({ error: 'Unknown action' });
    return res.status(200).json(await A(b));
  } catch (e) {
    if (e.status === 401) return res.status(401).json({ error: 'Unlock first' });
    if (e.ownerOnly || e.status === 403) return res.status(403).json({ error: 'Not available on this account.' });
    return res.status(502).json({ error: /no_gemini_key/.test(e.message) ? 'Freya\'s reasoning is not configured here.' : /timeout|abort/i.test(e.message) ? 'That took too long. Try again.' : 'Futures engine error' });
  }
});
