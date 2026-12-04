/* Neuro label standards (t214u, 4 Dec): one place for interface wording.
   - NL.tc(s): Title Case for short labels (headings, buttons, nav, status, chips). Body text is never touched.
   - NL.KIND / NL.conf(): the four evidence categories and confidence chips, formatted at render time
     (stored data is unchanged).
   - A light observer applies NL.tc to label elements as they render, so dynamically generated
     labels follow the same rule. Captions, chat text and inputs are excluded. */
(function () {
  'use strict';
  var MINOR = /^(a|an|the|and|but|or|nor|for|of|on|in|to|at|by|vs|via|per|as|with|from|into|over)$/;
  function word(w, first, last) {
    if (!/^[a-z][a-z'’]*$/.test(w)) return w;                 // leave numbers, units, symbols, mixed case
    if (!first && !last && MINOR.test(w)) return w;
    return w.charAt(0).toUpperCase() + w.slice(1);
  }
  function tc(s) {
    if (!s) return s;
    var parts = String(s).split(/(\s+|[:·—–(),]\s*)/), out = [], seg = true, n = parts.length;
    for (var i = 0; i < n; i++) {
      var p = parts[i];
      if (!p) { out.push(p); continue; }
      if (/^(\s+|[:·—–(),]\s*)$/.test(p)) { out.push(p); if (/[:·—–(]/.test(p)) seg = true; continue; }
      var rest = parts.slice(i + 1).join('');
      var last = !/[a-z0-9]/i.test(rest) || /^[\s]*[:·—–)]/.test(rest);
      out.push(word(p, seg, last)); seg = false;
    }
    return out.join('');
  }
  var KIND = { fact: 'Observed Data', observation: 'Observed Data', inferred: 'Inferred Insight', pattern: 'Inferred Insight',
    opinion: 'Inferred Insight', assumption: 'Unverified Assumption', general: 'General Knowledge',
    recommendation: 'Recommendation', statement: 'User Statement' };
  function conf(c) { c = String(c || '').trim(); return c ? tc(c.replace(/\s*confidence$/i, '')) + ' Confidence' : ''; }

  var SEL = 'h1,h2,h3,h4,button,summary,[role=tab],.nx-k,.nx-tag,.nx-title,.nx-sheet-head,.nx-rvhead,.nx-fp-k,' +
    '.ls-k2,.dn-k,.dn-k2,.fx-k,.fx-k2,.pz-title,.pz-h3,.pz-tag,.pz-k,.lf-h3,.vl-head,.vl-chip,.chip,.mhead,.shead,.nhead,.att-head';
  var SKIP = '#captions,#cam-cap,textarea,input,select,[contenteditable],[data-notc],.msg,.bubble,code,pre';
  function ok(el) {
    var t = (el.textContent || '').trim();
    if (!t || t.length > 48 || /[?.!…]$/.test(t) && !/…$/.test(t)) return false;
    return t.split(/\s+/).length <= 6;
  }
  function apply(el) {
    if (!el || el.nodeType !== 1 || el.closest(SKIP) || !ok(el)) return;
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), n;
    while ((n = w.nextNode())) {
      var p = n.parentElement; if (p && p !== el && p.closest(SKIP)) continue;
      var v = tc(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v;
    }
  }
  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.matches && root.matches(SEL)) apply(root);
    var l = root.querySelectorAll ? root.querySelectorAll(SEL) : [];
    for (var i = 0; i < l.length; i++) apply(l[i]);
    var up = root.parentElement && root.parentElement.closest(SEL); if (up) apply(up);
  }
  var q = new Set(), sched = false;
  function flush() { sched = false; q.forEach(scan); q.clear(); }
  function start() {
    scan(document.body);
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) {
        var m = ms[i], t = m.type === 'characterData' ? m.target.parentElement : m.target;
        if (!t || t.closest && t.closest('#captions,#cam-cap')) continue;
        if (m.type === 'childList') m.addedNodes.forEach(function (a) { if (a.nodeType === 1) q.add(a); else if (a.parentElement) q.add(a.parentElement); });
        else q.add(t);
      }
      if (q.size && !sched) { sched = true; (window.queueMicrotask || setTimeout)(flush); }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  window.NL = { tc: tc, KIND: KIND, conf: conf, SEL: SEL, SKIP: SKIP };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
