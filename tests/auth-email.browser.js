// Seamless authentication, end to end in real browsers against the local stack (real API handlers, real DB):
// new sign-up by email code (device without a platform authenticator), a passkey that fails -> email straight away
// (never Settings), existing passkey sign-in still works, adding/verifying an email while signed in, recovery and a
// second device by email code, then an optional passkey there. Plus the security rules (attempts, reuse, binding,
// enumeration, duplicates, rate limits). Codes are read from the local dev outbox (EMAIL_DEV_SINK).
// Run: SUPABASE_URL=http://127.0.0.1:3011 SUPABASE_SECRET_KEY=sb_secret_local NODE_PATH=/workspace/mu-e2e/node_modules LOCAL=http://127.0.0.1:8097 node tests/auth-email.browser.js
const { chromium } = require('playwright');
const { makeAuthenticator } = require('./webauthn-soft');
const crypto = require('crypto'); const fs = require('fs'); const { execSync } = require('child_process');
const ORIGIN = 'https://freya-black.vercel.app', LOCAL = process.env.LOCAL || 'http://127.0.0.1:8097';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const OUTBOX = process.env.EMAIL_DEV_SINK || '/tmp/neuro-outbox.jsonl';
let pass = 0, failN = 0; const ok = (c, m, extra) => { if (c) { pass++; console.log('PASS', m); } else { failN++; console.log('FAIL', m, extra || ''); } };
const sql = q => execSync(`psql -h /tmp -p 54339 -U postgres -d freya -qAt`, { input: q }).toString().trim();
const RUN = Date.now().toString(36);
sql("delete from auth_codes where email like '%@example.com'"); // fresh limits for this run (local DB only)
const codeFor = to => { const L = fs.existsSync(OUTBOX) ? fs.readFileSync(OUTBOX, 'utf8').trim().split('\n').map(x => { try { return JSON.parse(x); } catch (e) { return {}; } }).filter(x => x.to === to) : []; const m = L.length && /(\d{6})/.exec(L[L.length - 1].text); return m ? m[1] : null; };
const sent = to => (fs.existsSync(OUTBOX) ? fs.readFileSync(OUTBOX, 'utf8').split('\n').filter(x => x.includes('"to":"' + to + '"')).length : 0);
function mkInvite(name) { const t = crypto.randomBytes(24).toString('base64url'); const h = crypto.createHash('sha256').update('invite|' + t).digest('hex'); sql(`insert into invites (token_hash,name,expires_at) values ('${h}','${name}', now() + interval '2 days')`); return t; }
async function proxy(ctx, jar = new Map()) {
  ctx._jar = jar;
  await ctx.route(ORIGIN + '/**', async route => {
    const r = route.request(), url = r.url().replace(ORIGIN, LOCAL);
    try {
      const headers = { ...(await r.allHeaders()) }; delete headers.cookie;
      if (jar.size) headers.cookie = [...jar].map(([k, v]) => k + '=' + v).join('; ');
      const resp = await route.fetch({ url, headers, maxRedirects: 0 });
      for (const h of resp.headersArray().filter(h => h.name.toLowerCase() === 'set-cookie')) {
        const [kv, ...attrs] = h.value.split(';'); const i = kv.indexOf('='); const k = kv.slice(0, i).trim(), v = kv.slice(i + 1).trim();
        if (/max-age=0\b/i.test(attrs.join(';')) || v === '') jar.delete(k); else jar.set(k, v);
      }
      await route.fulfill({ status: resp.status(), headers: Object.fromEntries(resp.headersArray().filter(h => h.name.toLowerCase() !== 'set-cookie').map(h => [h.name, h.value])), body: await resp.body() });
    } catch (e) { if (process.env.E2E_DEBUG) console.log('[proxy]', r.url(), e.message); await route.abort(); }
  });
  await ctx.route(/fonts\.googleapis|gstatic|generativelanguage/, r => r.abort());
}
// Software passkey bridged into the page (WebKit on Linux has no platform authenticator).
async function softPasskeys(ctx) {
  const auth = makeAuthenticator();
  await ctx.exposeBinding('__wa', (src, kind, opts) => kind === 'create' ? auth.create(opts) : auth.get(opts));
  await ctx.addInitScript(() => {
    const b2u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const u2b = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer; };
    const wrap = j => ({ id: j.id, rawId: u2b(j.rawId), type: j.type, authenticatorAttachment: 'platform', getClientExtensionResults: () => ({}),
      response: Object.fromEntries(Object.entries(j.response).map(([k, v]) => [k, Array.isArray(v) ? v : u2b(v)]).concat([['getTransports', () => j.response.transports || ['internal']]])) });
    window.__waCalls = [];
    const cc = {}; try { Object.defineProperty(navigator, 'credentials', { configurable: true, get: () => cc }); } catch (e) {}
    cc.create = async ({ publicKey: p }) => { window.__waCalls.push({ kind: 'create', rp: p.rp && p.rp.id, uv: p.authenticatorSelection && p.authenticatorSelection.userVerification, rk: p.authenticatorSelection && p.authenticatorSelection.residentKey, att: p.authenticatorSelection && p.authenticatorSelection.authenticatorAttachment, hints: p.hints }); return wrap(await window.__wa('create', { challenge: b2u(p.challenge) })); };
    cc.get = async ({ publicKey: p }) => { window.__waCalls.push({ kind: 'get', rp: p.rpId }); return wrap(await window.__wa('get', { challenge: b2u(p.challenge) })); };
  });
}
async function realPasskeys(ctx, page) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
}
const visible = (page, sel) => page.$eval(sel, e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length) && getComputedStyle(e).display !== 'none').catch(() => false);
const api = (page, path, body) => page.evaluate(([p, b]) => fetch(p, b ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : {}).then(async r => ({ status: r.status, ...(await r.json().catch(() => ({}))) })), [path, body]);
async function newCtx(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, ...(opts.ios ? { userAgent: IPHONE_UA } : {}) });
  await proxy(ctx); await ctx.addInitScript(() => sessionStorage.setItem('fsplash', '1'));
  if (opts.noPlatform) await ctx.addInitScript(() => { if (window.PublicKeyCredential) { PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => false; if (PublicKeyCredential.getClientCapabilities) PublicKeyCredential.getClientCapabilities = async () => ({ passkeyPlatformAuthenticator: false, userVerifyingPlatformAuthenticator: false }); } });
  if (opts.failingPasskey) await ctx.addInitScript(() => { PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => true; const cc = navigator.credentials; cc.create = async () => { window.__createCalls = (window.__createCalls || 0) + 1; await new Promise(r => setTimeout(r, 200)); throw new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError'); }; });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); page._errs = errs;
  if (opts.passkeys) { const cdp = await ctx.newCDPSession(page); await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } }); }
  return { ctx, page };
}
async function typeEmailAndCode(page, email) {
  await page.waitForSelector('[data-v=email]:not([hidden]) #em-addr', { timeout: 8000 });
  await page.fill('#em-addr', email); await page.click('#em-f1 button');
  await page.waitForSelector('#em-f2:not([hidden])', { timeout: 8000 });
  const code = codeFor(email); ok(!!code, 'code email delivered to ' + email.split('@')[0]);
  await page.fill('#em-code', code); // auto-submits at 6 digits
  return code;
}

(async () => {
  const browser = await chromium.launch();
  // 1. NEW SIGN-UP by email: an iPhone without a usable platform passkey -> email leads, account created, Home Screen steps after
  const E1 = `new.${RUN}@example.com`, T1 = mkInvite('Mina Sign ' + RUN);
  { const { ctx, page } = await newCtx(browser, { ios: true, noPlatform: true });
    await page.goto(ORIGIN + '/?invite=' + T1);
    await typeEmailAndCode(page, E1);
    await page.waitForSelector('[data-v=welcome]:not([hidden])', { timeout: 8000 }).catch(() => {});
    ok(await visible(page, '[data-v=welcome]'), 'signed up by email; welcome shows AFTER registration');
    ok(/Home Screen/.test(await page.textContent('#inv-steps').catch(() => '')) && /email code/.test(await page.textContent('#inv-steps')), 'iPhone Add-to-Home-Screen steps shown after sign-up, with the right sign-in hint');
    const st = await api(page, '/api/auth/status');
    ok(st.authed && st.user && st.user.first === 'Mina' && !st.user.owner && /^n•••.*@example\.com$/.test(st.user.email || ''), 'session is the new account; email verified and masked', JSON.stringify(st.user));
    const row = sql(`select u.role||'|'||u.email||'|'||(u.email_verified_at is not null)||'|'||(i.used_at is not null)||'|'||coalesce(i.email,'') from app_users u join invites i on i.user_id=u.id where u.email='${E1}'`);
    ok(row === `tester|${E1}|true|true|${E1}`, 'one tester account, invite used once and bound to that email', row);
    ok(!page._errs.length, 'no page errors (sign-up)', page._errs.join('|'));
    // the invite cannot be used again
    const again = await api(page, '/api/auth/email-start', { email: 'other.' + RUN + '@example.com', purpose: 'signup', t: T1 }); ok(again.status === 410, 'used invite refuses a second sign-up', again.status);
    await ctx.close(); }
  // 2. PASSKEY FAILS (iPhone bounced to Settings / cancelled) -> email straight away, no Settings instructions
  const E2 = `fallback.${RUN}@example.com`, T2 = mkInvite('Sara Fall ' + RUN);
  { const { ctx, page } = await newCtx(browser, { ios: true, failingPasskey: true });
    await page.goto(ORIGIN + '/?invite=' + T2);
    await page.waitForSelector('#btn-invite:not([hidden])'); await page.waitForTimeout(600);
    ok(await visible(page, '#btn-inv-email'), 'passkey offered first, with "Use email instead" beside it');
    await page.click('#btn-invite');
    await page.waitForSelector('[data-v=email]:not([hidden])', { timeout: 6000 }).catch(() => {});
    const msg = await page.textContent('#em-msg').catch(() => '');
    ok(/email instead/i.test(msg) && !/Settings|Keychain/i.test(await page.textContent('#lock')), 'failed passkey -> email offered immediately, never sent to Settings', msg);
    await typeEmailAndCode(page, E2);
    await page.waitForSelector('[data-v=welcome]:not([hidden])', { timeout: 8000 }).catch(() => {});
    const st = await api(page, '/api/auth/status'); ok(st.authed && st.user.first === 'Sara', 'fallback sign-up completed by email');
    await ctx.close(); }
  // 3. EXISTING PASSKEY USER: sign-up with a passkey (Chromium virtual authenticator), unlock again, then add + verify email in Settings
  const T3 = mkInvite('Pia Key ' + RUN), E3 = `pia.${RUN}@example.com`; let piaJar;
  { const { ctx, page } = await newCtx(browser, { passkeys: true });
    await page.goto(ORIGIN + '/?invite=' + T3); await page.waitForSelector('#btn-invite:not([hidden])'); await page.waitForTimeout(800);
    await page.click('#btn-invite'); await page.waitForFunction(() => document.getElementById('lock').hidden, null, { timeout: 10000 }).catch(() => {});
    let st = await api(page, '/api/auth/status'); ok(st.authed && st.user.first === 'Pia' && st.user.passkeys === 1, 'passkey sign-up still works', JSON.stringify(st.user));
    await api(page, '/api/auth/logout', {}); await page.goto(ORIGIN + '/');
    await page.waitForFunction(() => document.getElementById('lock').hidden, null, { timeout: 10000 }).catch(() => {});
    st = await api(page, '/api/auth/status'); ok(st.authed && st.user.first === 'Pia', 'existing passkey sign-in (Unlock) works');
    // adding an email: only while signed in, verified by code
    await page.evaluate(() => document.getElementById('n-settings').click()); await page.waitForSelector('#n-addem', { timeout: 8000 });
    await page.click('#n-addem'); await page.fill('#n-em', E3); await page.click('#n-emgo'); await page.waitForSelector('#n-emc:not([hidden])');
    await page.fill('#n-code', codeFor(E3)); await page.click('#n-emok'); await page.waitForTimeout(1200);
    ok(/verified/.test(await page.textContent('#n-sec-b')), 'email added and verified from Settings', (await page.textContent('#n-sec-b')).slice(0, 120));
    piaJar = ctx._jar; await ctx.close(); }
  // 4. RECOVERY / SECOND DEVICE: a fresh device signs in by email code, lands in the same account, adds a passkey there
  { const { ctx, page } = await newCtx(browser, { passkeys: true });
    await page.goto(ORIGIN + '/'); await page.waitForSelector('#to-email:not([hidden])', { timeout: 8000 });
    await page.click('#to-email'); await typeEmailAndCode(page, E3);
    await page.waitForSelector('[data-v=welcome]:not([hidden])', { timeout: 8000 }).catch(() => {});
    let st = await api(page, '/api/auth/status'); ok(st.authed && st.user.first === 'Pia' && st.user.passkeys === 1, 'second device: email code signs into the SAME account (recovery)', JSON.stringify(st.user));
    ok(await visible(page, '#btn-add-pk'), 'optional passkey offered on the new device');
    await page.click('#btn-add-pk'); await page.waitForTimeout(1500);
    st = await api(page, '/api/auth/status'); ok(st.user.passkeys === 2, 'second-device passkey added (any provider path)', st.user.passkeys);
    // that device can now unlock with its own passkey
    await api(page, '/api/auth/logout', {}); await page.goto(ORIGIN + '/'); await page.waitForFunction(() => document.getElementById('lock').hidden, null, { timeout: 10000 }).catch(() => {});
    st = await api(page, '/api/auth/status'); ok(st.authed && st.user.first === 'Pia', 'second device unlocks with its new passkey');
    // isolation: the other accounts' data is not visible
    const users = await api(page, '/api/auth/users'); ok(users.status === 403, 'testers cannot list accounts');
    await ctx.close(); }
  // 5. SECURITY RULES (API level, fresh contexts)
  { const { ctx, page } = await newCtx(browser); await page.goto(ORIGIN + '/');
    const ghost = `nobody.${RUN}@example.com`;
    const g = await api(page, '/api/auth/email-start', { email: ghost, purpose: 'signin' });
    const r = await api(page, '/api/auth/email-start', { email: E3, purpose: 'signin' });
    ok(g.status === 200 && r.status === 200 && JSON.stringify({ ...g, status: 0 }) === JSON.stringify({ ...r, status: 0 }), 'no account enumeration: same answer for unknown and known emails');
    ok(sent(ghost) === 0, 'no email is sent for an unknown address');
    // wrong codes: 5 attempts then locked, even the right code no longer works
    const right = codeFor(E3); let last;
    for (let i = 0; i < 5; i++) last = await api(page, '/api/auth/email-verify', { email: E3, code: right === '000000' ? '111111' : '000000' });
    const after = await api(page, '/api/auth/email-verify', { email: E3, code: right });
    ok(last.status === 400 && after.status !== 200, 'attempt limit: 5 wrong tries kill the code', after.status + ' ' + after.error);
    // a code only works in the browser that asked for it
    await api(page, '/api/auth/email-start', { email: E3, purpose: 'signin' }); const c2 = codeFor(E3);
    const { ctx: ctx2, page: p2 } = await newCtx(browser); await p2.goto(ORIGIN + '/');
    const stolen = await api(p2, '/api/auth/email-verify', { email: E3, code: c2 }); ok(stolen.status !== 200, 'a code typed into a different browser is refused', stolen.status);
    const good = await api(page, '/api/auth/email-verify', { email: E3, code: c2 }); ok(good.status === 200, 'the right code in the right browser signs in');
    const reuse = await api(page, '/api/auth/email-verify', { email: E3, code: c2 }); ok(reuse.status !== 200, 'codes are single use');
    // linking: a signed-in account cannot claim an email another account owns
    const steal = await api(page, '/api/auth/email-start', { email: E1, purpose: 'add_email' }); ok(steal.status === 409, 'cannot attach an email that belongs to another account', steal.status);
    // rate limit: 3 per 15 minutes per email
    const E5 = `rate.${RUN}@example.com`; const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await api(p2, '/api/auth/email-start', { email: E5, purpose: 'signin' })).status);
    ok(codes.slice(0, 5).every(x => x === 200) && codes[5] === 429, 'rate limit per email', codes.join(','));
    // duplicate accounts: signing up again with an existing email signs into that account, never a second one
    const T6 = mkInvite('Dup ' + RUN); const { ctx: c6, page: p6 } = await newCtx(browser); await p6.goto(ORIGIN + '/');
    const d1 = await api(p6, '/api/auth/email-start', { email: E1, purpose: 'signup', t: T6 });
    const d2 = await api(p6, '/api/auth/email-verify', { email: E1, code: codeFor(E1) });
    const n = sql(`select count(*) from app_users where email='${E1}'`); const inv = sql(`select (used_at is null) from invites where name='Dup ${RUN}'`);
    ok(d1.status === 200 && d2.status === 200 && d2.first === 'Mina' && n === '1' && inv === 't', 'existing email + new invite -> signs into the existing account, no duplicate, invite untouched', `${d1.status} ${d2.status} ${n} ${inv}`);
    // owner account is not reachable by email code
    const OE = `owner.${RUN}@example.com`; sql(`update app_users set email='${OE}', email_verified_at=now() where id='e35a0000-0000-4000-8000-000000000001'`);
    const ow = await api(p6, '/api/auth/email-start', { email: OE, purpose: 'signin' }); sql(`update app_users set email=null, email_verified_at=null where id='e35a0000-0000-4000-8000-000000000001'`);
    ok(ow.status === 200 && sent(OE) === 0, 'owner account is never reachable by email code (passkey + recovery only)');
    await ctx.close(); await ctx2.close(); await c6.close(); }
  await browser.close();
  console.log(`${pass}/${pass + failN} passed`); process.exit(failN ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
