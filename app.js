// F.R.E.Y.A. client: Gemini Live voice, memory tools, onboarding wrap-up, ambient visuals.
const $ = id => document.getElementById(id);
const orb = $('orb'), statusEl = $('status'), herEl = document.querySelector('#captions .her'), himEl = document.querySelector('#captions .him');
const WS_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let forceOnboarding = new URLSearchParams(location.search).has('onboarding');

const h = new Date().getHours();
// Who is signed in (set from /api/auth/status). Until we know, the owner's wording is used (his app is unchanged).
window.freyaUser = window.freyaUser || null;
const ME = () => (window.freyaUser && window.freyaUser.first) || 'Eesah';
const OWNER = () => !window.freyaUser || window.freyaUser.owner !== false;
// Other accounts: cues and tool results reach Freya gender-neutral (their first name, never "he/him/his").
// ---------- OpenAI Realtime adapter: speaks the same message shapes as the Gemini Live socket, so every existing
// tool, cue, caption and orb state works unchanged. Key never reaches the app: it gets a 10-minute client secret.
const b64ToI16 = b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Int16Array(u.buffer); };
const i16ToB64 = a => { const u = new Uint8Array(a.buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const up24 = b => { const a = b64ToI16(b), n = Math.floor(a.length * 1.5), o = new Int16Array(n); for (let i = 0; i < n; i++) { const x = i / 1.5, k = Math.floor(x), f = x - k; o[i] = (a[k] || 0) * (1 - f) + (a[Math.min(k + 1, a.length - 1)] || 0) * f; } return i16ToB64(o); };
// Voice latency, measured on the device: end of his speech (server VAD) -> her first audio, and tool round trips.
// Batched to the server (numbers only, no audio or words) so real-world latency can be reported honestly.
const VSTATS = [];
function vstat(x) { VSTATS.push({ ...x, at: Date.now() }); if (VSTATS.length >= 6) vflush(); }
function vflush() { if (!VSTATS.length || typeof authed === 'undefined' || !authed) return; const samples = VSTATS.splice(0); fetch('/api/state', { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ action: 'sx_voice_metric', samples }) }).catch(() => {}); }
window.freyaVoiceStats = () => VSTATS.slice();
class OAISock {
  constructor(j) {
    this.readyState = 0; this.pend = []; this.lastImg = 0; this.ready = false;
    const ws = this.ws = new WebSocket('wss://api.openai.com/v1/realtime?model=' + encodeURIComponent(j.model), ['realtime', 'openai-insecure-api-key.' + j.token]);
    ws.onopen = () => { this.readyState = 1; this.onopen && this.onopen(); };
    ws.onerror = e => { this.onerror && this.onerror(e); };
    ws.onclose = e => { this.readyState = 3; this.onclose && this.onclose(e); };
    ws.onmessage = ev => { try { this.recv(JSON.parse(ev.data)); } catch (e) {} };
  }
  emit(m) { this.onmessage && this.onmessage({ data: JSON.stringify(m) }); }
  out(m) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  recv(e) {
    switch (e.type) {
      case 'session.created': case 'session.updated': if (!this.ready) { this.ready = true; this.emit({ setupComplete: {} }); } break;
      case 'input_audio_buffer.speech_started': this.truncate(); this.emit({ serverContent: { interrupted: true } }); break;
      case 'input_audio_buffer.speech_stopped': setBusy(true); this.tStop = performance.now(); break; // orb: thinking while her reply forms
      case 'response.created': setBusy(true); break;
      case 'response.output_item.added': if (e.item && e.item.type === 'message') { this.cur = { id: e.item.id, t0: 0, ms: 0 }; } break;
      case 'conversation.item.input_audio_transcription.completed': if (e.transcript) this.emit({ serverContent: { inputTranscription: { text: e.transcript } } }); break;
      case 'response.output_audio.delta': if (this.tStop || this.tTool) { const now = performance.now(); vstat(this.tTool ? { kind: 'after_tool', ms: Math.round(now - this.tTool), tool_ms: this.toolMs || null } : { kind: 'turn', ms: Math.round(now - this.tStop) }); this.tStop = 0; this.tTool = 0; this.toolMs = 0; } if (this.cur) { if (!this.cur.t0) this.cur.t0 = performance.now(); this.cur.ms += (e.delta || '').length * 3 / 4 / 48; } this.emit({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: e.delta } }] } } }); break;
      case 'response.output_audio_transcript.delta': this.emit({ serverContent: { outputTranscription: { text: e.delta } } }); break;
      case 'response.function_call_arguments.done': { let args = {}; try { args = JSON.parse(e.arguments || '{}'); } catch (x) {} this.pend.push({ id: e.call_id, name: e.name, args }); break; }
      case 'response.done': if (this.cur && this.cur.ms) this.cur.done = true; if (this.pend.length) { this.tCall = performance.now(); this.tStop = 0; } if (this.pend.length) this.emit({ toolCall: { functionCalls: this.pend.splice(0) } }); else this.emit({ serverContent: { turnComplete: true } }); break;
      case 'error': console.warn('realtime:', e.error && e.error.message); if (e.error && /expired|invalid_api_key|session/.test(e.error.code || '')) this.close(4000, 'realtime_' + e.error.code); break;
    }
  }
  // Barge-in: tell the server how much of her reply was actually heard, so her memory of the turn matches what he heard.
  truncate() { const c = this.cur; this.cur = null; if (!c || !c.t0) return; const heard = Math.max(0, Math.min(c.ms, performance.now() - c.t0)); if (heard >= c.ms - 50) return; this.out({ type: 'conversation.item.truncate', item_id: c.id, content_index: 0, audio_end_ms: Math.floor(heard) }); }
  say(text, respond) { this.out({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } }); if (respond) this.out({ type: 'response.create' }); }
  image(data, mime) { if (Date.now() - this.lastImg < 2000) return; this.lastImg = Date.now(); this.out({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_image', image_url: `data:${mime || 'image/jpeg'};base64,${data}` }] } }); }
  send(d) {
    let m; try { m = JSON.parse(d); } catch (e) { return; }
    if (m.setup) return;
    const ri = m.realtimeInput;
    if (ri && ri.audio) return this.out({ type: 'input_audio_buffer.append', audio: up24(ri.audio.data) });
    if (ri && ri.video) return this.image(ri.video.data, ri.video.mimeType);
    if (ri && typeof ri.text === 'string') return this.say(ri.text, true);
    if (m.clientContent) { (m.clientContent.turns || []).forEach(t => (t.parts || []).forEach(p => { if (p.text) this.say(p.text, false); else if (p.inlineData) this.image(p.inlineData.data, p.inlineData.mimeType); })); if (m.clientContent.turnComplete) this.out({ type: 'response.create' }); return; }
    if (m.toolResponse) { if (this.tCall) { this.toolMs = Math.round(performance.now() - this.tCall); this.tCall = 0; } this.tTool = performance.now(); (m.toolResponse.functionResponses || []).forEach(f => this.out({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: f.id, output: typeof (f.response && f.response.result) === 'string' ? f.response.result : JSON.stringify(f.response || {}) } })); this.out({ type: 'response.create' }); }
  }
  close(c, r) { try { this.ws.close(c || 1000, r); } catch (e) {} }
}
const NEUTRAL = s => { const n = ME() && ME() !== 'there' ? ME() : 'the user', N = n.toUpperCase();
  return String(s).replace(/\bhimself\b/g, 'themselves').replace(/\b[Hh]e's\b/g, n + "'s").replace(/\b[Hh]e'd\b/g, n + ' would').replace(/\b[Hh]e'll\b/g, n + ' will')
    .replace(/\b[Hh]is\b/g, n + "'s").replace(/\bHIS\b/g, N + "'S").replace(/\b[Hh]im\b/g, n).replace(/\bHIM\b/g, N).replace(/\b[Hh]e\b/g, n).replace(/\bHE\b/g, N); };
const neutralWire = d => { if (OWNER() || typeof d !== 'string' || /^\{"realtimeInput":\{"(audio|video)"/.test(d)) return d;
  try { const o = JSON.parse(d), cue = t => typeof t === 'string' && t.startsWith('(') ? NEUTRAL(t) : t; // only app-written cues; the user's own words are never touched
    if (o.realtimeInput && typeof o.realtimeInput.text === 'string') o.realtimeInput.text = cue(o.realtimeInput.text);
    else if (o.clientContent && o.clientContent.turns) o.clientContent.turns.forEach(t => (t.parts || []).forEach(p => { if (typeof p.text === 'string') p.text = cue(p.text); }));
    else if (o.toolResponse && o.toolResponse.functionResponses) o.toolResponse.functionResponses.forEach(f => { const r = f.response; if (r) for (const k of ['result', 'output']) if (typeof r[k] === 'string') r[k] = NEUTRAL(r[k]); });
    else return d;
    return JSON.stringify(o); } catch (e) { return d; } };
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let greeting = (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + ', Eesah.';
// One calm line under her name, chosen once per open to suit the time of day (never the same twice running).
const LINES = {
  morning: ["I'm here whenever you're ready.", 'What are we building today?', "Let's make today count.", 'Where shall we start?', "Talk to me, I'm listening."],
  afternoon: ['What are we building today?', "Talk to me, I'm listening.", "Let's use the day well.", "I'm here whenever you're ready.", "What's on your mind?"],
  evening: ['Your evening, your pace.', "I'm here whenever you're ready.", 'How did today treat you?', "Talk to me, I'm listening.", "Let's close the day well."],
  night: ["Late one. I'm still here.", 'Your night, your pace.', "Talk to me, I'm listening.", "What's on your mind?"]
};
const dayLine = (() => {
  const set = LINES[h >= 22 || h < 5 ? 'night' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'];
  let prev = ''; try { prev = localStorage.getItem('freyaLine') || ''; } catch (e) {}
  const pool = set.filter(l => l !== prev), pick = pool[Math.floor(Math.random() * pool.length)] || set[0];
  try { localStorage.setItem('freyaLine', pick); } catch (e) {}
  return pick;
})();
let micMuted = false, micSrc = null; // see freyaMic below
const setStatus = t => { if (micMuted && t === 'Listening…') t = 'Muted · type to talk, or unmute'; statusEl.textContent = t; };
const setState = s => { if (s === 'listening' && micMuted) s = 'muted'; orb.dataset.state = s; document.body.dataset.fstate = s; window.dispatchEvent(new Event('freya-state')); };
const setBusy = b => { document.body.classList.toggle('busy', !!b); window.dispatchEvent(new Event('freya-state')); };
let idleMsg = greeting + '\n' + dayLine; // two calm lines: greeting, then her invitation
setStatus(idleMsg);

// ---------- her volume (remembered; quieter at night 22:00–07:00) ----------
let outGain = null, resumeHandle = null, lastPlayEnd = 0;
const isNight = () => { const h = new Date().getHours(); return h >= 22 || h < 7; };
const volKey = () => isNight() ? 'freyaVolNight' : 'freyaVol';
function curVol() { const v = parseFloat(localStorage.getItem(volKey())); return isNaN(v) ? (isNight() ? 0.25 : 0.5) : Math.max(0, Math.min(1, v)); }
function setVol(v) {
  v = Math.max(0, Math.min(1, Math.round(v * 100) / 100)); localStorage.setItem(volKey(), String(v));
  if (outGain && outCtx && !(window.freyaSalah && freyaSalah.on())) outGain.gain.setTargetAtTime(v, outCtx.currentTime, 0.05);
  const r = document.getElementById('volr'); if (r) r.value = Math.round(v * 100);
  return v;
}
let ws = null, micCtx = null, micStream = null, micNode = null, outCtx = null, analyser = null;
let nextTime = 0, sources = new Set(), active = false, connecting = false, model = null, mode = 'companion';
let briefPending = new URLSearchParams(location.search).has('brief');
let debriefPending = new URLSearchParams(location.search).get('debrief');
let pendingAction = null;
let checkinPending = new URLSearchParams(location.search).has('checkin');
let pendingText = '', pendingCue = ''; // typed before the session was connected: sent as soon as she is ready
// Android shell (FREYA app): native bridge for alarms + wake word. Absent in a normal browser.
const APP = (() => { try { return !!(window.FreyaAndroid && window.FreyaAndroid.isApp()); } catch (e) { return false; } })();
let wakePending = APP && new URLSearchParams(location.search).has('wake');
let nudgePending = APP ? String(new URLSearchParams(location.search).get('nudge') || '').slice(0, 200) : '';
// Floating panel over other apps (Android overlay): compact layout.
if (APP) document.body.classList.add('app');
if (APP && new URLSearchParams(location.search).has('mini')) document.body.classList.add('mini');
let micLevel = 0, outLevel = 0, retries = 0, finishing = null, onboardingState = { configured: false, status: null, plan: null };

// ---------- live captions: ONE shared, fixed-height subtitle strip used on every screen ----------
// Her words appear progressively, paced to the audio actually playing (Web Audio clock), in two-line segments that
// replace each other instead of growing. The strip has a fixed size and floats above the nav, so speech never moves
// the orb, cards, buttons or the page, and never scrolls anything. Full transcripts still go to History (pushTurn).
let herTimer, himTimer, toastTimer, newHerTurn = true, newHimTurn = true;
const capBox = document.getElementById('captions');
if (capBox && !document.body.classList.contains('mini')) document.body.appendChild(capBox); // out of the page flow
const CAP = (() => {
  const S = { text: '', words: [], k: 0, seg: 0, a0: null, aT: 0, t0: 0, done: false, cut: false, iv: 0 };
  const live = () => { if (capBox) capBox.classList.toggle('live', herEl.classList.contains('on') || himEl.classList.contains('on')); };
  const fits = (el, t) => { el.textContent = t; return el.scrollHeight <= el.clientHeight + 2; };
  function elapsed() { // seconds of her speech that have actually played
    if (S.a0 != null && outCtx) return Math.max(0, outCtx.currentTime - S.a0);
    return Math.max(0, (performance.now() - S.t0) / 1000 - 0.25); // no audio (muted / silent): wall clock
  }
  function step() {
    const complete = S.done || S.cut, all = S.text.split(/\s+/).filter(Boolean);
    const ready = complete || /[\s.!?,;:…"')]$/.test(S.text) ? all.length : Math.max(0, all.length - 1); // never show half a word
    const rate = S.aT > 0.8 ? Math.min(28, Math.max(8, S.text.length / S.aT)) : 15; // chars per second of audio
    let want = S.cut ? S.k : Math.floor(elapsed() * rate), n = 0, k = 0;
    for (; k < ready; k++) { n += all[k].length + 1; if (n > want + 2) break; }
    if (S.done && S.a0 != null && outCtx && outCtx.currentTime >= S.a0 + S.aT - 0.05) k = ready; // audio finished: show the end
    if (S.done && S.a0 == null && elapsed() * rate >= S.text.length) k = ready;
    if (k > S.k) {
      for (let i = S.k; i < k; i++) { // add word by word; when two lines are full, the next segment replaces this one
        if (!fits(herEl, all.slice(S.seg, i + 1).join(' ')) && i > S.seg) { S.seg = i; fits(herEl, all[i]); }
      }
      S.k = k; herEl.classList.add('on'); live();
    }
    if (S.k >= ready && (complete)) { clearInterval(S.iv); S.iv = 0; clearTimeout(herTimer); herTimer = setTimeout(() => { herEl.classList.remove('on'); live(); }, S.cut ? 1500 : 2600); }
  }
  const run = () => { if (!S.iv) S.iv = setInterval(step, 80); };
  return {
    her(text, fresh) {
      if (fresh) { Object.assign(S, { text: '', k: 0, seg: 0, a0: null, aT: 0, t0: performance.now(), done: false, cut: false }); herEl.textContent = ''; }
      S.text += text; clearTimeout(herTimer); run();
    },
    audio(start, dur) { if (S.a0 == null) S.a0 = start; S.aT += dur; },
    done() { S.done = true; run(); },
    cut() { S.cut = true; run(); },
    him(text, append, fadeMs) { // what he said: one line, newest words kept in view
      const t = (append ? (himEl.dataset.full || '') + text : text).replace(/\s+/g, ' ').trimStart(); himEl.dataset.full = t;
      let w = t.split(' '), i = 0; while (i < w.length - 1 && !fits(himEl, (i ? '… ' : '') + w.slice(i).join(' '))) i++;
      himEl.classList.add('on'); live(); clearTimeout(himTimer); himTimer = setTimeout(() => { himEl.classList.remove('on'); live(); }, fadeMs || 7000);
    },
    clear() { clearInterval(S.iv); S.iv = 0; Object.assign(S, { text: '', k: 0, seg: 0, a0: null, aT: 0, done: false, cut: false }); herEl.classList.remove('on'); himEl.classList.remove('on'); live(); },
    state: () => ({ shown: herEl.textContent, k: S.k, words: S.text.split(/\s+/).filter(Boolean).length, done: S.done })
  };
})();
window.freyaCaptions = CAP;
function caption(el, text, append, fadeMs) { if (el === herEl) CAP.her(text, !append); else CAP.him(text, append, fadeMs); }
function clearCaptions() { CAP.clear(); }
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
}

// ---------- conversation memory: every turn saved as it happens (survives drops, kills, offline) ----------
const newSid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const readLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
let conv = readLS('freyaConv', {}), turnQ = readLS('freyaTurnQ', []), contInfo = null, wokeBy = false;
let himBuf = '', herBuf = '', turnN = 0, flushT = null, flushing = false;
const saveConv = () => writeLS('freyaConv', conv);
// The floating panel and the main app are separate WebViews sharing this storage: always merge, never overwrite.
function syncQ() { const seen = new Set(), out = []; for (const t of readLS('freyaTurnQ', []).concat(turnQ)) if (!seen.has(t.cid)) { seen.add(t.cid); out.push(t); } turnQ = out; return turnQ; }
addEventListener('storage', e => { if (e.key === 'freyaConv' && !active) conv = readLS('freyaConv', conv); });
function pushTurn(role, text) {
  text = String(text || '').replace(/\s+/g, ' ').trim(); if (!text || !conv.sid || mode === 'guest') return; // guest chats are not his memory
  syncQ();
  turnQ.push({ sid: conv.sid, mode, cid: conv.sid + '.' + Date.now().toString(36) + '.' + (++turnN), role, text: text.slice(0, 4000), at: new Date().toISOString() });
  if (turnQ.length > 400) turnQ = turnQ.slice(-400);
  conv.at = Date.now(); saveConv(); writeLS('freyaTurnQ', turnQ);
  clearTimeout(flushT); flushT = setTimeout(() => flushTurns(), 1200);
}
let lastHerQ = null; // a question she asked that he hasn't answered yet (so it can be answered later in text)
const flushHim = () => { if (himBuf.trim()) { pushTurn('user', himBuf); lastHerQ = null; } himBuf = ''; };
const flushHer = () => { const t = herBuf.trim(); if (t) { pushTurn('freya', t); const m = t.match(/[^.!?]*\?\s*$/); lastHerQ = m && m[0].trim().length > 8 ? { text: m[0].trim(), sid: conv.sid, at: Date.now() } : null; } herBuf = ''; };
const sendMem = (body, keepalive) => fetch('/api/memory', { method: 'POST', keepalive: !!keepalive, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
async function flushTurns(extra, keepalive) {
  if (flushing) { if (extra) setTimeout(() => flushTurns(extra, keepalive), 800); return; }
  flushing = true;
  try {
    syncQ();
    while (turnQ.length) {
      const sid = turnQ[0].sid, batch = []; let size = 0;
      for (const t of turnQ) { if (t.sid !== sid) continue; size += t.text.length + 120; if (batch.length && (batch.length >= 40 || size > 40000)) break; batch.push(t); }
      const r = await sendMem({ action: 'turns', session: sid, mode: batch[0].mode, turns: batch.map(({ cid, role, text, at }) => ({ cid, role, text, at })), camera: !!(window.freyaEyes && freyaEyes.on()) }, keepalive);
      if (!r.ok) break;
      const done = new Set(batch.map(t => t.cid)); syncQ(); turnQ = turnQ.filter(t => !done.has(t.cid)); writeLS('freyaTurnQ', turnQ);
    }
    if (extra && extra.session) await sendMem({ action: 'turns', turns: [], ...extra }, keepalive);
  } catch (e) {} finally { flushing = false; }
}
function endConv(reason, keepalive) {
  flushHim(); flushHer();
  if (!conv.sid) return;
  conv.ended = reason; conv.at = Date.now(); saveConv();
  flushTurns({ session: conv.sid, ended: reason }, keepalive);
}
addEventListener('online', () => flushTurns());
const MINI = document.body.classList.contains('mini') || new URLSearchParams(location.search).has('mini');
addEventListener('pagehide', () => { if (active) endConv(MINI ? 'panel' : 'killed', true); else if (turnQ.length) flushTurns(null, true); });
if (turnQ.length) setTimeout(() => flushTurns(), 3000);

// ---------- audio ----------
const WORKLET = `class P extends AudioWorkletProcessor{constructor(){super();this.b=new Int16Array(1600);this.i=0}
process(inp){const c=inp[0]&&inp[0][0];if(c){for(let k=0;k<c.length;k++){const s=Math.max(-1,Math.min(1,c[k]));this.b[this.i++]=s<0?s*0x8000:s*0x7fff;
if(this.i===this.b.length){this.port.postMessage(this.b.buffer,[this.b.buffer]);this.b=new Int16Array(1600);this.i=0}}}return true}}
registerProcessor('pcm16',P);`;
// Same output (16 kHz PCM16, 1600-sample chunks) from any input rate: box-filter + decimate (fine for speech).
const WORKLET_RS = `class P extends AudioWorkletProcessor{constructor(){super();this.r=sampleRate/16000;this.t=0;this.a=0;this.n=0;this.b=new Int16Array(1600);this.i=0}
process(inp){const c=inp[0]&&inp[0][0];if(c){for(let k=0;k<c.length;k++){this.a+=c[k];this.n++;this.t+=1;if(this.t>=this.r){this.t-=this.r;const s=Math.max(-1,Math.min(1,this.a/this.n));this.a=0;this.n=0;this.b[this.i++]=s<0?s*0x8000:s*0x7fff;
if(this.i===this.b.length){this.port.postMessage(this.b.buffer,[this.b.buffer]);this.b=new Int16Array(1600);this.i=0}}}}return true}}
registerProcessor('pcm16',P);`;
function b64FromBuf(buf) {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
const salahOn = () => !!(window.freyaSalah && freyaSalah.on());
function playPcm(b64) {
  if (salahOn()) return; // salah mode: completely silent, whatever arrives
  if (!outCtx) return; // session already closed: drop late audio
  const bin = atob(b64), n = bin.length >> 1, f = new Float32Array(n);
  for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v & 0x8000) v -= 0x10000; f[i] = v / 32768; }
  const buf = outCtx.createBuffer(1, n, 24000); buf.copyToChannel(f, 0);
  const src = outCtx.createBufferSource(); src.buffer = buf; src.connect(analyser);
  const t = Math.max(nextTime, outCtx.currentTime + 0.05);
  src.start(t); nextTime = t + buf.duration; CAP.audio(t, buf.duration);
  sources.add(src);
  src.onended = () => { sources.delete(src); if (!sources.size) lastPlayEnd = performance.now(); if (!sources.size && active) { setState('listening'); setStatus(mode === 'onboarding' ? 'Setting you up · listening…' : 'Listening…'); checkFinish(); } };
  setBusy(false); setState('speaking'); setStatus('Speaking…');
}
// ---------- audio guard: her voice must never silently die (e.g. when the camera starts on Android) ----------
// If the output context gets suspended/interrupted, resume it; if its clock freezes while she has audio queued, rebuild it.
let guardCT = -1, guardStuck = 0;
function buildOut() {
  // iOS Safari / home-screen app: use the device's native rate (24 kHz buffers are resampled by Web Audio). Android keeps 24 kHz.
  outCtx = IOS ? new (window.AudioContext || window.webkitAudioContext)() : new AudioContext({ sampleRate: 24000 }); outCtx.resume().catch(() => {});
  analyser = outCtx.createAnalyser(); analyser.fftSize = 256;
  outGain = outCtx.createGain(); outGain.gain.value = salahOn() ? 0 : curVol(); analyser.connect(outGain); outGain.connect(outCtx.destination);
  outCtx.onstatechange = () => { if (active && outCtx && outCtx.state !== 'running' && outCtx.state !== 'closed') outCtx.resume().catch(() => {}); };
}
function rebuildOut(why) {
  const old = outCtx; guardStuck = 0; guardCT = -1;
  sources.forEach(x => { try { x.stop(); } catch (e) {} }); sources.clear(); nextTime = 0;
  buildOut(); try { old && old.close(); } catch (e) {}
  try { console.log('[freya] audio output rebuilt:', why); } catch (e) {}
}
window.freyaAudio = {
  // Re-bind her output to the phone's current audio route (called right after the camera starts, while she's quiet).
  rebind: () => { if (!active || !outCtx) return; if (sources.size) { outCtx.resume().catch(() => {}); return; } rebuildOut('camera'); },
  kick: () => { try { outCtx && outCtx.resume(); micCtx && micCtx.resume(); } catch (e) {} },
  mute: on => { if (outGain && outCtx) { const g = outGain.gain; g.cancelScheduledValues(outCtx.currentTime); g.value = on ? 0 : curVol(); } if (on) stopPlayback(); },
  state: () => outCtx ? { state: outCtx.state, t: outCtx.currentTime, queued: sources.size } : null,
  _rebuild: rebuildOut
};
setInterval(() => {
  if (!active || !outCtx) { guardStuck = 0; guardCT = -1; return; }
  if (outCtx.state === 'suspended' || outCtx.state === 'interrupted') outCtx.resume().catch(() => {});
  if (micCtx && (micCtx.state === 'suspended' || micCtx.state === 'interrupted')) micCtx.resume().catch(() => {});
  if (sources.size && outCtx.currentTime === guardCT) { if (++guardStuck >= 3) rebuildOut('clock stalled'); }
  else guardStuck = 0;
  guardCT = outCtx.currentTime;
}, 700);
function stopPlayback() {
  sources.forEach(s => { try { s.stop(); } catch (e) {} }); sources.clear(); nextTime = 0; lastPlayEnd = performance.now();
  if (active) { setState('listening'); setStatus('Listening…'); }
}

// ---------- visuals loop: mic ripples, output glow ----------
const lvl = new Uint8Array(256), rings = $('rings'); let lastRipple = 0;
function ripple(strength) {
  if (reduceMotion || rings.childElementCount > 5) return;
  const s = document.createElement('span'); s.style.setProperty('--a', (0.25 + strength * 0.6).toFixed(2));
  s.addEventListener('animationend', () => s.remove()); rings.appendChild(s);
}
(function loop(ts) {
  let v = 0;
  if (analyser && sources.size) { analyser.getByteTimeDomainData(lvl); for (const x of lvl) v = Math.max(v, Math.abs(x - 128)); v /= 128; }
  outLevel += (Math.min(1, v * 1.6) - outLevel) * 0.25;
  micLevel *= 0.9;
  document.documentElement.style.setProperty('--out', outLevel.toFixed(3));
  document.documentElement.style.setProperty('--mic', Math.min(1, micLevel).toFixed(3));
  if (active && !sources.size && micLevel > 0.12 && ts - lastRipple > 380) { lastRipple = ts; ripple(Math.min(1, micLevel)); }
  else if (sources.size && outLevel > 0.32 && ts - lastRipple > 520) { lastRipple = ts; ripple(Math.min(1, outLevel)); } // her voice ripples the ring
  requestAnimationFrame(loop);
})(0);

// ---------- particles ----------
(function particles() {
  const c = $('bg'), ctx = c.getContext('2d'), dpr = Math.min(1.5, devicePixelRatio || 1); let W, H, P = [], speed = 1;
  const size = () => { W = c.width = innerWidth * dpr; H = c.height = innerHeight * dpr; };
  size(); addEventListener('resize', size);
  for (let i = 0; i < 50; i++) P.push({ x: Math.random(), y: Math.random(), r: (0.6 + Math.random() * 1.6) * dpr, vx: (Math.random() - .5) * 0.00012, vy: -(0.00005 + Math.random() * 0.00018), a: 0.15 + Math.random() * 0.35, t: Math.random() * 6.28 });
  function draw() {
    ctx.clearRect(0, 0, W, H);
    for (const p of P) {
      const tw = 0.6 + 0.4 * Math.sin(p.t += 0.02);
      ctx.beginPath(); ctx.arc(p.x * W, p.y * H, p.r, 0, 6.283);
      ctx.fillStyle = `rgba(240,195,110,${(p.a * tw).toFixed(3)})`; ctx.fill();
    }
  }
  if (reduceMotion) { draw(); return; }
  (function tick() {
    const target = orb.dataset.state === 'speaking' ? 2.4 + outLevel * 2 : orb.dataset.state === 'listening' ? 1.3 : 1;
    speed += (target - speed) * 0.04;
    for (const p of P) { p.x += p.vx * speed; p.y += p.vy * speed; if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); } if (p.x < -0.02) p.x = 1.02; if (p.x > 1.02) p.x = -0.02; }
    if (!document.hidden) draw();
    requestAnimationFrame(tick);
  })();
})();

// ---------- tools ----------
const post = (url, body) => (url !== '/api/token' && (tokCache = null, !active && prefetchToken(4000)), fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => { if (r.status === 401) showLock(); return r.json().catch(() => ({})).then(j => ({ ok: r.ok, status: r.status, ...j })); }));
const getJ = url => fetch(url, { cache: 'no-store' }).then(r => { if (r.status === 401) showLock(); return r.json().catch(() => ({})).then(j => ({ ok: r.ok, status: r.status, ...j })); });
let pendingStop = null;
function here() {
  return new Promise((res, rej) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => rej(new Error('location blocked')), { timeout: 15000, maximumAge: 600000 }) : rej(new Error('no location')));
}
let futuresHandoff = null;
function doFuturesHandoff() { const q = futuresHandoff; futuresHandoff = null; if (q == null || !window.freyaFutures) return; if (window.freyaNeuro) freyaNeuro.go('futures'); freyaFutures.startVoice(q); }
async function handleTool(f) {
  const a = f.args || {};
  try {
    // ---- NEURO tools ----
    const NX = window.freyaNeuro;
    if (/^(deen_|salah_self)/.test(f.name)) return window.freyaDeen ? await freyaDeen.tool(f.name, a) : 'Deen is not available on this screen.';
    if (/^las_/.test(f.name)) return window.freyaLAS ? await freyaLAS.tool(f.name, a) : 'LAS is not available on this screen.';
    if (/^futures_/.test(f.name)) return window.freyaFutures ? await freyaFutures.tool(f.name, a) : 'Futures is not available on this screen.';
    if (f.name === 'run_futures') { const q = String(a.question || '').slice(0, 600); if (!window.freyaFutures) return 'Futures unavailable here.'; futuresHandoff = q; setTimeout(() => { if (futuresHandoff === q) doFuturesHandoff(); }, 6000); return 'Opening the Futures section now and switching to Futures mode, where you will continue as his strategist. Say nothing more now.'; }
    if (f.name === 'propose_action') {
      const params = a.kind === 'email_send' ? { to: a.to, subject: a.subject, body: a.body } : { channel: a.channel, phone: a.phone, to_name: a.to_name, text: a.text };
      const r = await post('/api/state', { action: 'action_propose', kind: a.kind, params, why: a.why });
      if (r.ok && r.needs_approval && NX) { NX.approvalCard(r); return 'An approval card with the exact ' + (a.kind === 'email_send' ? 'email' : 'message') + ' is on his screen. Nothing has been sent. Tell him to check it and tap Approve or Cancel.'; }
      return JSON.stringify(r).slice(0, 600);
    }
    if (f.name === 'set_mode') { const r = await post('/api/state', { action: 'neuro_mode', mode: a.mode, minutes: a.minutes }); if (r.ok && NX) NX.modeChanged(r); if (r.ok) loadLife(); return JSON.stringify(r).slice(0, 1200); }
    if (f.name === 'start_guest_session') { if (!NX) return 'not available'; NX.confirmGuest(a.name, a.minutes); return 'A confirmation is on his screen. The guest chat starts only if he taps Allow; this conversation will then end.'; }
    if (f.name === 'open_screen') { if (NX) NX.go(a.screen); return 'Opened ' + a.screen + '.'; }
    if (f.name === 'track_commitment') { const r = await post('/api/state', { action: 'commit_add', what: a.what, who: a.who, when: a.when, quote: a.quote, source: 'voice' }); if (r.ok) { toast(r.duplicate ? 'Already tracking that' : (r.confirm || 'Tracking it').split('.')[0]); if (NX) NX.refresh('work'); window.dispatchEvent(new Event('freya:commitments')); } return r.ok ? (r.duplicate ? 'Already tracked: ' : 'Tracked. ') + r.confirm + ' (Confirm in one short line.)' : (r.error || 'not saved'); }
    if (f.name === 'list_commitments') { const r = await getJ('/api/state?neuro=commitments'); return JSON.stringify({ open: (r.open || []).map(c => ({ id: c.id, what: c.what, who: c.who, due: c.due_label, overdue: c.overdue })), recent: (r.closed || []).slice(0, 8).map(c => ({ id: c.id, what: c.what, status: c.status })) }).slice(0, 5000); }
    if (f.name === 'update_commitment') { const r = await post('/api/state', { action: 'commit_update', id: a.id, status: a.status, when: a.when }); if (r.ok) { toast(a.status === 'done' ? 'Commitment kept ✓' : 'Commitment updated'); window.dispatchEvent(new Event('freya:commitments')); } return r.ok ? JSON.stringify({ ok: true, what: r.commitment.what, status: r.commitment.status, due: r.commitment.due_label }) : (r.error || 'failed'); }
    if (f.name === 'weekly_review') { const r = await getJ('/api/state?neuro=review'); return JSON.stringify(r).slice(0, 6000) + ' (Real counts only: never add numbers that are not here.)'; }
    if (f.name === 'life_area') { const r = await getJ('/api/state?neuro=area&k=' + encodeURIComponent(a.area || '')); return JSON.stringify(r).slice(0, 5000) + ' (Real records only: never add numbers that are not here.)'; }
    if (f.name === 'ease_training') { const r = await post('/api/state', a.undo ? { action: 'area_act', kind: 'plan_untune', params: {} } : { action: 'area_act', kind: 'plan_tune', params: { focus: a.focus, minutes: a.minutes, reason: a.reason }, why: 'Freya: ' + (a.reason || 'lighter day') }); if (NX) NX.refresh('physical'); if (r.ok) toast(a.undo ? 'Original session back' : "Today's training eased · undo in Physical"); return JSON.stringify(r).slice(0, 800); }
    if (f.name === 'life_trajectory') { const r = await getJ('/api/state?neuro=trajectory'); return JSON.stringify(r).slice(0, 5000); }
    if (f.name === 'trainer_plan') { const r = a.make_new ? await post('/api/state', { action: 'neuro_trainer_plan', request: a.request }) : await getJ('/api/state?neuro=trainer'); if (NX) NX.refresh('physical'); return JSON.stringify(r).slice(0, 6000); }
    if (f.name === 'log_workout') { const r = await post('/api/state', { action: 'neuro_trainer_log', focus: a.focus, done: a.done !== false, note: a.note }); if (r.ok) toast('Logged · ' + a.focus); if (NX) NX.refresh('physical'); return r.ok ? 'logged' : 'not logged'; }
    if (f.name === 'note_observation') { const r = await post('/api/state', { action: 'neuro_observe', domain: a.domain, text: a.text, evidence: a.evidence, confidence: a.confidence }); if (r.ok) toast('Freya learned · see Vault'); return r.ok ? 'noted (he can see, edit or delete it)' : (r.error || 'not noted'); }
    if (f.name === 'recall_conversations') { const r = await post('/api/memory', { action: 'recall', query: a.query || '', days: a.days }); return r.ok ? JSON.stringify(r).slice(0, 8000) : 'memory search unavailable right now'; }
    if (f.name === 'save_to_section') { return window.freyaEyes ? await freyaEyes.saveToSection(a.section, a.note) : 'not available'; }
    if (f.name === 'section_uploads') { const r = await getJ('/api/state?sec=uploads&section=' + encodeURIComponent(a.section || '') + '&limit=' + (+a.recent || 8)); return JSON.stringify(r).slice(0, 9000); }
    if (f.name === 'look_at_section_photos') return await lookAtPhotos(a.count);
    if (f.name === 'update_section') { const r = await post('/api/state', { action: 'sec_from_chat', ...a }); if (r.logged) toast('Logged · ' + r.logged); else if (r.answered || r.noted) toast('Saved to ' + (a.section || 'section')); return JSON.stringify(r).slice(0, 2000); }
    if (f.name === 'section_insights') { const r = await getJ('/api/state?sec=insights&section=' + encodeURIComponent(a.section || '')); return JSON.stringify(r).slice(0, 6000); }
    if (f.name === 'save_memory') { const r = await post('/api/memory', { category: a.category, content: a.content }); if (r.ok) toast('Noted: ' + a.content); return r.ok ? 'saved' : 'not saved'; }
    if (f.name === 'save_answer') { const r = await post('/api/onboarding', { action: 'answer', topic: a.topic, question: a.question, answer: a.answer }); if (r.ok) toast('Noted · ' + (a.topic || 'answer')); return r.ok ? 'saved' : 'not saved'; }
    if (f.name === 'get_prayer_times') { const r = await getJ('/api/prayers'); return r.ok ? JSON.stringify({ today: r.today, tomorrow: r.tomorrow, next: r.next, mosque: r.mosque, travelling: r.travelling }) : 'unavailable'; }
    if (f.name === 'log_prayer') return await prayerTool(a);
    if (f.name === 'start_salah_mode') { if (salahOn()) return 'Salah mode is already on. Stay completely silent.'; if (!window.freyaEyes) return 'Camera not available.'; setTimeout(() => freyaEyes.open({ salah: true }), 50); return 'Salah mode is opening. From now on stay completely silent: say nothing at all (not even a goodbye) until you get the cue that salah mode has ended.'; }
    if (f.name === 'salah_complete') return window.freyaSalah && freyaSalah.on() ? await freyaSalah.complete('freya', a.positions_seen) : 'Salah mode is not on. Only call this during salah mode.';
    if (f.name === 'log_habit') { const r = await post('/api/state', { action: 'log', name: a.name, status: a.done === false ? 'missed' : 'done' }); if (r.ok) { toast('Logged · ' + a.name); loadLife(); } return r.ok ? 'logged' : (r.error || 'failed'); }
    if (f.name === 'add_habit') { const r = await post('/api/state', { action: 'add_habit', name: a.name }); if (r.ok) { toast('New habit: ' + a.name); loadLife(); } return r.ok ? 'added' : 'failed'; }
    if (f.name === 'set_private_mode') {
      const r = await post('/api/state', { action: 'private', on: !!a.on, minutes: a.minutes });
      if (r.ok && a.on) { pendingStop = 'Standing down. Tap the orb when you want me back.'; }
      if (r.ok) loadLife();
      return r.ok ? (a.on ? 'Private mode on. Say at most two words, then the session ends.' : 'Private mode off.') : 'failed';
    }
    if (f.name === 'set_brief_time') { const r = await post('/api/state', { action: 'brief_time', time: a.time }); if (r.ok) toast('Morning brief · ' + a.time); return r.ok ? 'set' : (r.error || 'failed'); }
    if (f.name === 'find_mosques') {
      let body = { action: 'search', q: a.query, country: a.country || 'GB' };
      if (a.near_me || !a.query) { try { Object.assign(body, await here()); } catch (e) { if (!a.query) return 'Location is blocked on his phone; ask him for the area or postcode instead.'; } }
      const r = await post('/api/prayers', body); return r.ok ? JSON.stringify(r.results) : 'search unavailable';
    }
    if (f.name === 'set_mosque') { const r = await post('/api/prayers', { action: 'set_mosque', slug: a.slug }); if (r.ok) { toast('Mosque · ' + r.mosque); loadLife(); } return r.ok ? 'switched to ' + r.mosque : 'could not load that mosque'; }
    if (f.name === 'set_travelling') {
      if (!a.on) { const r = await post('/api/prayers', { action: 'home' }); loadLife(); return r.ok ? 'back to home mosque times' : 'failed'; }
      try { const loc = await here(); const r = await post('/api/prayers', { action: 'travel', ...loc }); loadLife(); toast('Travelling · local times'); return r.ok ? 'using calculated times for his location' : 'failed'; }
      catch (e) { return 'Location is blocked; could not switch to travel times.'; }
    }
    if (f.name === 'set_volume') {
      const c = curVol(), l = a.level;
      const v = setVol(l === 'quieter' ? c * 0.6 : l === 'louder' ? Math.max(0.1, c * 1.5) : l === 'whisper' ? 0.12 : (Number(l) || 50) / 100);
      toast('Her volume · ' + Math.round(v * 100) + '%'); return 'Volume now ' + Math.round(v * 100) + '%.';
    }
    if (f.name === 'set_alarm' || f.name === 'list_alarms' || f.name === 'cancel_alarm') return alarmTool(f.name, a);
    if (f.name === 'connect_google') { showGoogleChip(true); return 'The Connect Google button is on his screen; ask him to tap it and sign in with his JSE account.'; }
    if (f.name === 'get_calendar') { const r = await getJ('/api/google/calendar?range=' + encodeURIComponent(a.range || 'today')); return r.ok ? JSON.stringify(r.events) : (r.error || 'unavailable'); }
    if (f.name === 'find_free_time') { const r = await post('/api/google/free', a); return r.ok ? JSON.stringify(r.free) : (r.error || 'unavailable'); }
    if (f.name === 'create_event' || f.name === 'update_event') { pendingAction = { kind: f.name, args: a }; showEventCard(f.name, a); return 'NOT BOOKED YET. A confirmation card is on screen. Do not say it is booked or set up. Read the details back as a question, e.g. "Call with Jay, tomorrow 3 to 3:30 — shall I book it?", then wait for his yes.'; }
    if (f.name === 'confirm_pending') { if (!pendingAction) return 'Nothing is waiting for confirmation.'; const r = await runPending(); return r; }
    if (f.name === 'cancel_pending') { pendingAction = null; hideCard(); return 'Cancelled.'; }
    if (f.name === 'search_email') { const r = await post('/api/google/mail_search', { q: a.query }); return r.ok ? JSON.stringify(r.messages) : (r.error || 'unavailable'); }
    if (f.name === 'summarise_unread') { const r = await getJ('/api/google/mail_unread'); return r.ok ? JSON.stringify(r.messages) : (r.error || 'unavailable'); }
    if (f.name === 'read_email') { const r = await post('/api/google/mail_read', { id: a.id }); return r.ok ? JSON.stringify(r) : (r.error || 'unavailable'); }
    if (f.name === 'draft_email') { const r = await post('/api/google/draft', a); if (r.ok) showDraftCard(r.draft); return r.ok ? 'Draft saved in Gmail and shown on screen. It has NOT been sent.' : (r.error || 'failed'); }
    if (f.name === 'search_drive') { const r = await post('/api/google/drive_search', { q: a.query }); return r.ok ? JSON.stringify(r.files) : (r.error || 'unavailable'); }
    if (f.name === 'read_doc') { const r = await post('/api/google/drive_read', { id: a.id }); return r.ok ? JSON.stringify(r) : (r.error || 'unavailable'); }
    if (f.name === 'save_debrief') { const r = await post('/api/google/debrief_done', { event_id: a.event_id, summary: a.summary }); if (r.ok) toast('Debrief saved'); return r.ok ? 'saved' : 'failed'; }
    if (f.name === 'get_balances') { const r = await getJ('/api/money/balances'); return r.ok ? JSON.stringify(r) : (r.error || 'unavailable'); }
    if (f.name === 'spending_summary') { const r = await getJ('/api/money/spending?period=' + encodeURIComponent(a.period || 'this_month') + (a.category ? '&category=' + encodeURIComponent(a.category) : '')); return r.ok ? JSON.stringify(r) : (r.error || 'unavailable'); }
    if (f.name === 'list_subscriptions') { const r = await getJ('/api/money/subscriptions'); return r.ok ? JSON.stringify(r) : (r.error || 'unavailable'); }
    if (f.name === 'simulate') { const r = await post('/api/money/simulate', a); if (r.ok) toast(`Ran ${(r.runs || 10000).toLocaleString('en-GB')} futures`); return r.ok ? JSON.stringify(r) : (r.error || 'unavailable'); }
    if (f.name === 'set_savings_goal') { const r = await post('/api/money/goal', a); if (r.ok) toast('Savings goal set'); return r.ok ? JSON.stringify(r) : (r.error || 'failed'); }
    if (f.name === 'explain_patterns') { const r = await getJ('/api/money/patterns'); return r.ok ? JSON.stringify(r) : (r.error || 'unavailable'); }
    if (f.name === 'note_pattern') { const r = await post('/api/money/intro', { pattern_id: a.pattern_id, status: a.status }); return r.ok ? 'noted' : 'not saved'; }
    if (f.name === 'show_money') { openMoney(); return 'The money view is on his screen.'; }
    if (f.name === 'phone_today') {
      let live = null; try { if (APP && window.FreyaAndroid.phoneToday) live = JSON.parse(window.FreyaAndroid.phoneToday()); } catch (e) {}
      const r = await getJ('/api/state?phone=today');
      if (!live && (!r.ok || r.none)) return 'Phone awareness is not switched on yet (or has no data). Tell him he can turn it on in the FREYA app under the ⚙ settings: Usage access, Physical activity and Notification access.';
      return JSON.stringify({ live_from_phone_now: live, from_server: r.ok ? { today: r.today, yesterday: r.yesterday, usual: r.baseline } : null });
    }
    if (f.name === 'weekly_reflection') { const r = await getJ('/api/state?phone=week'); return r.ok ? JSON.stringify(r) : (r.error || 'unavailable'); }
    if (f.name === 'note_phone_pattern') { const r = await post('/api/state', { action: 'phone_note', id: a.pattern_id, answer: a.his_answer }); return r.ok ? 'noted' : 'not saved'; }
    if (f.name === 'enable_notifications') { showNotifyChip(true); return 'The button is on his screen now; ask him to tap it.'; }
    if (f.name === 'finish_onboarding') {
      const plan = { headline: a.headline, sections: a.sections || [], pledge: a.pledge };
      if (!OWNER()) { const r = await post('/api/onboarding', { action: 'plan', plan, quick: true }); if (r.ok) { onboardingState.status = 'complete'; toast("You're set. Freya learns as you go."); window.dispatchEvent(new Event('freya:setup')); } return r.ok ? 'Saved. They are set up; there is no pledge or signature step. Tell them in one line they are done and you will learn the rest as you go, then carry on as their companion.' : 'not saved'; }
      await post('/api/onboarding', { action: 'plan', plan });
      finishing = plan; return 'Plan is on screen now.';
    }
  } catch (e) { return 'error'; }
  return 'unknown tool';
}
// Prayers: only with proof, checked on the server. Never on his word alone.
async function prayerTool(a) {
  if (a.status === 'missed') { const r = await post('/api/state', { action: 'prayer_missed', prayer: a.prayer }); if (r.ok) { toast('Noted · ' + cap(a.prayer) + ' missed'); loadLife(); } return r.ok ? 'Marked missed.' : (r.error || 'failed'); }
  if (a.evidence === 'camera' || salahOn()) {
    if (salahOn()) return await freyaSalah.complete('freya');
    return 'Camera proof only works in salah mode. If he is about to pray at home, call start_salah_mode.';
  }
  const img = window.freyaEyes && freyaEyes.recentPhoto ? await freyaEyes.recentPhoto().catch(() => null) : null;
  const r = await post('/api/state', { action: 'prayer_log', kind: 'masjid', prayer: a.prayer || undefined, images: img ? [img] : [] });
  if (r.ok && r.verified) { toast((r.prayer ? cap(r.prayer) : 'Prayer') + ' logged · at the masjid'); loadLife(); if (window.freyaSalahPanel) freyaSalahPanel.refresh(); }
  return JSON.stringify({ logged: !!r.ok, already: !!r.already, prayer: r.prayer, status: r.status, evidence: r.evidence, reason: r.reason, tell_him: r.say || r.error || 'failed' });
}
// Her Body progress photos, put in front of her as one dated contact sheet (oldest to newest).
async function lookAtPhotos(count) {
  const r = await getJ('/api/state?sec=photos&count=' + Math.max(2, Math.min(6, +count || 4)));
  const ph = (r && r.photos) || [];
  if (!ph.length) return 'He has no kept progress photos yet (thumbnails may be switched off). Use section_uploads for what you saw in his uploads.';
  const imgs = await Promise.all(ph.map(p => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = 'data:image/jpeg;base64,' + p.data; })));
  const W = 320, H = 400, pad = 28, c = document.createElement('canvas'); c.width = W * ph.length; c.height = H + pad;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.font = '18px sans-serif'; g.textAlign = 'center';
  imgs.forEach((im, i) => { if (im) { const k = Math.min(W / im.width, H / im.height), w = im.width * k, h = im.height * k; g.drawImage(im, i * W + (W - w) / 2, (H - h) / 2, w, h); } g.fillText(new Date(ph[i].at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), i * W + W / 2, H + 20); });
  const data = c.toDataURL('image/jpeg', 0.8).split(',')[1];
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { video: { data, mimeType: 'image/jpeg' } } }));
  return `His ${ph.length} most recent Body progress photos are now in front of you as ONE image, left to right, oldest to newest, dated ${ph.map(p => new Date(p.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })).join(', ')}. Your notes when he uploaded them: ${ph.map(p => (p.summary || p.title || '').slice(0, 200)).join(' | ')}. Look at the image and answer from what you actually see: mention one or two concrete details (what he is wearing, pose, setting) so he knows you really looked, then the physique point (posture, shape, visible change). Specific, kind, honest.`;
}
// Quiet context for the live session (e.g. he just uploaded something in a section). Adds to her context without a reply.
window.freyaContext = text => { if (!(ws && ws.readyState === 1 && active)) return false; try { ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: '(Context update, not his words: ' + text + ')' }] }], turnComplete: false } })); return true; } catch (e) { return false; } };

function alarmTool(name, a) {
  if (!APP) return 'Alarms need the FREYA Android app (this is a plain browser). Tell him to install it from freya-black.vercel.app/app on his Samsung.';
  const when = t => new Date(t).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  if (name === 'list_alarms') { const l = JSON.parse(FreyaAndroid.listAlarms() || '[]'); return l.length ? JSON.stringify(l.map(x => ({ id: x.id, when: when(x.at), label: x.label }))) : 'No alarms set.'; }
  if (name === 'cancel_alarm') { const r = JSON.parse(FreyaAndroid.cancelAlarm(String(a.id || 'all'))); if (r.ok) toast('Alarm cancelled'); return r.ok ? 'Cancelled ' + r.cancelled + ' alarm(s).' : 'No matching alarm.'; }
  let at = null;
  if (a.in_minutes) at = Date.now() + Number(a.in_minutes) * 60000;
  else if (a.time && /^\d{1,2}:\d{2}$/.test(a.time)) {
    const [H, M] = a.time.split(':').map(Number);
    const d = a.date ? new Date(a.date + 'T00:00') : new Date();
    d.setHours(H, M, 0, 0);
    if (!a.date && d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
    at = d.getTime();
  }
  if (!at || isNaN(at)) return 'I need a time (HH:MM) or minutes from now.';
  if (at <= Date.now()) return 'That time has already passed.';
  const r = JSON.parse(FreyaAndroid.setAlarm(at, a.label || 'Alarm'));
  if (r.ok) toast('⏰ ' + when(at) + (a.label ? ' · ' + a.label : ''));
  return r.ok ? 'Alarm set for ' + when(at) + ' (id ' + r.id + ').' + (r.exact ? '' : ' Exact alarms are off in his phone settings, so it may be a few minutes late.') : (r.error || 'Could not set the alarm.');
}
let turnDone = false;
function checkFinish() {
  if (pendingStop && turnDone && !sources.size) { const m = pendingStop; pendingStop = null; setTimeout(() => stop(m, 'stopped'), 400); return; }
  if (finishing && turnDone && !sources.size) { const plan = finishing; finishing = null; forceOnboarding = false; setTimeout(() => { stop('Your plan is ready.', 'stopped'); showWrap(plan); }, 600); }
}

// ---------- session ----------
function tokenQuery(isReconnect, handle, cont) {
  const sp = window.freyaSpecial;
  if (sp && sp.mode === 'guest') return '?guest=1';
  if (sp && sp.mode === 'practice') return '?mode=practice&scenario=' + encodeURIComponent(sp.scenario || '');
  if (sp && sp.mode === 'futures') return '?mode=futures' + (sp.q ? '&q=' + encodeURIComponent(String(sp.q).slice(0, 600)) : '');
  let q = forceOnboarding ? '?mode=onboarding' : (briefPending && !isReconnect ? '?mode=brief' : (debriefPending && !isReconnect ? '?mode=debrief&event=' + encodeURIComponent(debriefPending) : ''));
  if (handle) q += (q ? '&' : '?') + 'resume=' + encodeURIComponent(handle);
  else if (cont) q += (q ? '&' : '?') + 'cont=' + encodeURIComponent(cont.why) + '&ago=' + cont.ago;
  return q;
}
// ---------- instant connect: a voice token is fetched ahead of time (on open, on return, after each chat) ----------
// The token is single-use and valid for 10 minutes; we use it for up to 8. Anything he changes clears it.
let tokCache = null, tokTimer = null;
const tokKey = q => q.replace(/&?ago=\d+/, '');
const fetchToken = q => fetch('/api/token' + q, { method: 'POST', cache: 'no-store' }).then(async r => ({ status: r.status, ok: r.ok, j: await r.json().catch(() => ({})) }));
function planConv() { // what start() will do with the saved thread, without changing anything
  const c = readLS('freyaConv', conv) || {}, gap = Date.now() - (c.at || 0), special = forceOnboarding || briefPending || debriefPending || nudgePending || checkinPending || window.freyaSpecial;
  if (!c.sid || gap > 30 * 60e3 || special) return { handle: null, cont: null };
  const why = c.ended && !['stopped', 'picking'].includes(c.ended) ? c.ended : null;
  return { handle: gap < 110 * 60e3 && c.handle ? c.handle : null, cont: why ? { why, ago: Math.round(gap / 60e3) } : null };
}
function prefetchToken(delay) {
  clearTimeout(tokTimer);
  tokTimer = setTimeout(() => {
    if (active || connecting || document.hidden || !navigator.onLine) return;
    const p = planConv(), q = tokenQuery(false, p.handle, p.cont), entry = { key: tokKey(q), at: Date.now() };
    entry.p = fetchToken(q).then(x => { if (!x.ok || !x.j.token) { if (tokCache === entry) tokCache = null; } return x; }).catch(() => { if (tokCache === entry) tokCache = null; return null; });
    tokCache = entry;
    tokTimer = setTimeout(() => prefetchToken(0), 8 * 60e3); // keep one fresh while she's on screen
  }, delay || 0);
}
async function getToken(q) {
  const c = tokCache; tokCache = null;
  if (c && c.key === tokKey(q) && Date.now() - c.at < 8 * 60e3) { const x = await c.p; if (x && x.ok && x.j.token) { window.freyaTiming && (freyaTiming.prefetched = true); return x; } }
  return fetchToken(q);
}
window.freyaPrefetch = prefetchToken;
// NEURO: start a guest chat or a speaking-practice session (ends the current one first).
window.freyaStartSpecial = sp => { if (active) stop(undefined, 'stopped'); window.freyaSpecial = sp; document.body.classList.toggle('guest-on', sp.mode === 'guest'); document.body.classList.toggle('practice-on', sp.mode === 'practice'); document.body.classList.toggle('futures-on', sp.mode === 'futures'); if (sp.mode === 'futures' && window.freyaFutures) freyaFutures.voiceStarted(); setTimeout(() => start(), 150); };
window.freyaStopSession = () => { if (active || connecting) stop(undefined, 'stopped'); };
// Typed words into the live session (e.g. from the Futures voice bar); starts her if needed.
window.freyaSendText = t => { t = String(t || '').trim(); if (!t) return; if (!ws || ws.readyState !== 1 || !active) { if (!authed) return showLock(); pendingText = t; if (!active && !connecting) start(); return; } ws.send(JSON.stringify({ realtimeInput: { text: t } })); flushHim(); pushTurn('user', t); lastHerQ = null; caption(himEl, t, false, 7000); newHimTurn = true; setBusy(true); };
window.freyaIsActive = () => active;
// A cue for her (not his words): sent now if she's live, else she starts and gets it first.
window.freyaCue = text => { if (!authed) return showLock(); if (ws && ws.readyState === 1 && active) { ws.send(JSON.stringify({ realtimeInput: { text: '(Cue, not his words: ' + text + ')' } })); setBusy(true); return; } pendingCue = text; if (!active && !connecting) start(); };
window.freyaCheckin = () => { if (active) stop(undefined, 'stopped'); checkinPending = true; setTimeout(() => start(), 150); };
setTimeout(() => prefetchToken(0), 50);
document.addEventListener('visibilitychange', () => { if (!document.hidden) prefetchToken(300); else clearTimeout(tokTimer); });
async function connect(isReconnect) {
  const q = tokenQuery(isReconnect, resumeHandle, resumeHandle ? null : contInfo);
  const tk = await getToken(q);
  if (tk.status === 401) { showLock(); throw new Error('Locked. Unlock with your fingerprint first.'); }
  const j = tk.j;
  if (!tk.ok || !j.token) throw new Error(j.error || "Freya is unavailable right now. Please try again shortly.");
  if (window.freyaTiming) freyaTiming.token = Math.round(performance.now() - freyaTiming.t0);
  model = j.model; mode = j.mode || 'companion';
  await new Promise((resolve, reject) => {
    const sock = j.provider === 'openai' ? new OAISock(j) : new WebSocket(WS_URL + '?access_token=' + encodeURIComponent(j.token));
    { const raw = sock.send.bind(sock); sock.send = d => raw(neutralWire(d)); }
    const to = setTimeout(() => reject(new Error('Connection timed out. Tap to try again.')), 12000);
    // The voice must be sent in the client setup too: a bare { model } setup falls back to Gemini's default voice.
    const voiceName = j.voice || 'Sulafat';
    sock.onopen = () => sock.send(JSON.stringify({ setup: { model, generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } } } } }));
    sock.onerror = () => { clearTimeout(to); reject(new Error("Couldn't connect to her voice. Tap to try again.")); };
    sock.onclose = e => { clearTimeout(to); reject(new Error(e.reason ? 'Disconnected: ' + e.reason : "Couldn't connect. Tap to try again.")); };
    sock.onmessage = async ev => {
      const m = JSON.parse(typeof ev.data === 'string' ? ev.data : await ev.data.text());
      if (m.sessionResumptionUpdate && m.sessionResumptionUpdate.resumable !== false && m.sessionResumptionUpdate.newHandle) { resumeHandle = m.sessionResumptionUpdate.newHandle; conv.handle = resumeHandle; conv.at = Date.now(); saveConv(); }
      if (m.setupComplete) { clearTimeout(to); if (window.freyaTiming) freyaTiming.setup = Math.round(performance.now() - freyaTiming.t0); const old = ws; ws = sock; try { old && old !== sock && old.close(1000); } catch (e) {} resolve(); }
    };
  });
  const sock = ws;
  sock.onmessage = async ev => {
    const m = JSON.parse(typeof ev.data === 'string' ? ev.data : await ev.data.text());
    if (m.sessionResumptionUpdate && m.sessionResumptionUpdate.resumable !== false && m.sessionResumptionUpdate.newHandle) { resumeHandle = m.sessionResumptionUpdate.newHandle; conv.handle = resumeHandle; conv.at = Date.now(); saveConv(); }
    if (m.toolCall) {
      setBusy(true); document.body.classList.add('tooling');
      const calls = m.toolCall.functionCalls || [];
      const results = await Promise.all(calls.map(handleTool)).finally(() => document.body.classList.remove('tooling'));
      if (sock.readyState === 1) sock.send(JSON.stringify({ toolResponse: { functionResponses: calls.map((f, i) => ({ id: f.id, name: f.name, response: { result: results[i] } })) } }));
    }
    const sc = m.serverContent;
    if (sc) {
      if (sc.interrupted) { stopPlayback(); CAP.cut(); newHerTurn = true; flushHer(); }
      if (sc.inputTranscription && sc.inputTranscription.text) {
        caption(himEl, sc.inputTranscription.text, !newHimTurn, 7000); newHimTurn = false; newHerTurn = true; himBuf += sc.inputTranscription.text;
        if (!sources.size) setBusy(true);
      }
      if (salahOn()) { if (sc.turnComplete) { turnDone = true; setBusy(false); } herBuf = ''; himBuf = ''; if (m.goAway && active) refresh(); return; } // silent: no captions, nothing saved
      if (sc.outputTranscription && sc.outputTranscription.text) { if (newHerTurn) flushHim(); caption(herEl, sc.outputTranscription.text, !newHerTurn, 9000); newHerTurn = false; newHimTurn = true; herBuf += sc.outputTranscription.text; }
      for (const p of (sc.modelTurn && sc.modelTurn.parts) || []) if (p.inlineData && p.inlineData.data) { turnDone = false; playPcm(p.inlineData.data); }
      if (sc.turnComplete) { turnDone = true; newHerTurn = true; setBusy(false); CAP.done(); flushHim(); flushHer(); checkFinish(); if (futuresHandoff != null) setTimeout(() => { if (!sources.size) doFuturesHandoff(); else setTimeout(doFuturesHandoff, 1500); }, 300); }
    }
    if (m.goAway && active) refresh();
  };
  sock.onclose = e => { if (active && ws === sock) refresh(e); };
  // NEURO: tell her which screen he is on right now (and what it shows), so 'this' / 'here' always makes sense.
  try { const sctx = window.freyaScreenCtx && freyaScreenCtx(); if (sctx && mode !== 'guest') sock.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: '(Context update, not his words: ' + sctx + ')' }] }], turnComplete: false } })); } catch (e) {}
  // Different surface/storage (e.g. PWA vs app): adopt the server's latest thread if it's recent.
  if (!isReconnect && j.last && j.last.sid && conv.fresh && Date.now() - Date.parse(j.last.at) < 30 * 60e3 && j.last.sid !== conv.sid) { conv.sid = j.last.sid; conv.fresh = false; saveConv(); }
  if (!isReconnect && contInfo && mode !== 'onboarding') {
    const c = contInfo; contInfo = null;
    if (c.ago <= 20 && !c.quiet) { sock.send(JSON.stringify({ realtimeInput: { text: '(Cue, not his words: the conversation was cut off ' + c.ago + ' minute(s) ago because ' + c.label + ', and he is back. If you were mid-thought or mid-advice, pick it up in one short natural line, e.g. "As I was saying about…", then carry on or wait for him. Otherwise just wait.)' } })); setBusy(true); }
  } else if (isReconnect) {
    // Reconnects are silent: the conversation resumes (same history) and she waits for him. No cue, no greeting, no replay.
  } else if (mode === 'onboarding') {
    sock.send(JSON.stringify({ realtimeInput: { text: '(Cue: ' + ME() + ' just tapped the orb to start his onboarding. Begin now.)' } }));
    setBusy(true);
  } else if (j.debrief) {
    debriefPending = null; history.replaceState(null, '', '/');
    sock.send(JSON.stringify({ realtimeInput: { text: '(Cue: ' + ME() + ' opened the debrief. Begin it now.)' } })); setBusy(true);
  } else if (j.brief) {
    briefPending = false; history.replaceState(null, '', '/');
    sock.send(JSON.stringify({ realtimeInput: { text: '(Cue: ' + ME() + ' opened his morning brief. Begin it now.)' } })); setBusy(true);
  } else if (mode === 'guest') {
    sock.send(JSON.stringify({ realtimeInput: { text: '(Cue: ' + ME() + ' has handed the phone to his guest. Greet them in one short line and say they can ask you anything general.)' } })); setBusy(true);
  } else if (mode === 'practice') {
    sock.send(JSON.stringify({ realtimeInput: { text: '(Cue: speaking practice started. Begin as described, in one short line.)' } })); setBusy(true);
  } else if (mode === 'futures') {
    const sp = window.freyaSpecial || {};
    sock.send(JSON.stringify({ realtimeInput: { text: '(Cue, not his words: Futures mode started. ' + (sp.present ? sp.present : sp.checkin ? 'Open with the check-in: ask briefly how the saved future is going, then call futures_checkin.' : sp.q ? 'Begin at step 2 now: call futures_prepare with his decision.' : 'Open proactively now as in step 1: greet them by name and suggest what to explore, in two short sentences.') + ')' } })); setBusy(true);
  } else if (checkinPending) {
    checkinPending = false; history.replaceState(null, '', '/');
    sock.send(JSON.stringify({ realtimeInput: { text: '(Cue: ' + ME() + ' opened his evening check-in. In a soft, short way ask about his energy, mood, one win and what is on his mind, one question at a time. Listen more than you talk. If learning is on and something is clearly supported by what he says, note it with note_observation.)' } })); setBusy(true);
  } else if (nudgePending) {
    const t = nudgePending; nudgePending = '';
    sock.send(JSON.stringify({ realtimeInput: { text: '(Cue: spoken nudge from his phone, not his words: "' + t.replace(/["()]/g, '') + '". Say it to him now in one short, warm, light line in your own words, no lecture, then stop and wait. If he says not now or that it is work, accept it in a few words.)' } })); setBusy(true);
  }
  retries = 0; contInfo = null;
  if (pendingCue && !isReconnect) { const c = pendingCue; pendingCue = ''; sock.send(JSON.stringify({ realtimeInput: { text: '(Cue, not his words: ' + c + ')' } })); setBusy(true); }
  if (pendingText && !isReconnect) { const t = pendingText; pendingText = ''; sock.send(JSON.stringify({ realtimeInput: { text: t } })); pushTurn('user', t); caption(himEl, t, false, 7000); setBusy(true); }
}
async function refresh(e) {
  if (!active || connecting) return;
  if (retries++ >= 3) return stop('Connection dropped' + (e && e.reason ? ': ' + e.reason : '') + ". I'll pick up where we left off.", 'dropped');
  connecting = true; setState('reconnecting'); setStatus('Reconnecting…'); setBusy(true);
  try { await connect(true); connecting = false; setState('listening'); setStatus('Listening…'); setBusy(false); }
  catch (err) { connecting = false; stop(err.message); }
}

// Invited accounts have a daily voice allowance: report live minutes once a minute; the server says when it's used up.
let beatT = null, beatAt = 0;
function voiceBeat(on) {
  if (beatT) { clearInterval(beatT); beatT = null; if (!on && beatAt && !OWNER()) { const sec = Math.round((Date.now() - beatAt) / 1000); if (sec > 2) fetch('/api/memory', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'voice_tick', seconds: Math.min(75, sec) }) }).catch(() => {}); } }
  beatAt = 0; if (!on || OWNER()) return;
  beatAt = Date.now();
  beatT = setInterval(async () => {
    const sec = Math.round((Date.now() - beatAt) / 1000); beatAt = Date.now();
    const r = await fetch('/api/memory', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'voice_tick', seconds: Math.min(75, sec) }) }).then(x => x.json()).catch(() => null);
    if (r && r.over && active) { beatAt = 0; stop(r.message || "That's today's time with Freya used up."); }
    else if (r && r.left_sec != null && r.left_sec <= 120 && r.left_sec > 60) toast('About 2 minutes of voice left today');
  }, 60e3);
}
// Microphone: attached for a live session; muting detaches it completely (tracks stopped, nothing captured or sent),
// while the session, her context, text and background tasks carry on. Unmuting re-attaches to the same session.
async function attachMic() {
      const mc = micCtx;
      try { micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); }
      catch (e) { return false; }
      if (mc !== micCtx) return false;
      if (!micCtx.__pcm) { await micCtx.audioWorklet.addModule(URL.createObjectURL(new Blob([micCtx.sampleRate === 16000 ? WORKLET : WORKLET_RS], { type: 'application/javascript' }))); micCtx.__pcm = true; }
      if (mc !== micCtx) { try { micStream && micStream.getTracks().forEach(t => t.stop()); } catch (e) {} return false; } // stopped while warming up
      micNode = new AudioWorkletNode(micCtx, 'pcm16');
      micSrc = micCtx.createMediaStreamSource(micStream); micSrc.connect(micNode);
      micNode.port.onmessage = e => {
        if (micMuted) return; // muted: nothing leaves the phone
        const s = new Int16Array(e.data); let sum = 0; for (let i = 0; i < s.length; i += 4) sum += s[i] * s[i];
        micLevel = Math.max(micLevel, Math.min(1, Math.sqrt(sum / (s.length / 4)) / 6000));
        // Echo guard: while she's speaking (and just after), her own voice from the speaker must not count as him.
        // Quiet frames are replaced with silence; speaking up clearly over her still interrupts (barge-in).
        const herTalking = sources.size > 0 || performance.now() - lastPlayEnd < 500;
        const lvl = Math.sqrt(sum / (s.length / 4)) / 6000;
        const data = herTalking && lvl < 0.35 ? new ArrayBuffer(e.data.byteLength) : e.data;
        if (window.freyaSalah && freyaSalah.on()) return; // salah mode: his recitation never reaches her as speech
        if (ws && ws.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64FromBuf(data), mimeType: 'audio/pcm;rate=16000' } } }));
      };
      if (window.freyaTiming) freyaTiming.mic = Math.round(performance.now() - freyaTiming.t0);
      return true;
}
function detachMic() {
  try { micSrc && micSrc.disconnect(); } catch (e) {} micSrc = null;
  try { if (micNode) { micNode.port.onmessage = null; micNode.disconnect(); } } catch (e) {} micNode = null;
  if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
}
window.freyaMic = {
  muted: () => micMuted,
  async set(m) {
    micMuted = !!m; document.body.classList.toggle('mic-muted', micMuted); updMicBtn();
    if (active && window.freyaContext) freyaContext(micMuted ? 'mic muted: they can type, you cannot hear them' : 'mic unmuted: you can hear them again');
    if (micMuted) { detachMic(); if (ws && ws.ws && ws.ws.readyState === 1) ws.out({ type: 'input_audio_buffer.clear' }); if (active) { setState('muted'); setStatus('Muted. Freya can still hear you by text.'); } }
    else if (active) { const ok = await attachMic().catch(() => false); setState('listening'); setStatus(ok ? 'Listening…' : 'Mic unavailable. Type to talk to her below.'); }
    return micMuted;
  },
  toggle() { return this.set(!micMuted); }
};
// Pop-out Freya (Android floating panel): a compact mic toggle beside Speak, same freyaMic (genuinely stops capture).
if (document.body.classList.contains('mini')) { const cmd = $('nx-command'); if (cmd && !$('mini-mic')) { const b = document.createElement('button'); b.id = 'mini-mic'; b.type = 'button'; b.setAttribute('aria-label', 'Mute microphone'); b.setAttribute('aria-pressed', 'false'); b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/><path class="x" d="M4 4l16 16"/></svg>'; b.onclick = () => window.freyaMic.toggle(); cmd.appendChild(b); } }
function updMiniMic() { const b = $('mini-mic'); if (!b) return; b.classList.toggle('off', micMuted); b.setAttribute('aria-pressed', String(micMuted)); b.setAttribute('aria-label', micMuted ? 'Unmute microphone' : 'Mute microphone'); }
function updMicBtn() { updMiniMic(); const b = $('nx-mic'); if (!b) return; b.classList.toggle('off', micMuted); b.setAttribute('aria-pressed', String(micMuted)); b.querySelector('span').textContent = micMuted ? 'Unmute' : 'Mute'; }
async function start() {
  if (connecting) return; connecting = true;
  setState('connecting'); setStatus('Connecting…'); clearCaptions();
  window.freyaTiming = { t0: performance.now() };
  try {
    if (!navigator.onLine) throw new Error("You're offline. Check your connection and try again.");
    buildOut();
    // iOS: a 16 kHz mic context can come out silent or distorted, so record at the native rate and downsample to 16 kHz in the worklet.
    micCtx = IOS ? new (window.AudioContext || window.webkitAudioContext)() : new AudioContext({ sampleRate: 16000 }); micCtx.resume().catch(() => {});
    // The mic warms up while she connects (in parallel, not before).
    const micP = micMuted ? Promise.resolve(true) : attachMic().catch(() => false);
    active = true; turnDone = false; finishing = null; himBuf = ''; herBuf = '';
    // Same conversation if he's back within 30 minutes (resume handle if still valid, else rebuilt from saved turns).
    try { localStorage.removeItem('freyaOpenQ'); } catch (e) {} if (window.freyaReplies) freyaReplies.hide();
    conv = readLS('freyaConv', conv); // the floating panel may have just been talking (shared thread)
    const gap = Date.now() - (conv.at || 0), special = forceOnboarding || briefPending || debriefPending || nudgePending;
    if (!conv.sid || gap > 30 * 60e3 || special) { conv = { sid: newSid(), at: Date.now() }; resumeHandle = null; contInfo = null; }
    else {
      resumeHandle = gap < 110 * 60e3 && conv.handle ? conv.handle : null;
      const why = conv.ended && !['stopped', 'picking'].includes(conv.ended) ? conv.ended : null;
      contInfo = why ? { why, ago: Math.round(gap / 60e3), quiet: wokeBy || why === 'panel', label: { dropped: 'the connection dropped', background: 'he left the app for a moment', killed: 'the app was closed', timeout: 'the session timed out' }[why] || 'of a glitch' } : null;
    }
    conv.fresh = gap > 30 * 60e3 || !conv.handle && !conv.ended; conv.ended = null; conv.at = Date.now(); saveConv(); flushTurns(); wokeBy = false;
    try { await connect(false); }
    catch (err) { if (!resumeHandle) throw err; resumeHandle = null; conv.handle = null; await connect(false); } // stale handle: fresh session, same memory
    connecting = false; voiceBeat(true);
    $('textbar').hidden = false; $('redo').hidden = true;
    setState('listening'); setStatus(mode === 'onboarding' ? 'Setting you up · listening…' : 'Listening…'); // live as soon as she's connected
    const micOk = await micP;
    if (window.freyaTiming) { freyaTiming.ready = Math.round(performance.now() - freyaTiming.t0); try { console.log('[freya] connect ms', JSON.stringify(freyaTiming)); } catch (e) {} }
    if (APP) try { FreyaAndroid.sessionActive(true); } catch (e) {}
    if (micMuted) { setState('muted'); setStatus('Muted. Type to talk to her, or unmute.'); return; }
    setState('listening');
    setStatus(micOk ? (mode === 'onboarding' ? 'Setting you up · listening…' : 'Listening…') : 'Mic is off. Type to talk to her below.');
  } catch (e) {
    connecting = false; stop(e.message || 'Something went wrong. Tap to try again.');
  }
}

function stop(msg, reason) {
  voiceBeat(false); vflush();
  if (window.freyaEyes) freyaEyes.close('session');
  if (active) { endConv(reason || 'dropped', document.hidden); if (lastHerQ && Date.now() - lastHerQ.at < 15 * 60e3) writeLS('freyaOpenQ', lastHerQ); lastHerQ = null; } // keepalive: the page may be going away
  active = false; setBusy(false); document.body.classList.remove('tooling');
  if (window.freyaSpecial) { const was = window.freyaSpecial.mode; window.freyaSpecial = null; document.body.classList.remove('guest-on', 'practice-on', 'futures-on'); if (window.freyaNeuro) freyaNeuro.specialEnded(); if (was === 'futures' && window.freyaFutures) freyaFutures.voiceEnded(); }
  if (APP) try { FreyaAndroid.sessionActive(false); } catch (e) {}
  const s = ws; ws = null; try { s && s.close(1000); } catch (e) {}
  detachMic();
  sources.forEach(x => { try { x.stop(); } catch (e) {} }); sources.clear(); nextTime = 0;
  micCtx && micCtx.close().catch(() => {}); micCtx = null;
  outCtx && outCtx.close().catch(() => {}); outCtx = null; analyser = null; outGain = null;
  $('textbar').hidden = document.body.dataset.neuroPage !== 'chat'; $('redo').hidden = !(onboardingState.configured && onboardingState.status === 'complete');
  setState('idle'); setStatus(msg || idleMsg);
  prefetchToken(1500); // the next tap connects instantly
}

orb.addEventListener('click', () => {
  if (!authed) return showLock();
  if (active) return stop(undefined, 'stopped');
  if (life && life.private && life.private.manualUntil) { post('/api/state', { action: 'private', on: false }).then(loadLife); }
  start();
});
orb.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); orb.click(); } });
// Touch / drag: subtle 3D tilt with parallax between the ring layers. A drag never counts as a tap.
(() => {
  const hud = orb.querySelector('.hud'); if (!hud || reduceMotion) return;
  let down = null, dragged = false;
  const tilt = e => {
    const r = orb.getBoundingClientRect(), cl = v => Math.max(-1, Math.min(1, v));
    const nx = cl(((e.clientX - r.left) / r.width - 0.5) * 2), ny = cl(((e.clientY - r.top) / r.height - 0.5) * 2);
    hud.style.setProperty('--tx', (nx * 18).toFixed(1) + 'deg'); hud.style.setProperty('--ty', (-ny * 18).toFixed(1) + 'deg');
  };
  const rest = () => { down = null; orb.classList.remove('drag'); hud.style.setProperty('--tx', '0deg'); hud.style.setProperty('--ty', '0deg'); };
  orb.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; dragged = false; orb.classList.add('drag'); tilt(e); try { orb.setPointerCapture(e.pointerId); } catch (x) {} });
  orb.addEventListener('pointermove', e => {
    if (!down) { if (e.pointerType === 'mouse') tilt(e); return; }
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) dragged = true;
    tilt(e);
  });
  orb.addEventListener('pointerup', rest); orb.addEventListener('pointercancel', rest);
  orb.addEventListener('pointerleave', e => { if (!down) rest(); });
  orb.parentElement.addEventListener('click', e => { if (dragged) { dragged = false; e.stopPropagation(); } }, true);
})();
$('textbar').addEventListener('submit', e => {
  e.preventDefault(); const t = $('textin').value.trim(); if (!t) return;
  if (!ws || ws.readyState !== 1) { if (!authed) return showLock(); pendingText = t; $('textin').value = ''; if (!active && !connecting) start(); return; }
  ws.send(JSON.stringify({ realtimeInput: { text: t } })); flushHim(); pushTurn('user', t); lastHerQ = null; caption(himEl, t, false, 7000); newHimTurn = true; $('textin').value = ''; setBusy(true);
});
// Leaving the app pauses her (camera first, instantly). Coming back picks the same conversation up where it was.
let pausedAt = 0, pickingAt = 0; // pickingAt: he's choosing a photo/video for her (the picker covers the app)
document.addEventListener('visibilitychange', () => {
  const picking = Date.now() - pickingAt < 120000;
  if (document.hidden) { if (window.freyaEyes) freyaEyes.close('background'); if (active) { pausedAt = picking ? 0 : Date.now(); stop(picking || MINI ? idleMsg : "Paused while you were away. I'll pick up where we left off.", MINI ? 'panel' : picking ? 'picking' : 'background'); } return; }
  if (pausedAt && Date.now() - pausedAt < 10 * 60e3 && APP && authed && !active && !connecting) { pausedAt = 0; setTimeout(() => { if (!document.hidden && !active) start(); }, 400); }
  else pausedAt = 0;
});

// ---------- onboarding status ----------
async function loadOnboarding() {
  try { const r = await getJ('/api/onboarding'); if (r.status === 401) return; onboardingState = r; }
  catch (e) { onboardingState = { configured: false }; }
  if (!onboardingState.configured) return;
  const st = onboardingState.status;
  if (st === 'awaiting_pledge' && onboardingState.plan) { idleMsg = 'Your plan is waiting for your signature.'; showWrap(onboardingState.plan); }
  else if (st !== 'complete' || forceOnboarding) idleMsg = greeting + " Before anything else, let's set you up properly. I'm ready when you are.";
  else { $('redo').hidden = false; showNotifyChip(false); }
  if (briefPending && st === 'complete') idleMsg = 'Your morning brief is ready when you are.';
  if (debriefPending && st === 'complete') idleMsg = 'Debrief ready. Tell me how it went.';
  if (!active) setStatus(idleMsg);
  window.dispatchEvent(new Event('freya:ready'));
}
$('redo').addEventListener('click', async () => {
  if (!confirm('Redo your setup with Freya? Your memories stay; she will walk you through it again.')) return;
  const r = await post('/api/onboarding', { action: 'reset' });
  if (r.ok) { onboardingState.status = 'not_started'; $('redo').hidden = true; idleMsg = "Fresh start. I'll walk you through it whenever you're ready."; setStatus(idleMsg); }
  else toast("Couldn't reset right now.");
});

// ---------- wrap-up: plan, PDF, pledge, contacts ----------
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let currentPlan = null, sigDirty = false;
function showWrap(plan) {
  currentPlan = plan;
  $('plan-headline').textContent = plan.headline || 'Your plan';
  $('plan-sections').innerHTML = (plan.sections || []).map((s, i) => `<div class="card" style="animation-delay:${i * 0.12}s"><b>${esc(s.area)}</b>${esc(s.focus)}<ul>${(s.actions || []).map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>`).join('');
  $('pledge').value = plan.pledge || '';
  if (!$('contacts').children.length) { addContact(); addContact(); }
  $('wrap').hidden = false; $('wrap').scrollTop = 0; setupSig();
}
function addContact() {
  const d = document.createElement('div'); d.className = 'contact';
  d.innerHTML = '<input placeholder="Name" data-k="name"><input placeholder="Relation (e.g. brother)" data-k="relation"><input placeholder="Phone number" type="tel" data-k="phone">';
  $('contacts').appendChild(d);
}
$('add-contact').addEventListener('click', addContact);
function setupSig() {
  const c = $('sig'), r = c.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  c.width = r.width * dpr; c.height = r.height * dpr;
  const x = c.getContext('2d'); x.scale(dpr, dpr); x.fillStyle = '#f7f0e2'; x.fillRect(0, 0, r.width, r.height);
  x.strokeStyle = '#1f1408'; x.lineWidth = 2.4; x.lineCap = x.lineJoin = 'round'; sigDirty = false;
  let drawing = false;
  c.onpointerdown = e => { drawing = true; c.setPointerCapture(e.pointerId); x.beginPath(); x.moveTo(e.offsetX, e.offsetY); };
  c.onpointermove = e => { if (!drawing) return; x.lineTo(e.offsetX, e.offsetY); x.stroke(); sigDirty = true; };
  c.onpointerup = c.onpointercancel = () => { drawing = false; };
}
$('sig-clear').addEventListener('click', setupSig);
function loadJsPdf() {
  if (window.jspdf) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'; s.onload = res; s.onerror = () => rej(new Error('PDF tool failed to load. Check your connection.')); document.head.appendChild(s); });
}
$('pdf').addEventListener('click', async () => {
  try {
    await loadJsPdf(); const { jsPDF } = window.jspdf; const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const W = 595, M = 50; let y = 60;
    const line = (t, size, color, gap) => { doc.setFontSize(size); doc.setTextColor(...color); for (const l of doc.splitTextToSize(String(t), W - 2 * M)) { if (y > 790) { doc.addPage(); y = 60; } doc.text(l, M, y); y += size * 1.35; } y += gap || 0; };
    line('F.R.E.Y.A.  ·  Life plan for ' + ME(), 11, [168, 100, 28], 6);
    line(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), 9, [120, 110, 100], 14);
    line(currentPlan.headline || '', 18, [30, 20, 8], 12);
    for (const s of currentPlan.sections || []) { line(s.area, 13, [168, 100, 28], 2); line(s.focus, 11, [40, 30, 20], 2); for (const a of s.actions || []) line('•  ' + a, 11, [40, 30, 20]); y += 10; }
    line('My pledge', 13, [168, 100, 28], 2); line($('pledge').value, 11, [40, 30, 20], 10);
    if (sigDirty) { if (y > 700) { doc.addPage(); y = 60; } doc.addImage($('sig').toDataURL('image/png'), 'PNG', M, y, 200, 200 * $('sig').height / $('sig').width); y += 200 * $('sig').height / $('sig').width + 10; line('Signed by Eesah', 9, [120, 110, 100]); }
    if (APP && window.FreyaAndroid.saveFile) {
      // Android app: the WebView can't do blob downloads, so hand the bytes to the app to save in Downloads.
      const r = JSON.parse(FreyaAndroid.saveFile(doc.output('datauristring').split(',')[1], 'FREYA-life-plan.pdf', 'application/pdf'));
      toast(r.ok ? 'Saved to Downloads · FREYA-life-plan.pdf' : (r.error || "Couldn't save the PDF."));
    } else doc.save('FREYA-life-plan.pdf');
  } catch (e) { toast(e.message || "Couldn't make the PDF."); }
});
$('commit').addEventListener('click', async () => {
  const err = $('wrap-err'); err.textContent = '';
  const contacts = [...document.querySelectorAll('.contact')].map(d => Object.fromEntries([...d.querySelectorAll('input')].map(i => [i.dataset.k, i.value.trim()]))).filter(c => c.name && c.phone);
  if (!$('pledge').value.trim()) return err.textContent = 'Your pledge is empty.';
  if (!sigDirty) return err.textContent = 'Sign with your finger first.';
  if (OWNER() && contacts.length < 2) return err.textContent = 'Add at least two emergency contacts with a name and phone number.';
  $('commit').disabled = true; $('commit').textContent = 'Saving…';
  const r = await post('/api/onboarding', { action: 'pledge', text: $('pledge').value.trim(), signature_png: $('sig').toDataURL('image/png'), contacts }).catch(() => ({ ok: false }));
  $('commit').disabled = false; $('commit').textContent = 'Sign & commit';
  if (!r.ok) return err.textContent = r.error || "Couldn't save. Check your connection and try again.";
  $('wrap').hidden = true; onboardingState.status = 'complete'; $('redo').hidden = false;
  idleMsg = `Signed and sealed, ${ME()}. I've got your back.`; setStatus(idleMsg); toast('Pledge saved'); window.dispatchEvent(new Event('freya:ready'));
  if (forceOnboarding) { forceOnboarding = false; history.replaceState(null, '', '/'); }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
Promise.resolve().then(boot); // after the whole script has run (boot uses the sign-in helpers defined below)

// ================= Sign-in (passkey, single owner) =================
let authed = false, life = null;
const b2u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const u2b = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer; };
function lockView(v) { document.querySelectorAll('#lock [data-v]').forEach(e => { e.hidden = e.dataset.v !== v; }); }
function showLock(view) {
  authed = false; if (active) stop();
  $('lock').hidden = false; $('lock-err').textContent = '';
  if (view) return lockView(view);
  getJ('/api/auth/status').then(s => lockView(s.enrolled ? 'unlock' : 'enrol')).catch(() => lockView('unlock'));
}
async function enrol(recovery) {
  const err = $('lock-err'); err.textContent = '';
  try {
    const o = await post('/api/auth/register-options', { recovery });
    if (!o.ok) throw new Error(o.error || 'Could not start setup.');
    const cred = await navigator.credentials.create({ publicKey: {
      ...o, challenge: u2b(o.challenge), user: { ...o.user, id: u2b(o.user.id) },
      excludeCredentials: (o.excludeCredentials || []).map(c => ({ ...c, id: u2b(c.id) }))
    } });
    const r = await post('/api/auth/register-verify', { response: {
      id: cred.id, rawId: b2u(cred.rawId), type: cred.type, authenticatorAttachment: cred.authenticatorAttachment || undefined,
      clientExtensionResults: cred.getClientExtensionResults(),
      response: { clientDataJSON: b2u(cred.response.clientDataJSON), attestationObject: b2u(cred.response.attestationObject), transports: cred.response.getTransports ? cred.response.getTransports() : [] }
    } });
    if (!r.ok) throw new Error(r.error || 'Setup failed.');
    authed = true; rememberCred(cred.id);
    if (r.recovery) { $('rcode').textContent = r.recovery; lockView('recovery'); } else unlocked();
  } catch (e) { err.textContent = e.name === 'NotAllowedError' ? 'Cancelled. Tap to try again.' : (e.message || 'Setup failed.'); }
}
// This device's own passkey: remembered after setup/sign-in, so sign-in asks only for it (never the cross-device QR).
const KEYMEM = 'neuroCred';
const myCred = () => { try { return localStorage.getItem(KEYMEM) || ''; } catch (e) { return ''; } };
const rememberCred = id => { try { if (id) localStorage.setItem(KEYMEM, id); } catch (e) {} };
// In-app browsers (Instagram, Facebook, TikTok, Snapchat, LinkedIn…) can't create passkeys: send them to Safari/Chrome.
const INAPP = /FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|TikTok|musical_ly|LinkedInApp|Pinterest|Twitter/i.test(navigator.userAgent) || !(window.PublicKeyCredential || (navigator.credentials && navigator.credentials.create));
function inAppView() {
  $('lock').hidden = false; lockView('inapp');
  $('inapp-msg').textContent = IOS ? 'This page opened inside another app. Open it in Safari to set up your passkey with Face ID.' : 'This page opened inside another app. Open it in Chrome to set up your passkey.';
  $('inapp-steps').innerHTML = IOS ? '<li>Tap <b>•••</b> or the <b>Share</b> button in this screen.</li><li>Tap <b>Open in Safari</b> (or <b>Open in browser</b>).</li><li>In Safari, tap <b>Create your passkey</b>.</li>' : '<li>Tap the <b>⋮</b> menu in this screen.</li><li>Tap <b>Open in Chrome</b>.</li>';
  $('btn-inapp-copy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(location.href).then(() => { $('btn-inapp-copy').textContent = 'Copied. Paste it into Safari'; }); };
}
async function unlock() {
  const err = $('lock-err'); err.textContent = '';
  try {
    const o = await post('/api/auth/login-options', { cred: myCred() || undefined });
    if (!o.ok) throw new Error(o.error || 'Could not start sign-in.');
    const cred = await navigator.credentials.get({ publicKey: { ...o, challenge: u2b(o.challenge), allowCredentials: (o.allowCredentials || []).map(c => ({ ...c, id: u2b(c.id) })) } });
    const r = await post('/api/auth/login-verify', { response: {
      id: cred.id, rawId: b2u(cred.rawId), type: cred.type, clientExtensionResults: cred.getClientExtensionResults(),
      response: { clientDataJSON: b2u(cred.response.clientDataJSON), authenticatorData: b2u(cred.response.authenticatorData), signature: b2u(cred.response.signature), userHandle: cred.response.userHandle ? b2u(cred.response.userHandle) : undefined }
    } });
    if (!r.ok) throw new Error(r.error || 'Sign-in failed.');
    rememberCred(cred.id);
    const st = await getJ('/api/auth/status').catch(() => ({})); if (st.user) setUser(st.user);
    authed = true; unlocked();
  } catch (e) { err.textContent = e.name === 'NotAllowedError' ? (EMAIL_READY ? (IOS && !myCred() ? 'No Neuro passkey on this iPhone yet. Sign in with an email code instead.' : 'Cancelled. Tap Unlock, or sign in with an email code.') : (IOS && !myCred() ? 'No Neuro passkey on this iPhone yet. If you are new, open your invite link in Safari to set one up.' : 'Cancelled. Tap Unlock to try again.')) : (e.message || 'Sign-in failed.'); if (EMAIL_READY) $('to-email').classList.add('strong'); }
}
function unlocked() { $('lock').hidden = true; loadOnboarding(); loadLife(); wakeGo(); a2hsMaybe(); }
// Who this is: names in her lines and which owner-only bits of the screen exist.
function setUser(u) {
  window.freyaUser = u || null;
  const tester = !OWNER();
  document.body.classList.toggle('tester', tester);
  if (tester) {
    greeting = greeting.replace('Eesah', ME()); idleMsg = idleMsg.replace(/Eesah/g, ME());
    const hint = document.querySelector('#contacts') && document.querySelector('#contacts').previousElementSibling;
    if (hint) hint.textContent = 'Optional. Freya only reaches them as a last resort, and never shares anything private.';
    if (!active && !connecting) setStatus(idleMsg);
  }
  window.dispatchEvent(new CustomEvent('freya:user', { detail: window.freyaUser }));
}
// ---------- invite link: ?invite=<token> → create their own passkey (their own, separate account) ----------
const INVITE_URL = new URLSearchParams(location.search).has('invite');
const INVITE = (() => { const q = new URLSearchParams(location.search).get('invite'); try { if (q) localStorage.setItem('neuroInvite', q); return q || localStorage.getItem('neuroInvite'); } catch (e) { return q; } })();
let invOpts = null, invAt = 0, invInfo = null;
async function invitePrefetch() {
  const r = await fetch('/api/auth/invite-options', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ t: INVITE }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'This invite link has expired or was already used. Ask for a new one.');
  invOpts = j; invAt = Date.now(); return j;
}
async function inviteLanding() {
  $('lock').hidden = false; lockView('invite'); $('lock-err').textContent = '';
  const i = await getJ('/api/auth/invite?t=' + encodeURIComponent(INVITE)).catch(() => ({}));
  if (!i.valid) { try { localStorage.removeItem('neuroInvite'); } catch (e) {} $('inv-msg').textContent = 'This invite link has expired or was already used. Ask for a new one.'; $('btn-invite').hidden = true; return; }
  invInfo = i;
  const caps = await pkCaps(); await emailReadyP;
  $('btn-inv-email').hidden = !EMAIL_READY;
  if (EMAIL_READY && !caps.platform) return emailFlow('signup', `Hi ${i.first}. You've been invited to Neuro. Enter your email and we'll send you a code to create your private account.`, true);
  $('inv-msg').textContent = `Hi ${i.first}. You've been invited to try Neuro. Create a passkey (Face ID or Touch ID) and this becomes your own private account: nobody else can see it, and you won't need a password.` + (EMAIL_READY ? ' Or use your email if you prefer.' : '');
  $('inv-exp').textContent = 'Link valid until ' + new Date(i.expires_at).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' (UK time), and works once.';
  // Fetch the passkey options now, so the tap goes straight to Face ID (iOS needs the prompt inside the tap).
  invitePrefetch().catch(e => { $('lock-err').textContent = e.message; });
}
async function inviteAccept() {
  const err = $('lock-err'); err.textContent = ''; const btn = $('btn-invite'); btn.disabled = true;
  try {
    const o = invOpts && Date.now() - invAt < 4 * 60e3 ? invOpts : await invitePrefetch(); invOpts = null;
    pkAbort = new AbortController(); pkPending = Date.now();
    const cred = await navigator.credentials.create({ signal: pkAbort.signal, publicKey: {
      ...o, challenge: u2b(o.challenge), user: { ...o.user, id: u2b(o.user.id) },
      excludeCredentials: (o.excludeCredentials || []).map(c => ({ ...c, id: u2b(c.id) }))
    } });
    pkPending = 0;
    const r = await post('/api/auth/invite-verify', { t: INVITE, response: {
      id: cred.id, rawId: b2u(cred.rawId), type: cred.type, authenticatorAttachment: cred.authenticatorAttachment || undefined,
      clientExtensionResults: cred.getClientExtensionResults(),
      response: { clientDataJSON: b2u(cred.response.clientDataJSON), attestationObject: b2u(cred.response.attestationObject), transports: cred.response.getTransports ? cred.response.getTransports() : [] }
    } });
    if (!r.ok) throw new Error(r.error || 'Setup failed.');
    rememberCred(cred.id); try { localStorage.removeItem('neuroInvite'); } catch (e) {}
    history.replaceState(null, '', '/');
    const s = await getJ('/api/auth/status').catch(() => ({}));
    authed = true; setUser(s.user || { first: r.first, name: r.name, owner: false });
    if (IOS && !standalone()) { $('inv-done').textContent = `You're in, ${r.first}. Next, put Neuro on your Home Screen so it opens like an app.`; lockView('welcome'); a2hsSteps($('inv-steps')); try { localStorage.setItem('neuroA2hs', '1'); } catch (e) {} }
    else unlocked();
  } catch (e) {
    if (pkAbort && pkAbort.signal.aborted) return; // they chose email while the passkey sheet was open
    if (EMAIL_READY && PK_FAIL.test(e.name || '')) { emailFlow('signup', `No problem${invInfo ? ', ' + invInfo.first : ''}. Let's use your email instead. It takes a few seconds.`); return; }
    err.textContent = e.name === 'NotAllowedError' ? 'Cancelled. Tap to try again.' : e.name === 'InvalidStateError' ? 'This device already has a passkey for this account. Go to the app and tap Unlock.' : (e.message || 'Setup failed.');
    invitePrefetch().catch(() => {});
  } finally { btn.disabled = false; pkPending = 0; }
}
// ---------- email one-time code (sign-up with invite, sign-in, recovery) ----------
// Passkeys stay the fast path; email is always there when a device can't (or won't) make one. Never sends anyone to Settings.
let EMAIL_READY = false, pkAbort = null, pkPending = 0, emMode = 'signin', emAddr = '', emBack = 'unlock';
const PK_FAIL = /NotAllowedError|InvalidStateError|NotSupportedError|SecurityError|AbortError|UnknownError|ConstraintError|TypeError/;
const emailReadyP = getJ('/api/auth/status').then(s => { EMAIL_READY = !!s.email_ready; return s; }).catch(() => ({}));
async function pkCaps() {
  const out = { webauthn: !!window.PublicKeyCredential, platform: false };
  if (!out.webauthn) return out;
  try { if (PublicKeyCredential.getClientCapabilities) { const c = await PublicKeyCredential.getClientCapabilities(); if (c && (c.passkeyPlatformAuthenticator || c.userVerifyingPlatformAuthenticator)) out.platform = true; } } catch (e) {}
  try { if (!out.platform && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) out.platform = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch (e) {}
  return out;
}
window.freyaPkCaps = pkCaps;
// iOS can bounce to Settings instead of finishing the passkey: when they come back, email is right there.
document.addEventListener('visibilitychange', () => { if (!document.hidden && pkPending && Date.now() - pkPending > 1500 && EMAIL_READY && !$('lock').hidden) { $('btn-inv-email').hidden = false; $('btn-inv-email').classList.add('strong'); $('lock-err').textContent = 'Passkey not working on this phone? Use your email instead.'; } });
function emailFlow(mode, msg, noBack) {
  if (pkAbort) try { pkAbort.abort(); } catch (e) {}
  emMode = mode; $('lock').hidden = false; $('lock-err').textContent = ''; lockView('email');
  $('em-msg').textContent = msg || (mode === 'signup' ? 'Enter your email and we\'ll send you a code to create your account.' : 'Enter the email on your Neuro account. We\'ll send you a 6-digit code.');
  $('em-f1').hidden = false; $('em-f2').hidden = true; $('em-back').hidden = !!noBack; emBack = mode === 'signup' ? 'invite' : 'unlock';
  setTimeout(() => $('em-addr').focus(), 60);
}
async function emailSend() {
  const err = $('lock-err'); err.textContent = ''; emAddr = $('em-addr').value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(emAddr)) { err.textContent = 'That email address doesn\'t look right.'; return; }
  const btn = $('em-f1').querySelector('button'); btn.disabled = true;
  try {
    const r = await post('/api/auth/email-start', { email: emAddr, purpose: emMode, t: emMode === 'signup' ? INVITE : undefined });
    if (!r.ok) throw new Error(r.error === 'email_unavailable' ? 'Email codes aren\'t switched on yet. Use your passkey for now.' : (r.error || 'Couldn\'t send the code.'));
    $('em-f1').hidden = true; $('em-f2').hidden = false; $('em-code').value = '';
    $('em-sent').textContent = r.purpose === 'signin' && emMode === 'signup' ? `If ${emAddr} already has a Neuro account, we've sent a sign-in code to it. Otherwise we've sent a code to create yours. Check your inbox (and spam).` : emMode === 'signin' ? `If ${emAddr} has a Neuro account, a code is on its way. Check your inbox (and spam).` : `We've sent a code to ${emAddr}. Check your inbox (and spam).`;
    setTimeout(() => $('em-code').focus(), 60);
  } catch (e) { err.textContent = e.message; } finally { btn.disabled = false; }
}
async function emailVerify() {
  const err = $('lock-err'); err.textContent = ''; const code = $('em-code').value.replace(/\D/g, '');
  if (code.length !== 6) { err.textContent = 'Enter the 6-digit code from the email.'; return; }
  const btn = $('em-f2').querySelector('button'); btn.disabled = true;
  try {
    const r = await post('/api/auth/email-verify', { email: emAddr, code });
    if (!r.ok) throw new Error(r.error || 'That code isn\'t right.');
    try { localStorage.removeItem('neuroInvite'); } catch (e) {}
    if (location.search) history.replaceState(null, '', '/');
    const st = await getJ('/api/auth/status').catch(() => ({}));
    authed = true; setUser(st.user || { first: r.first, name: r.name, owner: false });
    await afterSignIn(r.first, r.created, st.user);
  } catch (e) { err.textContent = e.message; } finally { btn.disabled = false; }
}
// After an email sign-in: an optional passkey for next time, and (iPhone, in Safari) the Home Screen steps.
async function afterSignIn(first, created, user) {
  const caps = await pkCaps();
  const offerPk = caps.platform && !INAPP && !myCred();
  const iosA2hs = IOS && !standalone();
  if (!offerPk && !iosA2hs) return unlocked();
  $('inv-done').textContent = (created ? `You're in, ${first}.` : `Welcome back, ${first}.`) + (offerPk ? ' Want to sign in with Face ID next time? It\'s optional.' : '') + (iosA2hs ? ' Then put Neuro on your Home Screen so it opens like an app.' : '');
  $('btn-add-pk').hidden = !offerPk; $('btn-add-pk').textContent = IOS ? 'Add Face ID for faster sign-in' : 'Add a passkey for faster sign-in';
  $('inv-steps').innerHTML = ''; if (iosA2hs) { a2hsSteps($('inv-steps')); try { localStorage.setItem('neuroA2hs', '1'); } catch (e) {} }
  $('btn-welcome').textContent = iosA2hs ? 'Continue in Safari for now' : 'Continue';
  lockView('welcome');
}
// Add a passkey to the signed-in account (Settings, or right after an email sign-in). Any passkey provider.
async function addPasskey() {
  const o = await post('/api/auth/register-options', {});
  if (!o.ok) throw new Error(o.error || 'Could not start.');
  const cred = await navigator.credentials.create({ publicKey: { ...o, challenge: u2b(o.challenge), user: { ...o.user, id: u2b(o.user.id) }, excludeCredentials: (o.excludeCredentials || []).map(c => ({ ...c, id: u2b(c.id) })) } });
  const r = await post('/api/auth/register-verify', { response: { id: cred.id, rawId: b2u(cred.rawId), type: cred.type, authenticatorAttachment: cred.authenticatorAttachment || undefined, clientExtensionResults: cred.getClientExtensionResults(),
    response: { clientDataJSON: b2u(cred.response.clientDataJSON), attestationObject: b2u(cred.response.attestationObject), transports: cred.response.getTransports ? cred.response.getTransports() : [] } } });
  if (!r.ok) throw new Error(r.error || 'Could not save the passkey.');
  rememberCred(cred.id); return true;
}
// Settings: add / verify an email while signed in (the only way to link one to an existing account).
window.freyaAuth = {
  status: () => getJ('/api/auth/status'),
  pkCaps, addPasskey,
  emailStart: email => post('/api/auth/email-start', { email, purpose: 'add_email' }),
  emailVerify: (email, code) => post('/api/auth/email-verify', { email, code })
};
$('btn-inv-email').addEventListener('click', () => emailFlow('signup', invInfo ? `Hi ${invInfo.first}. Enter your email and we'll send you a code to create your account.` : undefined));
$('to-email').addEventListener('click', () => emailFlow('signin'));
$('em-f1').addEventListener('submit', e => { e.preventDefault(); emailSend(); });
$('em-f2').addEventListener('submit', e => { e.preventDefault(); emailVerify(); });
$('em-code').addEventListener('input', e => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); e.target.value = v; if (v.length === 6) emailVerify(); });
$('em-resend').addEventListener('click', () => { $('em-f2').hidden = true; $('em-f1').hidden = false; emailSend(); });
$('em-change').addEventListener('click', () => { $('em-f2').hidden = true; $('em-f1').hidden = false; $('em-addr').focus(); });
$('em-back').addEventListener('click', () => { $('lock-err').textContent = ''; if (emBack === 'invite' && INVITE && !INAPP) { lockView('invite'); invitePrefetch().catch(() => {}); } else if (INAPP && INVITE) inAppView(); else lockView('unlock'); });
$('btn-add-pk').addEventListener('click', async () => { const b = $('btn-add-pk'); b.disabled = true; try { await addPasskey(); toast('Passkey added'); b.hidden = true; if (!(IOS && !standalone())) unlocked(); } catch (e) { $('lock-err').textContent = e.name === 'NotAllowedError' ? 'No problem. You can add one later in Settings.' : (e.message || 'Could not add a passkey.'); } finally { b.disabled = false; } });

// ---------- iPhone: "Add to Home Screen" guide (Safari only, first visit) ----------
const standalone = () => window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
function a2hsSteps(el) {
  el.innerHTML = `<ol class="a2hs-steps"><li>Tap the <b>Share</b> button <span aria-hidden="true">(the square with an arrow, at the bottom of Safari)</span>.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>, then open <b>Neuro</b> from your Home Screen and ${myCred() ? 'tap <b>Unlock</b>. Your passkey signs you in.' : 'sign in once more with an email code (the Home Screen app keeps its own sign-in).'}</li></ol><p class="hint">Freya needs the microphone: allow it when she first asks.</p>`;
}
function a2hsMaybe() {
  if (!IOS || standalone()) return;
  try { if (localStorage.getItem('neuroA2hs')) return; localStorage.setItem('neuroA2hs', '1'); } catch (e) {}
  const c = $('a2hs'); a2hsSteps($('a2hs-steps')); c.hidden = false;
}
$('a2hs-close').addEventListener('click', () => { $('a2hs').hidden = true; });
$('btn-invite').addEventListener('click', inviteAccept);
$('btn-welcome').addEventListener('click', () => unlocked());
// "Freya" wake word (Android app): ?wake=1 or window.freyaWake() starts talking straight away once signed in.
function wakeGo() {
  if (!wakePending || !authed) return;
  wakePending = false;
  if (location.search) history.replaceState(null, '', '/');
  if (!active && !connecting) { wokeBy = true; start(); }
}
window.freyaWake = () => { wakePending = true; if (authed) wakeGo(); else { showLock('unlock'); unlock(); } };
$('btn-enrol').addEventListener('click', () => enrol());
$('btn-unlock').addEventListener('click', unlock);
$('btn-saved').addEventListener('click', unlocked);
$('btn-copy').addEventListener('click', () => { navigator.clipboard && navigator.clipboard.writeText($('rcode').textContent).then(() => toast('Recovery code copied')); });
$('to-recover').addEventListener('click', () => lockView('recover'));
$('btn-recover').addEventListener('click', () => enrol($('recin').value.trim()));
$('back-unlock').addEventListener('click', () => lockView('unlock'));
async function boot() {
  if (INVITE && INAPP) { inAppView(); await emailReadyP; if (EMAIL_READY) { $('btn-inapp-email').hidden = false; $('btn-inapp-email').onclick = async () => { const i = await getJ('/api/auth/invite?t=' + encodeURIComponent(INVITE)).catch(() => ({})); if (i.valid) invInfo = i; emailFlow('signup', i.valid ? `Hi ${i.first}. Enter your email and we'll send you a code.` : 'This invite link has expired or was already used. Ask for a new one.', true); }; } return; }
  if (INVITE) { const s0 = await getJ('/api/auth/status').catch(() => ({})); if (s0.ok && s0.authed && s0.user && (!s0.user.owner || !INVITE_URL)) { try { localStorage.removeItem('neuroInvite'); } catch (e) {} history.replaceState(null, '', '/'); authed = true; setUser(s0.user); return unlocked(); } return inviteLanding(); }
  const s = await getJ('/api/auth/status').catch(() => ({ ok: false }));
  EMAIL_READY = !!s.email_ready;
  if (s.ok && s.user) setUser(s.user);
  if (s.ok && s.authed) { authed = true; return unlocked(); }
  if (!s.ok) { authed = true; loadOnboarding(); return wakeGo(); } // memory not configured: voice-only mode
  showLock(s.enrolled ? 'unlock' : 'enrol');
  // One tap: the fingerprint prompt appears straight away, but only where it can't turn into the iPhone
  // "use a passkey from another device" QR: a device that has set up here before, or a non-iPhone.
  const known = !!myCred();
  if ($('unlock-new')) { $('unlock-new').hidden = !(IOS && !known); $('to-recover').hidden = IOS && !known; if (EMAIL_READY) $('unlock-new').textContent = 'New to Neuro? Open the invite link you were sent. Already have an account? Unlock with your passkey, or sign in with an email code.'; }
  $('to-email').hidden = !EMAIL_READY;
  if (s.enrolled && (known || !IOS)) unlock();
}

// ================= Daily life: next prayer, dots, private mode =================
const PR = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'], cap = n => n[0].toUpperCase() + n.slice(1);
async function loadLife() {
  const r = await getJ('/api/state').catch(() => null);
  if (!r || !r.ok) return;
  life = r; renderLife();
}
function renderLife() {
  if (!life || !life.schedule) return;
  $('top').hidden = false;
  const sc = life.schedule, n = sc.next;
  const pv = life.private || {};
  document.body.classList.toggle('private', !!pv.on);
  let txt = '';
  if (pv.on) txt = pv.manualUntil ? 'Private · standing down' : pv.auto ? `Private · ${cap(pv.auto.prayer)} until ${pv.auto.until}` : `In a meeting · until ${pv.meeting.until}`;
  else if (n) {
    const target = n.iqamah || n.adhan, mins = minutesUntil(target, n.day);
    txt = `${n.prayer === 'dhuhr' && sc.today.jumuah && n.day === 'today' ? "Jumu'ah" : cap(n.prayer)} ${n.iqamah ? "jama'ah " : ''}${target} · ${fmtIn(mins)}`;
  }
  $('next').textContent = txt + (sc.travelling ? ' · travelling' : sc.today.source !== 'mawaqit' ? ' · calculated' : '');
  if (window.freyaSalahPanel) freyaSalahPanel.render();
  if (!active) setStatus(pv.on && pv.auto && !pv.manualUntil ? `Salah time. I'll be here after ${cap(pv.auto.prayer)}.` : pv.on && pv.meeting && !pv.manualUntil ? `You're in "${pv.meeting.summary}". I'll keep quiet.` : idleMsg);
  showGoogleChip(false);
  $('mbtn').hidden = !OWNER() || onboardingState.status !== 'complete';
  if (moneyPending && onboardingState.status === 'complete') { moneyPending = false; history.replaceState(null, '', '/'); openMoney(); }
}
// prayer clock: the user's own prayer time zone from the schedule (never a fixed city)
function salahTz() { const z = life && life.schedule && life.schedule.tz; try { if (z) { new Intl.DateTimeFormat('en', { timeZone: z }); return z; } } catch (e) {} return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; }
function minutesUntil(hm, day) {
  const [h, m] = hm.split(':').map(Number);
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: salahTz() }));
  return h * 60 + m + (day === 'tomorrow' ? 1440 : 0) - (now.getHours() * 60 + now.getMinutes());
}
const fmtIn = m => m <= 0 ? 'now' : m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)}h ${m % 60}m`;
setInterval(() => { if (authed && life) { renderLife(); } }, 30000);
setInterval(() => { if (authed && !document.hidden) loadLife(); }, 5 * 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && authed) loadLife(); });
// ================= Salah: view-only tracker behind a button. Only Freya logs a prayer, with proof. =================
window.freyaSalahPanel = (() => {
  const btn = $('sbtn'), view = $('salahv');
  const EV = { camera: 'Camera-assisted record', masjid: 'Camera-assisted · masjid photo', freya: 'Marked by Freya' };
  const DONE = ['done', 'prayed', 'jamaah', 'qada'];
  const nowMin = () => { const n = new Date(new Date().toLocaleString('en-US', { timeZone: salahTz() })); return n.getHours() * 60 + n.getMinutes(); };
  const toM = hm => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + m; };
  function rows() {
    const sc = life && life.schedule, hs = (life && life.habits) || [], due = life && life.due;
    return PR.map((p, i) => {
      const h = hs.find(x => x.kind === 'prayer' && x.name.toLowerCase() === p) || {}, t = sc && sc.today && sc.today.prayers ? sc.today.prayers[p] : null;
      const st = h.today || '', done = DONE.includes(st);
      let label = done ? (EV[h.evidence] || (st === 'jamaah' ? "Logged · jama'ah" : 'Logged')) + (st === 'qada' ? ' · qada' : '') : st === 'missed' ? 'You told Freya' : '';
      if (!label) label = due && due.prayer === p ? 'Due now' : t && toM(t.adhan) > nowMin() ? 'Later' : 'No record';
      return { p, t, done, st, label, due: !!(due && due.prayer === p && !done) };
    });
  }
  function render() {
    if (!life || !life.schedule) { // Islamic Mode off: no Salah entry. On but no location yet: the button opens Deen to set it up.
      const isl = !!(window.freyaDeen && window.freyaNeuro && freyaNeuro.prefs && freyaNeuro.prefs().islamicMode);
      btn.hidden = !(isl && onboardingState && onboardingState.status === 'complete') || document.body.classList.contains('mini'); view.hidden = true; return;
    }
    btn.hidden = !(onboardingState && onboardingState.status === 'complete') || document.body.classList.contains('mini');
    const r = rows();
    btn.querySelector('b').textContent = ''; // no scores: the Deen screen shows honest records, not a tally
    btn.classList.toggle('due', r.some(x => x.due));
    btn.setAttribute('aria-label', r.some(x => x.due) ? 'Deen: a prayer is due now' : 'Open Deen');
    if (!view.hidden) fill();
  }
  function fill() {
    const sc = life.schedule, r = rows(), due = r.find(x => x.due), nx = sc.next;
    $('sv-next').textContent = nx ? `Next · ${cap(nx.prayer)} ${nx.iqamah ? "jama'ah " + nx.iqamah : nx.adhan}${nx.day === 'tomorrow' ? ' tomorrow' : ''}` : '';
    $('sv-list').innerHTML = r.map(x => `<div class="sv-row ${x.done ? 'done' : ''} ${x.st === 'missed' ? 'missed' : ''} ${x.due ? 'due' : ''}"><i></i><span class="sv-n">${cap(x.p)}</span><span class="sv-t">${x.t ? esc(x.t.adhan) + (x.t.iqamah ? ' · ' + esc(x.t.iqamah) : '') : ''}</span><span class="sv-s">${esc(x.label)}</span></div>`).join('');
    $('sv-pray').textContent = due ? `Camera-Assisted Record · ${cap(due.p)}` : 'Camera-Assisted Record';
  }
  function open() { view.hidden = false; fill(); loadLife(); }
  btn.addEventListener('click', () => { if (!authed) return showLock(); if (window.freyaDeen && window.freyaNeuro && freyaNeuro.prefs().islamicMode) return freyaNeuro.go('deen'); open(); });
  $('sv-close').addEventListener('click', () => { view.hidden = true; });
  view.addEventListener('click', e => { if (e.target === view) view.hidden = true; });
  $('sv-pray').addEventListener('click', () => { view.hidden = true; if (window.freyaEyes) freyaEyes.open({ salah: true }); });
  $('sv-photo').addEventListener('click', () => { view.hidden = true; if (window.freyaEyes) freyaEyes.masjidPhoto(); });
  return { render, open, refresh: () => loadLife() };
})();
// Check-in from a notification: /?log=asr (no ticking: she needs to see it)
(function () {
  const p = new URLSearchParams(location.search).get('log');
  if (!p || !PR.includes(p)) return;
  $('logq-title').textContent = `${cap(p)}: show Freya and she'll log it.`; $('logq').hidden = false;
  $('logq').onclick = e => {
    const st = e.target.dataset && e.target.dataset.s; if (!st) return;
    $('logq').hidden = true; history.replaceState(null, '', '/');
    if (st === 'pray' && window.freyaEyes) freyaEyes.open({ salah: true });
    if (st === 'photo' && window.freyaEyes) freyaEyes.masjidPhoto();
  };
})();

// ================= Notifications =================
function showNotifyChip(force) {
  if (!('Notification' in window) || !('PushManager' in window)) return;
  if (Notification.permission === 'granted') { ensurePush(); return; }
  if (Notification.permission === 'default' && (force || (onboardingState.status === 'complete'))) $('notify').hidden = false;
}
async function ensurePush() {
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const k = await getJ('/api/push'); if (!k.ok) return;
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u2b(k.publicKey) });
    }
    await post('/api/push', { action: 'subscribe', sub: sub.toJSON() });
    return true;
  } catch (e) { return false; }
}
window.freyaPushOn = async () => { // used by Deen salah alerts: asks permission only when the user switches alerts on
  if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) return 'unsupported';
  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (p !== 'granted') return 'blocked';
  return (await ensurePush()) ? 'on' : 'failed';
};
$('notify').addEventListener('click', async () => {
  const p = await Notification.requestPermission();
  $('notify').hidden = true;
  if (p === 'granted' && await ensurePush()) { await post('/api/push', { action: 'test' }); toast('Reminders on'); }
  else toast('Notifications are blocked. You can allow them in phone settings.');
});


// ================= Google Workspace =================
function showGoogleChip(force) {
  if (!OWNER()) { $('gchip').hidden = true; $('glink').hidden = true; return; } // Google (JSE) is the owner's only
  const gg = (life && life.google) || {};
  const done = onboardingState.status === 'complete';
  const chip = $('gchip');
  if (gg.connected) { chip.hidden = true; $('glink').hidden = !done; $('glink').textContent = 'Google ✓'; return; }
  $('glink').hidden = true;
  if (gg.status === 'expired') { chip.textContent = 'Reconnect Google'; chip.hidden = false; return; }
  if (force || (done && gg.status !== 'disconnected')) { chip.textContent = 'Connect Google (JSE)'; chip.hidden = false; }
}
$('gchip').addEventListener('click', () => { if (active) stop(); location.href = '/api/google/start'; });
$('glink').addEventListener('click', async () => {
  if (!confirm(`Disconnect Google (${(life.google && life.google.email) || 'JSE'})? Freya will stop seeing your calendar, email and Drive.`)) return;
  const r = await post('/api/google/disconnect', {}); if (r.ok) { toast('Google disconnected'); loadLife(); }
});
function card(html) { $('card-body').innerHTML = html; $('card').hidden = false; }
function hideCard() { $('card').hidden = true; }
const fmtWhen = (s, e) => { try { const d = new Date(s); return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + s.slice(11, 16) + (e ? '–' + e.slice(11, 16) : ''); } catch (x) { return s; } };
function showEventCard(kind, a) {
  card(`<p class="kicker">${kind === 'create_event' ? 'New event' : 'Change event'} · needs your OK</p><h3>${esc(a.title || '(same title)')}</h3><p>${a.start ? esc(fmtWhen(a.start, a.end)) : ''}${a.location ? '<br>' + esc(a.location) : ''}${a.add_meet ? '<br>With Google Meet' : ''}${a.attendees && a.attendees.length ? '<br>Guests: ' + esc(a.attendees.join(', ')) + ' (no invites sent)' : ''}</p><div class="row"><button class="ghost" data-c="cancel">Cancel</button><button data-c="ok">Confirm</button></div>`);
}
function showDraftCard(d) {
  card(`<p class="kicker">Draft saved · not sent</p><h3>${esc(d.subject || '(no subject)')}</h3><p class="hint">To: ${esc(d.to || '—')}</p><pre>${esc(d.body || '')}</pre><div class="row"><button class="ghost" data-c="close">Close</button><a class="btn" href="${d.link}" target="_blank" rel="noopener">Open Gmail drafts</a></div>`);
}
async function runPending() {
  const pa = pendingAction; pendingAction = null; if (!pa) return 'Nothing pending.';
  const r = await post('/api/google/' + pa.kind, pa.args);
  if (r.ok) { hideCard(); toast(pa.kind === 'create_event' ? 'Added to calendar' : 'Event updated'); return 'Done: ' + JSON.stringify(r.event); }
  card(`<p class="err">${esc(r.error || 'Calendar update failed.')}</p><div class="row"><button class="ghost" data-c="close">Close</button></div>`);
  return 'Failed: ' + (r.error || 'unknown');
}
$('card').addEventListener('click', async e => {
  const c = e.target.dataset && e.target.dataset.c; if (!c) return;
  if (c === 'close') return hideCard();
  if (c === 'cancel') { pendingAction = null; hideCard(); if (ws && ws.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { text: '(Cue: he tapped Cancel on the card. Nothing was written.)' } })); return; }
  if (c === 'ok') { const res = await runPending(); if (ws && ws.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { text: '(Cue: he tapped Confirm. Result: ' + res + ' Acknowledge in a few words.)' } })); }
});


// ================= Money (read-only) =================
var moneyPending = new URLSearchParams(location.search).has('money');
const gb = n => (n < 0 ? '-£' : '£') + Math.abs(+n || 0).toLocaleString('en-GB', { maximumFractionDigits: Math.abs(n) < 100 ? 2 : 0, minimumFractionDigits: Math.abs(n) < 100 && n % 1 ? 2 : 0 });
async function openMoney() {
  $('money').hidden = false; $('mbody').innerHTML = '<p class="hint">Loading…</p>';
  const r = await getJ('/api/money/summary');
  if (!r.ok || r.empty) { $('mbody').innerHTML = `<p class="hint">${esc(r.error || 'Money is not available right now.')}</p>`; return; }
  const b = r.balances, m = r.this_month, top = (r.insights || [])[0];
  const max = Math.max(1, ...m.by_category.map(c => Math.max(c.spent, c.usual)));
  const asOf = r.as_of ? new Date(r.as_of).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  $('mbody').innerHTML = `
    <div><div class="mtotal">${gb(b.total)}</div><div class="msub">Across ${b.accounts.length} account${b.accounts.length === 1 ? '' : 's'}${asOf ? ' · updated ' + esc(asOf) : ''}</div></div>
    ${top ? `<div class="minsight ${top.level}">${esc(top.text)}</div>` : '<div class="minsight">Nothing needs your attention. Keep going.</div>'}
    <div>${b.accounts.map(a => `<div class="macc"><span>${esc(a.name)} <span class="msub">${esc(a.type)}</span></span><span>${gb(a.balance)}</span></div>`).join('')}</div>
    <div><h3>This month · ${gb(m.spent)} spent</h3><p class="msub" style="margin:4px 0 8px">Line marks your usual for a full month. Income so far ${gb(m.income)}.</p>
      ${m.by_category.slice(0, 9).map(c => `<div class="mcat"><span>${esc(c.category)}</span><div class="mbar"><i style="width:${(c.spent / max * 100).toFixed(1)}%"></i>${c.usual ? `<b style="left:${Math.min(99, c.usual / max * 100).toFixed(1)}%"></b>` : ''}</div><span>${gb(c.spent)}</span></div>`).join('') || '<p class="hint">No spending yet this month.</p>'}</div>
    ${r.upcoming && r.upcoming.length ? `<div><h3>Due soon</h3><div class="mlist">${r.upcoming.slice(0, 6).map(u => `<div><span>${esc(u.name)} · ${esc(new Date(u.due + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }))}</span><span>${gb(u.amount)}</span></div>`).join('')}</div></div>` : ''}
    ${(r.insights || []).length > 1 ? `<div><h3>Also</h3><div class="mlist">${r.insights.slice(1, 5).map(i => `<div><span>${esc(i.text)}</span></div>`).join('')}</div></div>` : ''}
    <div><h3>Patterns</h3><div class="mlist">${(r.patterns || []).length ? r.patterns.slice(0, 4).map(t => `<div><span>${esc(t)}</span></div>`).join('') : '<div><span>Still getting to know how you spend. I\'ll share what I notice as we go.</span></div>'}</div></div>
    ${r.goal ? `<div><h3>Goal</h3><div class="mlist"><div><span>${esc(r.goal.label)}${r.goal.by ? ' · by ' + esc(r.goal.by) : ''}</span><span>${r.goal.amount ? gb(r.goal.amount) : gb(r.goal.monthly) + '/mo'}</span></div></div></div>` : ''}
    <p class="msub">Ask Freya "what if…" to run 10,000 futures. Read-only: she can't move money.</p>`;
}
$('mbtn').addEventListener('click', openMoney);
$('mclose').addEventListener('click', () => { $('money').hidden = true; });

// ---------- Android app settings ----------
if (APP) { const ab = $('appbtn'); if (ab) { ab.hidden = false; ab.addEventListener('click', () => FreyaAndroid.openSettings()); } }

// ---------- volume control ----------
(() => {
  const b = $('volbtn'), r = $('volr'); if (!b || !r) return;
  r.value = Math.round(curVol() * 100);
  b.addEventListener('click', () => { r.hidden = !r.hidden; r.value = Math.round(curVol() * 100); });
  r.addEventListener('input', () => setVol(r.value / 100));
  r.addEventListener('change', () => { toast('Her volume · ' + r.value + '%' + (isNight() ? ' (night)' : '')); setTimeout(() => { r.hidden = true; }, 1500); });
})();

// Android volume keys also step her in-app volume so they always make an audible difference.
window.freyaVolumeKey = dir => { const v = setVol(curVol() + (dir > 0 ? 0.1 : -0.1)); toast('Her volume · ' + Math.round(v * 100) + '%'); };
