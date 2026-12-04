// OpenAI Realtime client path, end to end in a real browser against the local stack (real API handlers for tools),
// with /api/token answering provider=openai and a scripted fake Realtime socket. Checks: auth subprotocol uses the
// ephemeral secret (no API key), mic audio is resampled to 24 kHz and streamed, her audio plays (orb speaking),
// captions, barge-in truncation, and a function call runs the real tool and returns function_call_output.
// Run: NODE_PATH=/workspace/mu-e2e/node_modules SUPABASE_URL=http://127.0.0.1:3011 SUPABASE_SECRET_KEY=sb_secret_local BASE=http://127.0.0.1:8097/ node tests/openai.mock-e2e.js
const { chromium } = require('playwright');
const { sign } = require('../api/_auth');
const BASE = process.env.BASE || 'http://127.0.0.1:8097/';
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m + (x ? ' :: ' + x : '')); } };
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 412, height: 891 }, permissions: ['microphone'] });
  await ctx.addCookies([{ name: 'freya_s', value: await sign({ sub: 'owner', exp: Date.now() + 864e5 }), url: BASE }]);
  await ctx.addInitScript(() => {
    sessionStorage.setItem('fsplash', '1');
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.__streams = [];
    navigator.mediaDevices.getUserMedia = async c => { const st = await gum(c); window.__streams.push(st); return st; };
    const Real = window.WebSocket; window.__oa = { sent: [], protocols: null, url: null, sock: null };
    window.WebSocket = class {
      constructor(url, protocols) {
        if (!/api\.openai\.com/.test(url)) return new Real(url, protocols);
        Object.assign(window.__oa, { url, protocols, sock: this }); this.readyState = 0;
        setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); setTimeout(() => this.push({ type: 'session.created', session: {} }), 30); }, 30);
      }
      push(e) { this.onmessage && this.onmessage({ data: JSON.stringify(e) }); }
      send(d) { window.__oa.sent.push(JSON.parse(d)); }
      close() { this.readyState = 3; this.onclose && this.onclose({ code: 1000 }); }
    };
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  let tokenBody = null;
  await p.route('**/api/token**', async r => { tokenBody = r.request().postData(); await r.fulfill({ json: { provider: 'openai', token: 'ek_test_secret', model: 'gpt-realtime-test', voice: 'marin', mode: 'companion', brief: false, debrief: null, memory: true, last: null } }); });
  const mem = []; p.on('request', r => { if (r.url().includes('/api/memory') && r.method() === 'POST') { try { mem.push(JSON.parse(r.postData())); } catch (e) {} } });
  await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(2000);
  await p.evaluate(() => document.querySelector('#n-nav [data-page=chat]').click()); await p.waitForTimeout(800);
  await p.click('#orb'); await p.waitForFunction(() => window.__oa.sock && window.__oa.sock.readyState === 1, null, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(2500);
  const oa = await p.evaluate(() => ({ url: window.__oa.url, protocols: window.__oa.protocols }));
  ok(/model=gpt-realtime-test/.test(oa.url || ''), 'connects to Realtime with the model from /api/token', oa.url);
  ok(Array.isArray(oa.protocols) && oa.protocols.includes('realtime') && oa.protocols.some(x => x === 'openai-insecure-api-key.ek_test_secret'), 'authenticates with the ephemeral secret only');
  ok(!JSON.stringify(oa).includes('sk-'), 'no API key in the browser');
  const st1 = await p.$eval('#orb', e => e.dataset.state); ok(st1 === 'listening', 'orb listening once connected', st1);
  const appends = await p.evaluate(() => window.__oa.sent.filter(m => m.type === 'input_audio_buffer.append'));
  ok(appends.length > 3, 'mic audio streams to Realtime', appends.length);
  ok(appends.length && appends.every(a => typeof a.audio === 'string' && a.audio.length > 100), 'audio chunks are base64 PCM');
  ok(!(await p.evaluate(() => window.__oa.sent.some(m => m.setup))), 'Gemini setup frame not forwarded');
  // user stops speaking -> thinking
  await p.evaluate(() => window.__oa.sock.push({ type: 'input_audio_buffer.speech_stopped' }));
  ok(await p.evaluate(() => document.body.classList.contains('busy')), 'speech_stopped -> thinking (busy)');
  await p.evaluate(() => window.__oa.sock.push({ type: 'conversation.item.input_audio_transcription.completed', transcript: 'Remind me to call mum tomorrow at six' }));
  // her reply: 1.2 s of 24 kHz audio + transcript
  await p.evaluate(() => { const s = window.__oa.sock; s.push({ type: 'response.created' }); s.push({ type: 'response.output_item.added', item: { id: 'item_1', type: 'message' } });
    const n = 24000 * 0.2, a = new Int16Array(n); for (let i = 0; i < n; i++) a[i] = Math.sin(i / 8) * 8000; const u = new Uint8Array(a.buffer); let bin = ''; for (const x of u) bin += String.fromCharCode(x); const b64 = btoa(bin);
    for (let k = 0; k < 6; k++) s.push({ type: 'response.output_audio.delta', delta: b64 });
    s.push({ type: 'response.output_audio_transcript.delta', delta: 'Of course, I will track that.' }); });
  await p.waitForTimeout(300);
  const st2 = await p.$eval('#orb', e => e.dataset.state); ok(st2 === 'speaking', 'orb speaking while her audio plays', st2);
  // captions are paced to the audio clock: at 0.3 s of 1.2 s only the start is shown, never ahead of her voice
  let capEarly = ''; for (let i = 0; i < 8 && !capEarly; i++) { capEarly = await p.evaluate(() => (document.querySelector('#captions .her') || {}).textContent || ''); if (!capEarly) await p.waitForTimeout(60); }
  ok(capEarly.length > 0 && !/track that/.test(capEarly), 'her caption starts with the audio and does not run ahead', JSON.stringify(capEarly));
  // barge-in mid-reply
  await p.evaluate(() => window.__oa.sock.push({ type: 'input_audio_buffer.speech_started' }));
  await p.waitForTimeout(200);
  const tr = await p.evaluate(() => window.__oa.sent.find(m => m.type === 'conversation.item.truncate'));
  ok(tr && tr.item_id === 'item_1' && tr.audio_end_ms > 0 && tr.audio_end_ms < 1200, 'barge-in truncates her reply to what was heard', JSON.stringify(tr));
  const st3 = await p.$eval('#orb', e => e.dataset.state); ok(st3 !== 'speaking', 'playback stops on barge-in', st3);
  // tool call -> real track_commitment handler -> function_call_output + response.create
  const before = await p.evaluate(() => window.__oa.sent.length);
  const RUN = 'oa' + Date.now().toString(36);
  await p.evaluate(r => { const s = window.__oa.sock; s.push({ type: 'response.created' }); s.push({ type: 'response.function_call_arguments.done', call_id: 'call_1', name: 'list_commitments', arguments: '{}' }); s.push({ type: 'response.done', response: { status: 'completed' } }); }, RUN);
  await p.waitForFunction(n => window.__oa.sent.slice(n).some(m => m.type === 'conversation.item.create' && m.item && m.item.type === 'function_call_output'), before, { timeout: 15000 }).catch(() => {});
  const after = await p.evaluate(n => window.__oa.sent.slice(n), before);
  const out = after.find(m => m.item && m.item.type === 'function_call_output');
  ok(out && out.item.call_id === 'call_1' && typeof out.item.output === 'string' && out.item.output.length > 2, 'tool ran and its result went back as function_call_output', out && out.item.output.slice(0, 120));
  ok(after.some(m => m.type === 'response.create'), 'asks her to continue after the tool result');
  await p.evaluate(() => { const s = window.__oa.sock; s.push({ type: 'response.created' }); s.push({ type: 'response.output_item.added', item: { id: 'item_2', type: 'message' } }); s.push({ type: 'response.output_audio.delta', delta: btoa(String.fromCharCode(...new Uint8Array(9600))) }); });
  await p.waitForTimeout(300);
  // a complete reply: the whole caption is revealed by the time her audio has played
  await p.evaluate(() => { const s = window.__oa.sock; s.push({ type: 'response.created' }); s.push({ type: 'response.output_item.added', item: { id: 'item_3', type: 'message' } });
    const n = 24000 * 0.2, a = new Int16Array(n); const u = new Uint8Array(a.buffer); let bin = ''; for (const x of u) bin += String.fromCharCode(x); const b64 = btoa(bin);
    for (let k = 0; k < 4; k++) s.push({ type: 'response.output_audio.delta', delta: b64 });
    s.push({ type: 'response.output_audio_transcript.delta', delta: 'Of course, I will track that.' }); });
  let cap = ''; for (let i = 0; i < 20 && !/track that/.test(cap); i++) { await p.waitForTimeout(150); cap = await p.evaluate(() => (document.querySelector('#captions .her') || {}).textContent || ''); }
  ok(/track that\./.test(cap), 'her caption shows in full once the audio has played', cap);
  // latency telemetry: speech_stopped -> first audio delta was measured on the device
  const vs = await p.evaluate(() => window.freyaVoiceStats());
  ok(vs.some(x => x.kind === 'turn' && x.ms >= 0) && vs.some(x => x.kind === 'after_tool'), 'voice latency measured (turn + after tool)', JSON.stringify(vs));
  // MIC MUTE: tracks really stop, nothing is sent, the session stays, text still works, unmute resumes
  await p.evaluate(() => window.__oa.sock.push({ type: 'response.done', response: { status: 'completed' } }));
  const live0 = await p.evaluate(() => window.__streams.flatMap(s => s.getAudioTracks()).filter(t => t.readyState === 'live').length);
  ok(live0 >= 1, 'mic track live before mute', live0);
  await p.click('#nx-mic'); await p.waitForTimeout(300);
  const m1 = await p.evaluate(() => ({ live: window.__streams.flatMap(s => s.getAudioTracks()).filter(t => t.readyState === 'live').length, n: window.__oa.sent.filter(m => m.type === 'input_audio_buffer.append').length, open: window.__oa.sock.readyState, st: document.querySelector('#orb').dataset.state, pressed: document.querySelector('#nx-mic').getAttribute('aria-pressed'), label: (document.querySelector('#nx-vstate') || {}).textContent, clear: window.__oa.sent.some(m => m.type === 'input_audio_buffer.clear') }));
  ok(m1.live === 0, 'mute stops every microphone track (capture really off)', JSON.stringify(m1));
  ok(m1.clear, 'mute clears any half-heard audio on the server');
  await p.waitForTimeout(1200);
  const n2 = await p.evaluate(() => window.__oa.sent.filter(m => m.type === 'input_audio_buffer.append').length);
  ok(n2 === m1.n, 'no audio is transmitted while muted', m1.n + ' -> ' + n2);
  ok(m1.open === 1 && m1.st === 'muted' && m1.pressed === 'true' && /Muted/.test(m1.label || ''), 'session stays connected; orb + status say muted', JSON.stringify(m1));
  await p.evaluate(() => window.freyaSendText('Muted but typing')); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.__oa.sent.some(m => m.type === 'conversation.item.create' && m.item.role === 'user' && m.item.content[0].text === 'Muted but typing')), 'typing still reaches her while muted');
  await p.click('#nx-mic'); await p.waitForTimeout(1500);
  const m3 = await p.evaluate(() => ({ live: window.__streams.flatMap(s => s.getAudioTracks()).filter(t => t.readyState === 'live').length, n: window.__oa.sent.filter(m => m.type === 'input_audio_buffer.append').length, st: document.querySelector('#orb').dataset.state }));
  ok(m3.live === 1 && m3.n > n2 && m3.st !== 'muted', 'unmute re-opens the mic in the same session and audio flows again', JSON.stringify(m3));
  // typed text goes in as a user message + response
  await p.evaluate(() => window.freyaSendText('What is on today?')); await p.waitForTimeout(400);
  const txt = await p.evaluate(() => window.__oa.sent.filter(m => m.type === 'conversation.item.create' && m.item.role === 'user').map(m => m.item.content[0].text));
  ok(txt.some(t => t === 'What is on today?'), 'typed text reaches Realtime', JSON.stringify(txt.slice(-2)));
  await p.evaluate(() => window.__oa.sock.push({ type: 'response.done', response: { status: 'completed' } }));
  await p.waitForTimeout(2500);
  const turns = mem.filter(m => m.action === 'turns').flatMap(m => m.turns || []);
  ok(turns.some(t => t.role === 'user' && /call mum/.test(t.text)) && turns.some(t => t.role !== 'user' && /track that/.test(t.text)), 'both sides of the conversation saved to memory (continuity across providers)', JSON.stringify(turns.map(t => t.role + ':' + t.text.slice(0, 30))));
  ok(!errs.length, 'no page errors', errs.join(' | '));
  console.log(`${pass}/${pass + fail} passed`); await b.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
