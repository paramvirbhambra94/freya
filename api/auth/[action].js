// Passkey (WebAuthn) sign-in. The owner enrols first (unchanged); afterwards new owner passkeys need the recovery code.
// Testers join only through a one-time, expiring invite link the owner creates in Settings; each gets their own
// account (app_users) and their own passkey, and every data read/write is scoped to them (see _db.js).
const crypto = require('crypto');
const { db, configured, readBody, setSecret, current, OWNER_ID, clip, runAs, SCOPED, purgeUserStorage } = require('../_db');
const { RP_ID, ORIGINS, sign, unsign, cookies, setCookie, startSession, withUser, firstName, _userCache, idHash, deletedHashes, _tombReset } = require('../_auth');

const sha = s => crypto.createHash('sha256').update(String(s).replace(/[^A-Z0-9]/gi, '').toUpperCase()).digest('hex');
const tokHash = t => crypto.createHash('sha256').update('invite|' + String(t)).digest('hex');
const INVITE_DAYS = 7;
const BASE = 'https://' + RP_ID;
function newRecoveryCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.randomBytes(16);
  const s = [...b].map(x => A[x % A.length]).join('');
  return s.match(/.{4}/g).join('-');
}
async function checkRecovery(code) {
  if (!code) return false;
  const rows = await db('app_secrets?select=value&key=eq.recovery_hash');
  if (!rows.length) return false;
  const a = Buffer.from(rows[0].value), b = Buffer.from(sha(code));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const passkeyCount = async () => (await db('passkeys?select=id')).length;
const ownerPasskeys = () => db(`passkeys?select=id,transports&user_id=eq.${OWNER_ID}`);
const me = () => current() || {};
const authed = () => !!me().uid;
const isOwner = () => !!(me().uid === OWNER_ID && me().owner);
const uuidOk = s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(s || ''));


// ---------- permanent tester deletion (owner only, by account id) ----------
// Every personal table carries user_id (FK to app_users, ON DELETE CASCADE); invites/passkeys/auth_codes are global
// tables keyed by user_id. Order: lock (status=deleting + tombstone) -> delete rows table by table -> purge storage ->
// verify zero rows/objects -> remove the app_users row. Re-running on a half-finished deletion resumes it.
const GLOBAL_USER_TABLES = ['passkeys', 'auth_codes', 'invites'];
async function countLeft(id, strict = false) {
  const out = {};
  await runAs({ uid: id, owner: false }, async () => { for (const t of SCOPED) { const r = await db(`${t}?select=user_id&limit=1`).catch(e => { if (strict) throw new Error('Verification failed for ' + t + ': ' + e.message); return null; }); if (r && r.length) out[t] = 1; } });
  for (const t of GLOBAL_USER_TABLES) { const r = await db(`${t}?select=user_id&user_id=eq.${id}&limit=1`).catch(e => { if (strict) throw new Error('Verification failed for ' + t + ': ' + e.message); return null; }); if (r && r.length) out[t] = 1; }
  return out;
}
async function addTomb(id) {
  const h = idHash(id), cur = await deletedHashes(); if (cur.includes(h)) return;
  await setSecret('deleted_users', JSON.stringify(cur.concat(h))); _tombReset();
}
async function deleteTester(id) {
  const u = (await db(`app_users?select=id,role&id=eq.${id}`))[0];
  if (u && u.role === 'owner') throw Object.assign(new Error('owner_protected'), { status: 400 });
  const tomb = await deletedHashes();
  if (!u && !tomb.includes(idHash(id))) return { id, ok: false, error: 'No such account' };
  // 1. revoke access at once
  if (u) await db(`app_users?id=eq.${id}&role=neq.owner`, { method: 'PATCH', body: { status: 'revoked', revoked_at: new Date().toISOString() } });
  await addTomb(id); _userCache.delete(id);
  // 2. rows, children first (cascades cover the rest)
  await runAs({ uid: id, owner: false }, async () => {
    for (const t of ['convo_turns', 'habit_logs', 'section_insights', 'section_metrics', 'las_attempts', 'neuro_future_checkins'].concat([...SCOPED]))
      if (SCOPED.has(t)) await db(t, { method: 'DELETE' }).catch(() => {});
  });
  await db(`auth_codes?user_id=eq.${id}`, { method: 'DELETE' }).catch(() => {});
  await db(`passkeys?user_id=eq.${id}`, { method: 'DELETE' }).catch(() => {});
  await db(`invites?user_id=eq.${id}`, { method: 'DELETE' }).catch(() => {});
  // 3. files
  const st = await purgeUserStorage(id).catch(e => ({ removed: 0, left: -1, err: e.message }));
  // 4. verify
  const left = await countLeft(id, true), files = (await purgeUserStorage(id, { dry: true }).catch(() => ({ left: -1 }))).left;
  if (Object.keys(left).length || files !== 0) return { id, ok: false, error: 'Deletion incomplete. Run it again to resume.', remaining: left, files_left: files };
  // 5. the account row itself (cascade catches anything written in between)
  await db(`app_users?id=eq.${id}&role=neq.owner`, { method: 'DELETE' });
  const gone = !(await db(`app_users?select=id&id=eq.${id}`)).length;
  return { id, ok: gone, files_removed: st.removed, verified: gone ? 'no rows, files or account remain' : 'account row still present' };
}

// A valid invite (unused, unrevoked, unexpired) for this raw token, or null.
async function findInvite(t) {
  if (!/^[\w-]{20,80}$/.test(String(t || ''))) return null;
  const rows = await db(`invites?select=id,name,user_id,email,expires_at,used_at,revoked_at&token_hash=eq.${tokHash(t)}`);
  const i = rows[0];
  if (!i || i.used_at || i.revoked_at || new Date(i.expires_at) <= new Date()) return null;
  return i;
}

const HEALTH_AT = {};
const EA = require('../_emailauth');
const SELFTEST_PDF = 'JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCA2MTIgNzkyXSAvQ29udGVudHMgNCAwIFIgL1Jlc291cmNlcyA8PCAvRm9udCA8PCAvRjEgNSAwIFIgPj4gPj4gPj4KZW5kb2JqCjQgMCBvYmoKPDwgL0xlbmd0aCA4NiA+PgpzdHJlYW0KQlQgL0YxIDE4IFRmIDcyIDcyMCBUZCAoSW52b2ljZSBJTlYtMjA0OiB0b3RhbCBkdWUgR0JQIDQyLjUwIGJ5IDE1IEphbnVhcnkgMjAyNykgVGogRVQKZW5kc3RyZWFtCmVuZG9iago1IDAgb2JqCjw8IC9UeXBlIC9Gb250IC9TdWJ0eXBlIC9UeXBlMSAvQmFzZUZvbnQgL0hlbHZldGljYSA+PgplbmRvYmoKeHJlZgowIDYKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDA5IDAwMDAwIG4gCjAwMDAwMDAwNTggMDAwMDAgbiAKMDAwMDAwMDExNSAwMDAwMCBuIAowMDAwMDAwMjQxIDAwMDAwIG4gCjAwMDAwMDAzNzcgMDAwMDAgbiAKdHJhaWxlcgo8PCAvU2l6ZSA2IC9Sb290IDEgMCBSID4+CnN0YXJ0eHJlZgo0NDcKJSVFT0YK';
module.exports = withUser(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const action = req.query.action;
    // Public OpenAI self-test (booleans + model names only, no user data); once per 10 minutes, then cached answer only.
    if (action === 'ai-health-voice') { // real voice latency probe, own throttle bucket (one per 10 minutes)
      const D = require('../_db'); const key = 'ai_health_vx:' + Math.floor(Date.now() / 6e5);
      const got = !configured() ? (HEALTH_AT[key] ? [] : (HEALTH_AT[key] = 1, [1])) : await D.runAs(D.ownerCtx(), () => D.db('notifications_sent?on_conflict=key', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=representation', body: { key } })).catch(() => null);
      if (!got || !got.length) return res.status(429).json({ throttled: true });
      const r = await D.runAs(D.ownerCtx(), () => require('../_ai').voiceProbe());
      // Document reading self-test on a synthetic one-line PDF (no user data): proves the PDF path end to end.
      try { const t0 = Date.now(); const d = await D.runAs(D.ownerCtx(), () => require('../_seamless').docRead({ name: 'selftest.pdf', mime: 'application/pdf', data: SELFTEST_PDF })); r.doc = { ok: !!d.ok && /42\.50/.test(JSON.stringify(d)), ms: Date.now() - t0, error: d.error || null }; } catch (e) { r.doc = { ok: false, error: 'threw' }; }
      D.runAs(D.ownerCtx(), () => D.setProfile('voice_probe_last', JSON.stringify({ at: new Date().toISOString(), ...r }))).catch(() => {});
      return res.status(200).json(r);
    }
    if (action === 'ai-health-futures') { // same throttle pattern, its own bucket: one real Futures-engine probe per 10 minutes
      const D = require('../_db');
      const key = 'ai_health_fx:' + Math.floor(Date.now() / 6e5);
      const got = !configured() ? (HEALTH_AT[key] ? [] : (HEALTH_AT[key] = 1, [1])) : await D.runAs(D.ownerCtx(), () => D.db('notifications_sent?on_conflict=key', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=representation', body: { key } })).catch(() => null);
      if (!got || !got.length) return res.status(429).json({ throttled: true });
      return res.status(200).json(await D.runAs(D.ownerCtx(), () => require('../_futures').probe()));
    }
    if (action === 'ai-health') {
      const D = require('../_db'); const AI = require('../_ai');
      const key = 'ai_health:' + Math.floor(Date.now() / 6e5);
      const got = !configured() ? (HEALTH_AT[key] ? [] : (HEALTH_AT[key] = 1, [1])) : await D.runAs(D.ownerCtx(), () => D.db('notifications_sent?on_conflict=key', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=representation', body: { key } })).catch(() => null);
      if (!got || !got.length) return res.status(429).json({ provider: AI.provider(), throttled: true });
      return res.status(200).json(await AI.health());
    }
  if (!configured()) return res.status(503).json({ error: 'Memory not set up yet' });
  const W = await import('@simplewebauthn/server');
  try {
    if (action === 'status') {
      const u = me();
      let sec = {};
      if (u.uid) { const [r] = await db(`app_users?select=email,email_verified_at&id=eq.${u.uid}`).catch(() => []); const k = await db(`passkeys?select=id&user_id=eq.${u.uid}`).catch(() => []); sec = { email: r && r.email_verified_at ? EA.mask(r.email) : null, passkeys: k.length }; }
      return res.status(200).json({ enrolled: (await passkeyCount()) > 0, authed: authed(), email_ready: EA.ready(), user: u.uid ? { name: u.name, first: u.first || firstName(u.name), owner: isOwner(), role: u.role, ...sec } : null });
    }
    // Public: what an invite link is for (name + expiry only), so the landing screen can greet them.
    if (action === 'invite') {
      const i = await findInvite(req.query.t);
      return res.status(200).json(i ? { valid: true, name: i.name, first: firstName(i.name), expires_at: i.expires_at } : { valid: false });
    }

    // ---------- owner admin ----------
    if (action === 'users') {
      if (!isOwner()) return res.status(403).json({ error: 'Owner only' });
      const [users, invites, keys] = await Promise.all([
        db('app_users?select=id,name,role,status,voice_cap_min,created_at,revoked_at&order=created_at.asc'),
        db(`invites?select=id,name,user_id,created_at,expires_at,used_at,revoked_at&order=created_at.desc&limit=50`),
        db('passkeys?select=user_id,last_used_at,created_at')
      ]);
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
      const vu = await Promise.all(users.filter(u => u.role !== 'owner').map(async u => {
        // voice_usage is a per-user table: read it inside that user's own scope.
        const r = await runAs({ uid: u.id, owner: false }, () => db(`voice_usage?select=seconds,sessions&day=eq.${today}`)).catch(() => []);
        return [u.id, r[0] || { seconds: 0, sessions: 0 }];
      }));
      const vmap = Object.fromEntries(vu);
      const leftover = Object.fromEntries(await Promise.all(users.filter(u => u.role !== 'owner' && u.status !== 'active').map(async u => [u.id, Object.keys(await countLeft(u.id).catch(() => ({}))).length])));
      return res.status(200).json({ ok: true,
        users: users.map(u => { const k = keys.filter(x => x.user_id === u.id); const last = k.map(x => x.last_used_at || x.created_at).filter(Boolean).sort().pop() || null; return { leftover_tables: leftover[u.id] || 0, id: u.id, name: u.name, role: u.role, status: u.status, created_at: u.created_at, passkeys: k.length, last_sign_in: last, voice_cap_min: u.voice_cap_min, voice_today_min: vmap[u.id] ? Math.round(vmap[u.id].seconds / 60) : null }; }),
        invites: invites.filter(i => !i.used_at && !i.revoked_at && new Date(i.expires_at) > new Date()).map(i => ({ id: i.id, name: i.name, user_id: i.user_id, created_at: i.created_at, expires_at: i.expires_at }))
      });
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const b = await readBody(req);

    if (action === 'invite-create') {
      if (!isOwner()) return res.status(403).json({ error: 'Owner only' });
      const name = clip(b.name, 60).replace(/[<>]/g, '').trim();
      let forUser = null;
      if (b.user_id) {
        if (!uuidOk(b.user_id) || b.user_id === OWNER_ID) return res.status(400).json({ error: 'Bad user' });
        forUser = (await db(`app_users?select=id,name,status&id=eq.${b.user_id}`))[0];
        if (!forUser) return res.status(404).json({ error: 'No such user' });
      } else if (!name) return res.status(400).json({ error: 'Name needed' });
      const t = crypto.randomBytes(24).toString('base64url');
      const days = Math.max(1, Math.min(14, +b.days || INVITE_DAYS));
      const row = (await db('invites', { method: 'POST', prefer: 'return=representation', body: { token_hash: tokHash(t), name: forUser ? forUser.name : name, user_id: forUser ? forUser.id : null, expires_at: new Date(Date.now() + days * 864e5).toISOString() } }))[0];
      return res.status(200).json({ ok: true, id: row.id, name: row.name, link: `${BASE}/?invite=${t}`, expires_at: row.expires_at });
    }
    if (action === 'invite-revoke') {
      if (!isOwner()) return res.status(403).json({ error: 'Owner only' });
      if (!uuidOk(b.id)) return res.status(400).json({ error: 'Bad id' });
      await db(`invites?id=eq.${b.id}&used_at=is.null`, { method: 'PATCH', body: { revoked_at: new Date().toISOString() } });
      return res.status(200).json({ ok: true });
    }
    if (action === 'user-delete') {
      if (!isOwner()) return res.status(403).json({ error: 'Owner only' });
      const ids = [...new Set([].concat(b.ids || []))];
      if (!ids.length || ids.length > 25 || ids.some(x => !uuidOk(x) || x === OWNER_ID)) return res.status(400).json({ error: 'Bad account ids' });
      if (b.confirm !== 'DELETE') return res.status(400).json({ error: 'Type DELETE to confirm' });
      const results = []; for (const id of ids) results.push(await deleteTester(id).catch(e => { console.error('Tester deletion failed:', e.message); return { id, ok: false, error: e.message }; }));
      return res.status(200).json({ ok: results.every(r => r.ok), results });
    }
    if (action === 'user-revoke' || action === 'user-restore') {
      if (!isOwner()) return res.status(403).json({ error: 'Owner only' });
      if (!uuidOk(b.id) || b.id === OWNER_ID) return res.status(400).json({ error: 'Bad user' });
      const revoke = action === 'user-revoke';
      const r = await db(`app_users?id=eq.${b.id}&role=neq.owner`, { method: 'PATCH', prefer: 'return=representation', body: revoke ? { status: 'revoked', revoked_at: new Date().toISOString() } : { status: 'active', revoked_at: null } });
      if (!r.length) return res.status(404).json({ error: 'No such user' });
      if (revoke) await db(`invites?user_id=eq.${b.id}&used_at=is.null`, { method: 'PATCH', body: { revoked_at: new Date().toISOString() } });
      _userCache.delete(b.id);
      return res.status(200).json({ ok: true, status: r[0].status });
    }

    // ---------- invite redemption: create their own passkey (and account) ----------
    if (action === 'invite-options') {
      const i = await findInvite(b.t);
      if (!i) return res.status(410).json({ error: 'This invite link has expired or was already used. Ask for a new one.' });
      const uid = i.user_id || crypto.randomUUID();
      const existing = i.user_id ? await db(`passkeys?select=id,transports&user_id=eq.${uid}`) : [];
      const opts = await W.generateRegistrationOptions({
        rpName: 'Neuro', rpID: RP_ID, userName: i.name, userDisplayName: i.name,
        userID: new TextEncoder().encode('neuro-' + uid), attestationType: 'none',
        excludeCredentials: existing.map(e => ({ id: e.id, transports: e.transports || undefined })),
        authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, preferredAuthenticatorType: 'localDevice' /* this phone's own passkey: platform + hints ['client-device'], never the cross-device QR */
      });
      setCookie(res, 'freya_c', await sign({ ch: opts.challenge, kind: 'inv', inv: i.id, uid, exp: Date.now() + 5 * 60e3 }), 300);
      return res.status(200).json(opts);
    }
    if (action === 'invite-verify') {
      const c = await unsign(cookies(req).freya_c);
      if (!c || c.kind !== 'inv' || !uuidOk(c.uid)) return res.status(400).json({ error: 'Setup timed out. Try again.' });
      const i = await findInvite(b.t);
      if (!i || i.id !== c.inv) return res.status(410).json({ error: 'This invite link has expired or was already used. Ask for a new one.' });
      const v = await W.verifyRegistrationResponse({ response: b.response, expectedChallenge: c.ch, expectedOrigin: ORIGINS, expectedRPID: RP_ID, requireUserVerification: true });
      if (!v.verified) return res.status(400).json({ error: 'Passkey could not be verified.' });
      // Single use: claim the invite atomically before anything is created.
      const claimed = await db(`invites?id=eq.${i.id}&used_at=is.null&revoked_at=is.null`, { method: 'PATCH', prefer: 'return=representation', body: { used_at: new Date().toISOString() } });
      if (!claimed.length) return res.status(410).json({ error: 'This invite link was already used.' });
      if (!i.user_id) { await db('app_users', { method: 'POST', body: { id: c.uid, name: i.name, role: 'tester', status: 'active' } }); await db(`invites?id=eq.${i.id}`, { method: 'PATCH', body: { user_id: c.uid } }); }
      else { const u = (await db(`app_users?select=status,role&id=eq.${c.uid}`))[0]; if (!u || u.role === 'owner') return res.status(403).json({ error: 'Not allowed' }); if (u.status !== 'active') return res.status(403).json({ error: 'This account has been switched off.' }); }
      const cred = v.registrationInfo.credential;
      await db('passkeys', { method: 'POST', body: { id: cred.id, public_key: Buffer.from(cred.publicKey).toString('base64url'), counter: cred.counter, transports: cred.transports || null, user_id: c.uid } });
      _userCache.delete(c.uid);
      setCookie(res, 'freya_c', '', 0);
      await startSession(res, c.uid);
      return res.status(200).json({ ok: true, name: i.name, first: firstName(i.name) });
    }

    // ---------- owner enrolment (unchanged), and a signed-in user adding another passkey to their own account ----------
    if (action === 'register-options') {
      const count = await passkeyCount();
      const viaRecovery = count > 0 && !authed();
      if (viaRecovery && !(await checkRecovery(b.recovery))) return res.status(403).json({ error: count ? 'That recovery code is not right.' : 'Not allowed' });
      const owner = viaRecovery || count === 0 || isOwner();
      const u = me();
      const existing = owner ? await ownerPasskeys() : await db(`passkeys?select=id,transports&user_id=eq.${u.uid}`);
      const opts = await W.generateRegistrationOptions(owner ? {
        rpName: 'F.R.E.Y.A.', rpID: RP_ID, userName: 'Eesah', userDisplayName: 'Eesah',
        userID: new TextEncoder().encode('freya-owner'), attestationType: 'none',
        excludeCredentials: existing.map(e => ({ id: e.id, transports: e.transports || undefined })),
        authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, preferredAuthenticatorType: 'localDevice' /* this phone's own passkey: platform + hints ['client-device'], never the cross-device QR */
      } : {
        rpName: 'Neuro', rpID: RP_ID, userName: u.name, userDisplayName: u.name,
        userID: new TextEncoder().encode('neuro-' + u.uid), attestationType: 'none',
        excludeCredentials: existing.map(e => ({ id: e.id, transports: e.transports || undefined })),
        authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' } /* added later from Settings: any provider (iCloud Keychain, Google, 1Password...) */
      });
      setCookie(res, 'freya_c', await sign({ ch: opts.challenge, kind: 'reg', rec: viaRecovery, uid: owner ? OWNER_ID : u.uid, exp: Date.now() + 5 * 60e3 }), 300);
      return res.status(200).json(opts);
    }

    if (action === 'register-verify') {
      const c = await unsign(cookies(req).freya_c);
      if (!c || c.kind !== 'reg') return res.status(400).json({ error: 'Setup timed out. Try again.' });
      const count = await passkeyCount();
      const target = c.uid || OWNER_ID;
      if (count > 0 && !c.rec && !(authed() && me().uid === target)) return res.status(403).json({ error: 'Enrolment is closed.' });
      const v = await W.verifyRegistrationResponse({ response: b.response, expectedChallenge: c.ch, expectedOrigin: ORIGINS, expectedRPID: RP_ID, requireUserVerification: true });
      if (!v.verified) return res.status(400).json({ error: 'Passkey could not be verified.' });
      const cred = v.registrationInfo.credential;
      await db('passkeys', { method: 'POST', body: { id: cred.id, public_key: Buffer.from(cred.publicKey).toString('base64url'), counter: cred.counter, transports: cred.transports || null, user_id: target } });
      // Fresh owner recovery code on first enrolment and whenever the old one is used. Shown once.
      let recovery = null;
      if (target === OWNER_ID && (count === 0 || c.rec)) { recovery = newRecoveryCode(); await setSecret('recovery_hash', sha(recovery)); }
      setCookie(res, 'freya_c', '', 0);
      await startSession(res, target);
      return res.status(200).json({ ok: true, recovery });
    }

    if (action === 'login-options') {
      if (!(await passkeyCount())) return res.status(400).json({ error: 'No passkey set up yet.' });
      // Discoverable sign-in: never list every account's credentials (privacy, and their 'hybrid' transport made iPhones
      // offer the cross-device QR). If this device remembers its own passkey, ask for just that one, on this device.
      const hint = typeof b.cred === 'string' && /^[A-Za-z0-9_-]{16,1400}$/.test(b.cred) ? b.cred : null;
      const mine = hint ? await db(`passkeys?select=id&id=eq.${encodeURIComponent(hint)}`) : [];
      const opts = await W.generateAuthenticationOptions({ rpID: RP_ID, userVerification: 'required', allowCredentials: mine.map(k => ({ id: k.id, transports: ['internal'] })) });
      opts.hints = ['client-device'];
      setCookie(res, 'freya_c', await sign({ ch: opts.challenge, kind: 'auth', exp: Date.now() + 5 * 60e3 }), 300);
      return res.status(200).json(opts);
    }

    if (action === 'login-verify') {
      const c = await unsign(cookies(req).freya_c);
      if (!c || c.kind !== 'auth') return res.status(400).json({ error: 'Sign-in timed out. Try again.' });
      const id = b.response && b.response.id;
      const rows = id ? await db(`passkeys?select=id,public_key,counter,transports,user_id&id=eq.${encodeURIComponent(id)}`) : [];
      if (!rows.length) return res.status(403).json({ error: 'This passkey is not recognised.' });
      const k = rows[0];
      const v = await W.verifyAuthenticationResponse({
        response: b.response, expectedChallenge: c.ch, expectedOrigin: ORIGINS, expectedRPID: RP_ID, requireUserVerification: true,
        credential: { id: k.id, publicKey: new Uint8Array(Buffer.from(k.public_key, 'base64url')), counter: Number(k.counter), transports: k.transports || undefined }
      });
      if (!v.verified) return res.status(403).json({ error: 'Sign-in failed.' });
      const uid = k.user_id || OWNER_ID;
      if (uid !== OWNER_ID) {
        const u = (await db(`app_users?select=status,role&id=eq.${uid}`))[0];
        if (!u || u.status !== 'active' || u.role === 'owner') return res.status(403).json({ error: 'This account has been switched off. Ask Eesah for access.' });
      }
      await db(`passkeys?id=eq.${encodeURIComponent(k.id)}`, { method: 'PATCH', body: { counter: v.authenticationInfo.newCounter, last_used_at: new Date().toISOString() } });
      setCookie(res, 'freya_c', '', 0);
      await startSession(res, uid);
      return res.status(200).json({ ok: true });
    }

    // ---------- email one-time code: sign-up (with invite), sign-in / recovery, add email to a signed-in account ----------
    if (action === 'email-start') {
      try {
        const invite = b.purpose === 'signup' ? await findInvite(b.t) : null;
        const r = await EA.start({ email: b.email, purpose: b.purpose, invite, me: authed() ? me() : null, req });
        setCookie(res, 'freya_e', await sign({ bind: r.bind, kind: 'email', exp: Date.now() + 15 * 60e3 }), 900);
        return res.status(200).json({ ok: true, sent: true, purpose: r.purpose === 'signin' && b.purpose === 'signup' ? 'signin' : b.purpose });
      } catch (e) { if (e.public) return res.status(e.status).json({ error: e.message }); throw e; }
    }
    if (action === 'email-verify') {
      try {
        const c = await unsign(cookies(req).freya_e);
        if (!c || c.kind !== 'email') return res.status(400).json({ error: 'That code has expired. Ask for a new one.' });
        const r = await EA.verify({ email: b.email, code: b.code, bind: c.bind, me: authed() ? me() : null,
          inviteCheck: async id => { const rows = await db(`invites?select=id,name,user_id,email,expires_at,used_at,revoked_at&id=eq.${id}`); const i = rows[0]; return i && !i.used_at && !i.revoked_at && new Date(i.expires_at) > new Date() ? i : null; } });
        setCookie(res, 'freya_e', '', 0);
        if (r.session) { _userCache.delete(r.user_id); await startSession(res, r.user_id); }
        const u = (await db(`app_users?select=name&id=eq.${r.user_id}`))[0] || {};
        return res.status(200).json({ ok: true, purpose: r.purpose, created: !!r.created, name: u.name, first: firstName(u.name) });
      } catch (e) { if (e.public) return res.status(e.status).json({ error: e.message }); throw e; }
    }

    if (action === 'logout') { setCookie(res, 'freya_s', '', 0); return res.status(200).json({ ok: true }); }
    return res.status(404).json({ error: 'Unknown action' });
  } catch (e) {
    if (process.env.FREYA_DEBUG) console.error('[auth]', e);
    return res.status(400).json({ error: 'Sign-in error. Try again.' });
  }
});
module.exports._tokHash = tokHash;
