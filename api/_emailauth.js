// Email one-time-code sign-up / sign-in / recovery, beside passkeys (which stay the preferred, faster option).
// Security: 6-digit codes, HMAC-hashed at rest, 10-minute expiry, single use (atomic), 5 attempts per code,
// per-email and per-IP send limits, failed-attempt lockout, codes bound to the browser that asked (signed cookie),
// no account enumeration (sign-in answers the same whether or not the email has an account), invites bound to
// the email that verified them, one account per email, and adding an email to an existing account only while
// signed in to that account. The owner account stays passkey + recovery code unless OWNER_EMAIL_SIGNIN=on.
const crypto = require('crypto');
const { db, getSecret, OWNER_ID } = require('./_db');
const MAIL = require('./_mail');
const CODE_MIN = 10, MAX_ATTEMPTS = 5;
const normEmail = e => String(e || '').trim().toLowerCase();
const validEmail = e => e.length <= 254 && /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i.test(e);
const pepper = () => getSecret('otp_pepper', () => crypto.randomBytes(32).toString('hex'));
const hmac = async s => crypto.createHmac('sha256', await pepper()).update(String(s)).digest('hex');
const ipOf = req => String((req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket && req.socket.remoteAddress || '').trim();
const since = ms => new Date(Date.now() - ms).toISOString();
const err = (status, error, extra) => Object.assign(new Error(error), { status, public: true, ...extra });
const mask = e => { const [u, d] = String(e || '').split('@'); return u && d ? u[0] + '•••' + (u.length > 2 ? u[u.length - 1] : '') + '@' + d : null; };
const ownerAllowed = () => process.env.OWNER_EMAIL_SIGNIN === 'on';
const userByEmail = async e => (await db(`app_users?select=id,name,role,status,email&email=eq.${encodeURIComponent(e)}`))[0] || null; // stored lower-cased

async function limits(email, ipH) {
  const [e15, e24, ip1] = await Promise.all([
    db(`auth_codes?select=id&email=eq.${encodeURIComponent(email)}&created_at=gte.${since(15 * 60e3)}`),
    db(`auth_codes?select=id&email=eq.${encodeURIComponent(email)}&created_at=gte.${since(864e5)}`),
    db(`auth_codes?select=id&ip_hash=eq.${ipH}&created_at=gte.${since(36e5)}`)]);
  if (e15.length >= 5 || e24.length >= 10 || ip1.length >= 20) throw err(429, 'Too many codes requested. Wait a few minutes and try again.');
  const failed = await db(`auth_codes?select=attempts&email=eq.${encodeURIComponent(email)}&created_at=gte.${since(36e5)}&attempts=gt.0`);
  if (failed.reduce((n, r) => n + r.attempts, 0) >= 10) throw err(429, 'Too many wrong codes. Try again in an hour.');
}

// purpose: signin | signup (needs invite) | add_email (needs a signed-in account). Returns { bind } for the cookie.
async function start({ email, purpose, invite, me, req }) {
  email = normEmail(email);
  if (!validEmail(email)) throw err(400, 'That email address doesn\'t look right.');
  if (!['signin', 'signup', 'add_email'].includes(purpose)) throw err(400, 'Bad request');
  if (!MAIL.ready()) throw err(503, 'email_unavailable');
  const ipH = (await hmac('ip|' + ipOf(req))).slice(0, 32);
  await limits(email, ipH);
  let user = await userByEmail(email), userId = null, inviteId = null, send = true, realPurpose = purpose;
  if (purpose === 'add_email') {
    if (!me || !me.uid) throw err(401, 'Sign in first.');
    if (me.uid === OWNER_ID && !ownerAllowed()) throw err(403, 'Your owner account is protected by your passkey and recovery code.');
    if (user && user.id !== me.uid) throw err(409, 'That email is already used by another Neuro account.');
    userId = me.uid;
  } else if (purpose === 'signup') {
    if (!invite) throw err(410, 'This invite link has expired or was already used. Ask for a new one.');
    if (invite.email && invite.email !== email) throw err(409, 'This invite is linked to a different email address.');
    if (user) { realPurpose = 'signin'; userId = user.id; if (user.status !== 'active' || (user.id === OWNER_ID && !ownerAllowed())) send = false; } // already has an account: a sign-in code, no second account
    else { inviteId = invite.id; if (invite.user_id) { const u = (await db(`app_users?select=id,email,status,role&id=eq.${invite.user_id}`))[0]; if (!u || u.status !== 'active' || u.role === 'owner') throw err(403, 'This account has been switched off.'); if (u.email && normEmail(u.email) !== email) throw err(409, 'This invite is linked to a different email address.'); userId = u.id; } }
  } else { // signin / recovery: same answer whether or not the account exists
    if (!user || user.status !== 'active' || (user.id === OWNER_ID && !ownerAllowed())) send = false; else userId = user.id;
  }
  const bind = crypto.randomBytes(24).toString('base64url');
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  // A new code replaces any earlier unused one for the same email + purpose.
  await db(`auth_codes?email=eq.${encodeURIComponent(email)}&purpose=eq.${realPurpose}&used_at=is.null`, { method: 'PATCH', body: { used_at: new Date().toISOString() } });
  await db('auth_codes', { method: 'POST', body: { email, purpose: realPurpose, code_hash: await hmac(email + '|' + code), bind_hash: await hmac('bind|' + bind), user_id: userId, invite_id: inviteId, ip_hash: ipH, expires_at: new Date(Date.now() + CODE_MIN * 60e3).toISOString(), ...(send ? {} : { used_at: new Date().toISOString() }) } });
  if (send) { const m = MAIL.codeEmail(code, realPurpose); await MAIL.send({ to: email, ...m }); }
  return { bind, purpose: realPurpose };
}

// Checks the code; on success returns { user_id, created, purpose }. The caller starts the session.
async function verify({ email, code, bind, purpose, me, inviteCheck }) {
  email = normEmail(email); code = String(code || '').replace(/\D/g, '');
  if (!validEmail(email) || code.length !== 6 || !bind) throw err(400, 'Enter the 6-digit code from the email.');
  const bh = await hmac('bind|' + bind);
  const rows = await db(`auth_codes?select=*&email=eq.${encodeURIComponent(email)}&bind_hash=eq.${bh}&used_at=is.null&order=created_at.desc&limit=1`);
  const c = rows[0];
  if (!c || new Date(c.expires_at) < new Date()) throw err(400, 'That code has expired. Ask for a new one.');
  if (c.attempts >= MAX_ATTEMPTS) throw err(429, 'Too many tries. Ask for a new code.');
  const want = Buffer.from(c.code_hash), got = Buffer.from(await hmac(email + '|' + code));
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) {
    await db(`auth_codes?id=eq.${c.id}`, { method: 'PATCH', body: { attempts: c.attempts + 1 } });
    throw err(400, c.attempts + 1 >= MAX_ATTEMPTS ? 'Too many tries. Ask for a new code.' : 'That code isn\'t right. Check the email and try again.');
  }
  const claimed = await db(`auth_codes?id=eq.${c.id}&used_at=is.null`, { method: 'PATCH', prefer: 'return=representation', body: { used_at: new Date().toISOString() } });
  if (!claimed.length) throw err(400, 'That code was already used. Ask for a new one.');
  const now = new Date().toISOString();
  if (c.purpose === 'add_email') {
    if (!me || me.uid !== c.user_id) throw err(403, 'Sign in to the same account to confirm this email.');
    const other = await userByEmail(email); if (other && other.id !== c.user_id) throw err(409, 'That email is already used by another Neuro account.');
    await db(`app_users?id=eq.${c.user_id}`, { method: 'PATCH', body: { email, email_verified_at: now } });
    return { user_id: c.user_id, purpose: 'add_email', session: false };
  }
  if (c.purpose === 'signin') {
    const u = c.user_id && (await db(`app_users?select=id,status,role&id=eq.${c.user_id}`))[0];
    if (!u || u.status !== 'active') throw err(403, 'This account has been switched off.');
    if (!(await db(`app_users?select=email_verified_at&id=eq.${u.id}`))[0].email_verified_at) await db(`app_users?id=eq.${u.id}`, { method: 'PATCH', body: { email_verified_at: now } });
    return { user_id: u.id, purpose: 'signin', session: true };
  }
  // signup: the invite must still be valid and the same one; claim it atomically, then create (or link) the account.
  const inv = await inviteCheck(c.invite_id);
  if (!inv) throw err(410, 'This invite link has expired or was already used. Ask for a new one.');
  if (await userByEmail(email)) throw err(409, 'That email already has a Neuro account. Sign in with it instead.');
  const got2 = await db(`invites?id=eq.${inv.id}&used_at=is.null&revoked_at=is.null`, { method: 'PATCH', prefer: 'return=representation', body: { used_at: now, email } });
  if (!got2.length) throw err(410, 'This invite link was already used.');
  let uid = inv.user_id;
  try {
    if (uid) await db(`app_users?id=eq.${uid}`, { method: 'PATCH', body: { email, email_verified_at: now } });
    else { uid = crypto.randomUUID(); await db('app_users', { method: 'POST', body: { id: uid, name: inv.name, role: 'tester', status: 'active', email, email_verified_at: now } }); await db(`invites?id=eq.${inv.id}`, { method: 'PATCH', body: { user_id: uid } }); }
  } catch (e) { await db(`invites?id=eq.${inv.id}`, { method: 'PATCH', body: { used_at: null } }).catch(() => {}); throw /23505|duplicate/.test(e.message) ? err(409, 'That email already has a Neuro account. Sign in with it instead.') : e; }
  return { user_id: uid, purpose: 'signup', session: true, created: !inv.user_id, name: inv.name };
}
module.exports = { start, verify, mask, normEmail, ready: MAIL.ready };
