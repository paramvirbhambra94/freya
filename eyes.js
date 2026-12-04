const EME = () => (window.freyaUser && window.freyaUser.first) || 'Eesah'; // whoever is signed in
// F.R.E.Y.A. eyes: show her something. Live camera streamed into the voice session (~1 fps, low-res, never stored),
// or a photo / short video shared into the conversation. Shares app.js globals.
(() => {
  const btn = $('eye'), wrap = $('eyes'), cam = $('cam'), vid = $('camv'), capEl = $('cam-cap'), ringEl = $('cam-ring');
  const FPS_MS = 1000, MAX_SIDE = 640, Q = 0.6;
  let stream = null, timer = null, paused = false, facing = 'environment', camSince = null, seenBuf = [], seenT = null, lastSeenSend = 0, lastMedia = null, opening = false;
  const canvas = document.createElement('canvas');
  const isOn = () => !!stream;

  // ---------- button visibility ----------
  function showBtn() { wrap.hidden = !(authed && onboardingState && onboardingState.status === 'complete' && !document.body.classList.contains('mini')); }
  addEventListener('freya:ready', showBtn); setTimeout(showBtn, 1500);

  // ---------- menu ----------
  const pick = (accept, capture) => new Promise(res => {
    pickingAt = Date.now(); const i = document.createElement('input'); i.type = 'file'; i.accept = accept; if (capture) i.setAttribute('capture', 'environment');
    i.onchange = () => { pickingAt = 0; res(i.files && i.files[0] || null); }; i.addEventListener('cancel', () => { pickingAt = 0; res(null); }); i.click();
  });
  // Attachment sheet: a calm bottom sheet (navy, teal, a touch of violet). What it says about privacy is what happens:
  // live camera frames are never stored; photos/videos/documents are read for this conversation and only kept if you
  // ask her to save them.
  const IC = {
    live: '<svg viewBox="0 0 24 24"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h8A2.5 2.5 0 0 1 16 8.5v7a2.5 2.5 0 0 1-2.5 2.5h-8A2.5 2.5 0 0 1 3 15.5z"/><path d="M16 10.5l5-3v9l-5-3"/><circle cx="7" cy="9.5" r=".6"/></svg>',
    photo: '<svg viewBox="0 0 24 24"><path d="M4 8.5h3l1.6-2.3h6.8L17 8.5h3v10H4z"/><circle cx="12" cy="13.2" r="3.4"/></svg>',
    video: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.2"/></svg>',
    gal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 16l5-5 4 4 2.5-2.5 5.5 5.5"/><circle cx="15.5" cy="9" r="1.4"/></svg>',
    doc: '<svg viewBox="0 0 24 24"><path d="M7 3.5h7l4.5 4.5v12.5H7z"/><path d="M14 3.5V8h4.5M9.5 12.5h6M9.5 15.5h6M9.5 18h3.5"/></svg>'
  };
  function closeSheet() { const s = $('att-sheet'); if (!s || s.classList.contains('closing')) return; s.classList.add('closing'); setTimeout(() => s.remove(), 220); document.removeEventListener('keydown', escKey); }
  const escKey = e => { if (e.key === 'Escape') closeSheet(); };
  function menu() {
    if ($('att-sheet')) return;
    const s = document.createElement('div'); s.id = 'att-sheet'; s.setAttribute('role', 'dialog'); s.setAttribute('aria-modal', 'true'); s.setAttribute('aria-label', 'Show Freya something');
    s.innerHTML = `<div class="att-scrim"></div><div class="att-panel"><i class="att-grab" aria-hidden="true"></i>
      <div class="att-head"><p>Show Freya</p><small>She looks with you and helps straight away.</small></div>
      <button class="att-live" data-a="live"><span class="att-ic">${IC.live}</span><span><b>Live camera</b><small>Point and talk. She watches with you · nothing is saved</small></span><em aria-hidden="true">›</em></button>
      <div class="att-grid">
        <button data-a="photo"><span class="att-ic">${IC.photo}</span><b>Take photo</b></button>
        <button data-a="video"><span class="att-ic">${IC.video}</span><b>Record video</b></button>
        <button data-a="gal"><span class="att-ic">${IC.gal}</span><b>Gallery</b></button>
        <button data-a="doc"><span class="att-ic">${IC.doc}</span><b>Documents</b></button>
      </div>
      <p class="att-note">Files aren't stored unless you ask her to save one. She keeps a short note of what you showed her, like the rest of the conversation.</p>
      <button class="att-x" data-a="x">Not now</button></div>`;
    document.body.appendChild(s); document.addEventListener('keydown', escKey);
    requestAnimationFrame(() => s.classList.add('open'));
    const panel = s.querySelector('.att-panel'); let y0 = null;
    panel.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
    panel.addEventListener('touchmove', e => { if (y0 != null) { const d = Math.max(0, e.touches[0].clientY - y0); panel.style.transform = `translateY(${d}px)`; } }, { passive: true });
    panel.addEventListener('touchend', e => { const d = y0 == null ? 0 : (e.changedTouches[0].clientY - y0); y0 = null; panel.style.transform = ''; if (d > 80) closeSheet(); });
    s.querySelector('.att-scrim').onclick = closeSheet;
    s.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
      const a = b.dataset.a; closeSheet();
      if (a === 'live') return openCam();
      if (a === 'photo') { const f = await pick('image/*', true); if (f) share(f); }
      if (a === 'video') { const f = await pick('video/*', true); if (f) share(f); }
      if (a === 'gal') { const f = await pick('image/*,video/*'); if (f) share(f); }
      if (a === 'doc') { const f = await pick('application/pdf,.pdf,text/plain,.txt,.md,text/markdown,.csv,text/csv'); if (f) shareDoc(f); }
    });
    setTimeout(() => { const f = s.querySelector('.att-live'); f && f.focus({ preventScroll: true }); }, 60);
  }
  // Documents: read server-side for this conversation (not stored), then Freya talks it through.
  async function shareDoc(file) {
    const okType = /pdf|^text\//.test(file.type || '') || /\.(pdf|txt|md|csv)$/i.test(file.name || '');
    if (!okType) return toast('PDF or text documents only for now');
    if (file.size > 3.0e6) return toast("That document is too big (max 3 MB).");
    toast('Reading your document…');
    const data = await blobB64(file);
    const sess = ensureSession();
    let r = null; try { r = await post('/api/state', { action: 'sx_doc_read', name: String(file.name || 'document').slice(0, 120), mime: file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : 'text/plain'), data }); } catch (e) { r = null; }
    if (!r || !r.ok) return toast(r && r.error === 'no_ai' ? 'Document reading is not available right now.' : 'Couldn’t read that document.');
    if (!(await sess)) return toast('Couldn’t reach her just now. Try again in a moment.');
    lastMedia = { file, at: Date.now(), kind: 'document' };
    pushTurn('user', `(shared a document: ${r.title || file.name})`);
    cue(`(Cue, not their words: ${EME()} just shared a document, "${String(r.title || file.name).replace(/"/g, "'")}". What it contains, read by the app just now: ${r.summary} Key points: ${(r.points || []).join(' | ')}. In one or two sentences say what it is and the single most useful thing you can do with it, then ask what they want. Quote figures only from these points; if something is unclear say so.)`);
  }
  btn.addEventListener('click', () => { if (!authed) return showLock(); menu(); });

  // ---------- helpers ----------
  const blobB64 = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(b); });
  const sendFrame = b64 => { if (ws && ws.readyState === 1 && b64) { ws.send(JSON.stringify({ realtimeInput: { video: { data: b64, mimeType: 'image/jpeg' } } })); return true; } return false; };
  const cue = t => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify({ realtimeInput: { text: t } })); setBusy(true); } };
  async function ensureSession() {
    if (active && ws && ws.readyState === 1) return true;
    if (!active) await start();
    for (let i = 0; i < 60 && (connecting || !ws || ws.readyState !== 1); i++) await new Promise(r => setTimeout(r, 250));
    return !!(active && ws && ws.readyState === 1);
  }
  function grab(max, q) {
    if (!vid.videoWidth) return null;
    const k = Math.min(1, max / Math.max(vid.videoWidth, vid.videoHeight));
    canvas.width = Math.round(vid.videoWidth * k); canvas.height = Math.round(vid.videoHeight * k);
    canvas.getContext('2d').drawImage(vid, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', q).split(',')[1];
  }
  // What she saw is described (never stored as an image) so the memory of it survives.
  function sendSeen(kind, frames, end) {
    if (!conv.sid || (!frames.length && !end)) return Promise.resolve({});
    return post('/api/memory', { action: 'seen', session: conv.sid, kind, frames, end: !!end, since: camSince, cid: 'seen-' + conv.sid + '-' + Date.now() }).catch(() => ({}));
  }

  // ---------- live camera ----------
  async function openCam(opts) {
    const wantSalah = !!(opts && opts.salah);
    if (stream) { if (wantSalah && !salah) startSalah(); return; }
    if (opening) return; opening = true;
    if (wantSalah) { facing = 'user'; vid.classList.add('selfie'); }
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nocam');
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
      catch (e) { stream = null; toast(e && e.name === 'NotAllowedError' ? 'Camera is blocked. Allow it for FREYA in your phone settings.' : 'Couldn’t open the camera.'); return; }
      vid.srcObject = stream; await vid.play().catch(() => {});
      cam.hidden = false; document.body.classList.add('cam-on'); paused = false; setPaused(false); capEl.textContent = ''; camSince = new Date().toISOString(); seenBuf = []; lastSeenSend = Date.now();
      if (wantSalah) startSalah(); // silent from the very first moment, even while she connects
      const ok = await ensureSession();
      if (!stream) return;
      if (!ok) { closeCam('failed'); toast('Couldn’t reach her just now. Try again in a moment.'); return; }
      // Android can move or stall audio output when the camera starts: re-bind her voice to the current route now, while she's quiet.
      if (window.freyaAudio) { freyaAudio.kick(); freyaAudio.rebind(); }
      let first = true;
      clearInterval(timer);
      timer = setInterval(() => {
        if (!stream || paused || !ws || ws.readyState !== 1) return;
        const f = grab(MAX_SIDE, Q); if (!f) return;
        sendFrame(f);
        if (first) { first = false; if (salah) salahCue(true); else cue('(Cue, not his words: ' + EME() + ' just opened live camera. You can now see what his phone camera sees, about one frame a second. Keep talking out loud with your normal voice the whole time the camera is on. Say one short line that you are looking, then wait for him.)'); }
        const now = Date.now();
        if (salah) return; // while he prays nothing about the frames is described or remembered
        if (!seenBuf.length || now - seenBuf[seenBuf.length - 1].t > 20000) { const s = grab(320, 0.5); if (s) { seenBuf.push({ t: now, f: s }); if (seenBuf.length > 3) seenBuf.shift(); } }
        if (now - lastSeenSend > 90000 && seenBuf.length) { lastSeenSend = now; sendSeen('camera', seenBuf.map(x => x.f)); seenBuf = []; }
      }, FPS_MS);
    } finally { opening = false; }
  }
  function setPaused(p) {
    paused = p; cam.classList.toggle('paused', p);
    $('cam-pause').textContent = p ? 'Resume' : 'Pause'; $('cam-pause').setAttribute('aria-label', p ? 'Let her watch again' : 'Pause her watching');
  }
  async function closeCam(why) {
    if (salah && why !== 'salah') abortSalah(why);
    if (!stream) { cam.hidden = true; document.body.classList.remove('cam-on'); return; }
    clearInterval(timer); timer = null;
    const s = stream; stream = null; s.getTracks().forEach(t => t.stop()); vid.srcObject = null;
    cam.hidden = true; document.body.classList.remove('cam-on');
    const frames = seenBuf.map(x => x.f); seenBuf = [];
    if (window.freyaAudio) freyaAudio.kick();
    if (why !== 'background' && why !== 'session' && why !== 'salah' && ws && ws.readyState === 1) cue('(Cue, not his words: he closed the camera, so you can no longer see. Don\'t comment on it unless he speaks; carry on the conversation normally.)');
    setBusy(false);
    // Her key suggestions land in the chat history (and on screen) once she's finished.
    const r = await sendSeen('camera', frames, true);
    if (why !== 'salah' && r && r.notes && r.notes.length && !document.hidden) notesCard(r.notes);
  }
  function notesCard(points) {
    toast(`Camera notes saved to your conversation (${points.length}). Ask Freya about them any time.`);
  }
  $('cam-end').addEventListener('click', () => { if (salah) return complete('user-end'); closeCam('end'); });
  $('cam-fin').addEventListener('click', () => { if (salah) complete('user'); });
  $('cam-pray').addEventListener('click', () => { if (!salah) startSalah(); });
  $('cam-pause').addEventListener('click', () => setPaused(!paused));
  $('cam-flip').addEventListener('click', async () => {
    if (!stream) return; facing = facing === 'environment' ? 'user' : 'environment';
    try { const n = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); stream.getTracks().forEach(t => t.stop()); stream = n; vid.srcObject = n; vid.classList.toggle('selfie', facing === 'user'); await vid.play().catch(() => {}); }
    catch (e) { facing = facing === 'environment' ? 'user' : 'environment'; toast('Couldn’t switch camera'); }
  });
  // Her ring in the corner mirrors the orb (listening pulse, speaking glow); her words appear as captions.
  new MutationObserver(() => { ringEl.dataset.state = orb.dataset.state; }).observe(orb, { attributes: true, attributeFilter: ['data-state'] });
  new MutationObserver(() => { if (stream) { const t = herEl.textContent || ''; capEl.textContent = t.length > 160 ? '…' + t.slice(-160).replace(/^\S*\s/, '') : t; capEl.classList.toggle('on', herEl.classList.contains('on') && !!t); } }).observe(herEl, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });

  // ---------- salah mode: she watches him pray in total silence, then logs it herself (server-verified) ----------
  let salah = null;
  const sEl = $('cam-salah'), doneEl = $('cam-done');
  const setFlag = until => { try { caches.open('freya-flags').then(c => c.put('/__salah', new Response(String(until || 0)))); } catch (e) {} };
  function salahCue(first) {
    if (!(ws && ws.readyState === 1)) return;
    const due = life && life.due ? life.due.prayer : null;
    const txt = first
      ? `(Cue, not his words: SALAH MODE IS ON. ${EME()} is about to pray${due ? ' ' + due : ''} in front of the camera. From now until salah mode ends, be completely silent: do not speak, do not make any sound, do not reply to anything, produce no audio at all. Just watch the frames. When you have seen him complete the prayer, through the final sitting and the tasleem (turning his head right then left), call salah_complete once. Never call it before.)`
      : '(Salah check, silent, not his words: still salah mode. Produce no speech or audio. If you have now seen him finish the prayer with the tasleem, call salah_complete; otherwise do nothing and keep watching.)';
    ws.send(JSON.stringify({ realtimeInput: { text: txt } }));
  }
  function startSalah() {
    if (salah) return;
    salah = { since: Date.now(), frames: [], attempts: 0, checking: false };
    if (window.freyaAudio) freyaAudio.mute(true);
    document.body.classList.add('salah-on'); cam.classList.add('salah');
    sEl.hidden = false; doneEl.hidden = true; $('cam-fin').hidden = false; $('cam-pray').hidden = true; capEl.textContent = ''; clearCaptions();
    if (window.freyaReplies) freyaReplies.hide();
    hideCard && !$('card').hidden && hideCard();
    post('/api/state', { action: 'salah_mode', on: true, minutes: 35 }).catch(() => {});
    setFlag(Date.now() + 35 * 60e3);
    try { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })); } catch (e) {}
    if (ws && ws.readyState === 1 && !first0()) salahCue(true);
    // Proof: a small still every 3 seconds, kept only in memory and sent once to be checked (never stored).
    salah.grab = setInterval(() => {
      if (!stream || paused) return; const f = grab(384, 0.55); if (!f) return;
      salah.frames.push(f); if (salah.frames.length > 240) salah.frames = salah.frames.filter((_, i) => i % 2 === 0);
    }, 3000);
    salah.poll = setInterval(() => salahCue(false), 30000);
    salah.max = setTimeout(() => complete('timeout'), 30 * 60e3);
  }
  const first0 = () => !timer; // camera stream not yet sending: the first-frame cue will carry the salah instruction
  function pickFrames(fr, n) { if (fr.length <= n) return fr.slice(); const out = []; for (let i = 0; i < n; i++) out.push(fr[Math.round(i * (fr.length - 1) / (n - 1))]); return out; }
  async function complete(by, positions) {
    if (!salah) return 'Salah mode is not on.';
    if (salah.checking) return 'Already checking; stay silent.';
    if (by === 'freya' && salah.lastTry && Date.now() - salah.lastTry < 45000) return 'Checked moments ago and not verified yet. Stay completely silent and keep watching.';
    if (salah.frames.length < 6) {
      if (by === 'freya') return 'Too early to be sure. Stay completely silent and keep watching; call salah_complete only after the tasleem.';
      if (by === 'user-end') { abortSalah('cancel'); closeCam('salah'); return 'cancelled'; }
      showDone('Keep going. I need to see a bit more first.', 'wait'); setTimeout(() => { if (salah && !salah.checking) doneEl.hidden = true; }, 2500); return 'not enough';
    }
    salah.checking = true; showDone('Checking…', 'wait');
    const r = await post('/api/state', { action: 'prayer_log', kind: 'camera', images: pickFrames(salah.frames, 14) }).catch(() => ({}));
    if (!salah) return 'ended';
    if (r && r.ok) { endSalah(r, true); return 'Logged and verified. Salah mode is ending now; stay silent until you get the cue, then confirm it in one short warm line.'; }
    // Her own early/false call never ends salah mode: only a verified log, his Finished/✕ or the time limit does.
    if (by === 'freya' && !(r && r.already)) { salah.attempts++; salah.lastTry = Date.now(); salah.checking = false; doneEl.hidden = true; return 'Not verified yet (' + ((r && (r.reason || r.say)) || 'unclear') + '). Stay completely silent and keep watching; call salah_complete again only after you see the tasleem.'; }
    endSalah(r || {}, false); return 'Not logged. Salah mode is ending; when you get the cue, tell him why in a few words.';
  }
  function showDone(t, kind) { doneEl.textContent = t; doneEl.className = kind || ''; doneEl.hidden = false; }
  function clearSalah() {
    if (!salah) return; clearInterval(salah.grab); clearInterval(salah.poll); clearTimeout(salah.max);
    post('/api/state', { action: 'salah_mode', on: false }).catch(() => {}); setFlag(0);
  }
  function endSalah(r, ok) {
    const name = r.prayer ? r.prayer[0].toUpperCase() + r.prayer.slice(1) : 'Prayer';
    showDone(ok ? `✓ ${name} logged · verified on camera` : 'Not logged. ' + (r.say || 'I couldn’t verify it.'), ok ? 'ok' : 'no');
    clearSalah(); loadLife();
    setTimeout(() => {
      const say = r.say || (ok ? name + ' logged.' : 'Not verified.');
      salah.frames = []; salah = null;
      document.body.classList.remove('salah-on'); cam.classList.remove('salah'); sEl.hidden = true; $('cam-fin').hidden = true; $('cam-pray').hidden = false;
      if (window.freyaAudio) freyaAudio.mute(false);
      closeCam('salah');
      if (ws && ws.readyState === 1) cue(`(Cue, not his words: salah mode has ended and the camera is closed. Result: ${say} Speak normally again now, out loud: ${ok ? 'one short warm line confirming it is logged' : 'say in a few words why it could not be verified and that he can pray in front of you again or show a masjid photo'}, then wait.)`);
    }, 2400);
  }
  function abortSalah(why) {
    if (!salah) return; clearSalah(); salah.frames = []; salah = null;
    document.body.classList.remove('salah-on'); cam.classList.remove('salah'); sEl.hidden = true; doneEl.hidden = true; $('cam-fin').hidden = true; $('cam-pray').hidden = false;
    if (window.freyaAudio) freyaAudio.mute(false);
    if (why !== 'background' && why !== 'session' && ws && ws.readyState === 1) cue('(Cue, not his words: salah mode was cancelled before he finished; nothing was logged. You may speak normally again. Say nothing unless he speaks.)');
  }
  window.freyaSalah = { on: () => !!salah, complete, start: () => openCam({ salah: true }), _frames: n => { if (salah) for (let i = 0; i < n; i++) salah.frames.push(grab(384, 0.55) || ''); } };

  // ---------- masjid photo as proof (from the salah panel or a check-in notification) ----------
  async function masjidPhoto() {
    const f = await pick('image/*', true); if (!f) return;
    toast('Freya is checking your photo…');
    let b64; try { b64 = await blobB64(await freyaSections.toJpeg(f, 1024, 0.8)); } catch (e) { return toast('Couldn’t read that photo.'); }
    lastMedia = { file: f, at: Date.now(), kind: 'photo' };
    const r = await post('/api/state', { action: 'prayer_log', kind: 'masjid', images: [b64] }).catch(() => ({}));
    loadLife();
    if (active && ws && ws.readyState === 1) { sendFrame(b64); cue(`(Cue, not his words: he just showed you a photo from the masjid as proof for his salah; it is the image you just received. Result from the check: ${r.say || 'it could not be checked'}. Tell him the result in one short warm line.)`); }
    else toast(r.say || 'I couldn’t check that just now. Try again in a moment.');
  }
  async function recentPhoto() {
    if (!lastMedia || lastMedia.kind !== 'photo' || Date.now() - lastMedia.at > 60 * 60e3) return null;
    return blobB64(await freyaSections.toJpeg(lastMedia.file, 1024, 0.8));
  }

  // ---------- photo / video into the conversation ----------
  async function share(file) {
    const t = file.type || '';
    if (!/^image\/|^video\//.test(t)) return toast('Photos or videos only here');
    toast(/^video/.test(t) ? 'Pulling stills from your clip…' : 'Getting it ready for her…');
    let frame, small, kind = 'photo', secs = 0;
    try {
      if (/^image\//.test(t)) { const b = await freyaSections.toJpeg(file, 1024, 0.8); frame = await blobB64(b); small = await blobB64(await freyaSections.toJpeg(file, 512, 0.6)); }
      else { const kf = await freyaSections.keyframes(file); frame = await blobB64(kf.sheet); small = kf.thumb ? await blobB64(kf.thumb) : frame; kind = 'video'; secs = kf.secs; }
    } catch (e) { return toast(/too long/.test(e && e.message) ? 'That clip is too long (max 10 minutes).' : 'Couldn’t read that file.'); }
    lastMedia = { file, at: Date.now(), kind };
    const ok = await ensureSession();
    if (!ok) return toast('Couldn’t reach her just now. Try again in a moment.');
    sendFrame(frame);
    pushTurn('user', kind === 'video' ? `(shared a ${secs}s video)` : '(shared a photo)');
    setTimeout(() => cue(kind === 'video'
      ? `(Cue, not his words: ${EME()} just shared a ${secs}-second video with you; the frame you just received is 6 stills from it in order, left to right, top to bottom. Look closely. In one line say what you see, then give the most useful practical suggestions for what he most likely wants. Ask what he wants if it's unclear. If it fits one of his growth sections, offer once to save it there.)`
      : '(Cue, not his words: ' + EME() + ' just shared a photo with you; it is the image you just received. Look closely. In one line say what you see, then give the most useful practical suggestions for what he most likely wants. Ask what he wants if it\'s unclear. If it fits one of his growth sections, offer once to save it there. If it shows him at the masjid and he wants his salah counted, call log_prayer with evidence photo.)'), 250);
    sendSeen(kind, [small]);
  }

  // ---------- tool: save_to_section ----------
  async function saveToSection(section, note) {
    if (!window.freyaSections) return 'Sections are not available.';
    const st = freyaSections.status(section);
    if (st && st !== 'ready') return `His ${section} section isn't set up yet (${st}). Tell him to open its tile under the orb first.`;
    const recent = lastMedia && Date.now() - lastMedia.at < 30 * 60e3 ? lastMedia.file : null;
    const r = await freyaSections.saveFile(section, recent, note).catch(() => null);
    if (r && r.error === 'not_ready') return `His ${section} section isn't set up yet. Tell him to open its tile under the orb first.`;
    if (!r || r.ok === false) return 'Saving failed just now; tell him briefly and offer to try again.';
    toast('Saved to ' + section);
    return recent ? 'Saved to the section. The raw file is deleted within 24 hours; the insight stays.' : 'Saved a note to the section.';
  }

  // ---------- conversation history (panel + app + camera, one thread) ----------
  const hb = $('hist'), hv = $('histv');
  const showHist = () => { hb.hidden = !(authed && onboardingState && onboardingState.status === 'complete') || !$('textbar').hidden; };
  addEventListener('freya:ready', showHist); setTimeout(showHist, 1600);
  new MutationObserver(showHist).observe($('textbar'), { attributes: true, attributeFilter: ['hidden'] });
  const dayOf = t => new Date(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const hm = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  async function openHist() {
    hv.hidden = false; $('hbody').innerHTML = '<p class="hint">Loading…</p>';
    await flushTurns().catch(() => {});
    const r = await post('/api/memory', { action: 'history', limit: 120 }).catch(() => ({}));
    const pend = (readLS('freyaTurnQ', [])).map(t => ({ role: t.role, text: t.text, at: t.at, cid: t.cid }));
    const all = ((r && r.turns) || []).concat(pend.filter(p => !((r && r.turns) || []).some(x => x.text === p.text && Math.abs(Date.parse(x.at) - Date.parse(p.at)) < 5000)));
    if (!all.length) { $('hbody').innerHTML = '<p class="hint">Nothing yet. Everything you and Freya say will appear here.</p>'; return; }
    let last = '', html = '';
    for (const t of all) {
      const d = dayOf(t.at); if (d !== last) { html += `<p class="hday">${esc(d)}</p>`; last = d; }
      const who = t.role === 'user' ? 'You' : t.role === 'freya' ? 'Freya' : t.role === 'seen' ? 'Freya saw' : 'Notes';
      html += `<div class="ht ${t.role}"><small>${who} · ${hm(t.at)}</small>${esc(t.text.replace(/^\[(camera|photo|video)\]\s*/, ''))}</div>`;
    }
    $('hbody').innerHTML = html; hv.scrollTop = hv.scrollHeight;
  }
  hb.addEventListener('click', openHist); $('hclose').addEventListener('click', () => { hv.hidden = true; });

  // ---------- reply to anything she asked (spoken question left hanging, nudge, notification ?ask=) ----------
  let replyShown = false, askParam = new URLSearchParams(location.search).get('ask');
  // A compact, non-blocking prompt above the bottom nav (never a sheet over the screen): answer by typing, talk instead,
  // or dismiss. The question stays in the conversation history, so it can be revisited there.
  function replyCard(q, from) {
    if (!q || !q.text || active || document.body.classList.contains('mini')) return;
    replyShown = true;
    let el = $('fq'); if (!el) { el = document.createElement('aside'); el.id = 'fq'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
    el.hidden = false; el.classList.remove('open');
    el.innerHTML = `<p class="fq-q"><b>Freya asked</b>${esc(q.text)}</p><div class="fq-row"><button id="rq-open" class="fq-b">Reply</button><button id="rq-talk" class="fq-b ghost">Talk</button><button id="rq-skip" class="fq-x" aria-label="Dismiss">×</button></div>
      <div class="fq-in" hidden><textarea id="rq-a" rows="2" placeholder="Type or dictate your answer…" enterkeyhint="send"></textarea><button id="rq-send" class="fq-b">Send</button></div><p id="rq-out" class="fq-out" hidden></p>`;
    const done = () => { replyShown = false; try { localStorage.removeItem('freyaOpenQ'); } catch (x) {} };
    const close = () => { el.hidden = true; el.innerHTML = ''; };
    $('rq-skip').onclick = () => { done(); close(); };
    el.querySelector('.fq-q').onclick = () => el.classList.toggle('open');
    $('rq-talk').onclick = () => { done(); close(); start(); };
    $('rq-open').onclick = () => { el.classList.add('open'); el.querySelector('.fq-in').hidden = false; $('rq-open').hidden = true; $('rq-a').focus(); };
    $('rq-a').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('rq-send').click(); } };
    $('rq-send').onclick = async () => {
      const a = $('rq-a').value.trim(); if (!a) return $('rq-a').focus();
      $('rq-send').disabled = true; $('rq-send').textContent = '…';
      const r = await post('/api/memory', { action: 'answer', session: q.sid, question: q.text, answer: a, from }).catch(() => ({}));
      done(); el.querySelector('.fq-in').hidden = true; el.querySelector('.fq-row').hidden = true;
      const out = $('rq-out'); out.hidden = false; out.textContent = r.reply || "Saved. I'll pick it up from here.";
      setTimeout(close, 6000);
    };
  }
  function checkReplies() {
    if (!authed || active || replyShown || !(onboardingState && onboardingState.status === 'complete') || document.body.classList.contains('mini')) return;
    if (askParam) { const ask = askParam; askParam = null; if (/[?&]ask=/.test(location.search)) history.replaceState(null, '', '/'); return replyCard({ text: ask.slice(0, 400) }, 'notification'); }
    const q = readLS('freyaOpenQ', null);
    if (q && Date.now() - q.at < 12 * 36e5) replyCard(q, 'voice');
  }
  addEventListener('freya:ready', () => setTimeout(checkReplies, 600));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(checkReplies, 900); });
  window.freyaReplies = { check: checkReplies, hide: () => { if (replyShown) { replyShown = false; const f = $('fq'); if (f) { f.hidden = true; f.innerHTML = ''; } } } };
  // Stopping mid-conversation right after she asked something: offer the reply box straight away.
  new MutationObserver(() => { if (!active) setTimeout(checkReplies, 700); }).observe(orb, { attributes: true, attributeFilter: ['data-state'] });

  window.freyaEyes = { on: isOn, close: closeCam, open: openCam, share, saveToSection, masjidPhoto, recentPhoto };
})();
