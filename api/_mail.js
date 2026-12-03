// Transactional email for sign-in codes only (never used to message anyone on a user's behalf).
// Configure ONE of (Vercel env):
//   RESEND_API_KEY + EMAIL_FROM            (Resend HTTP API, free tier; EMAIL_FROM on a domain verified in Resend)
//   SMTP_HOST + SMTP_USER + SMTP_PASS + EMAIL_FROM [+ SMTP_PORT, default 465]  (any SMTP: Gmail app password, Brevo...)
// Local tests only: EMAIL_DEV_SINK=/path/file.jsonl (refused on Vercel production).
const fs = require('fs');
const prod = () => process.env.VERCEL_ENV === 'production';
function transport() {
  if (process.env.RESEND_API_KEY && process.env.EMAIL_FROM) return 'resend';
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.EMAIL_FROM) return 'smtp';
  if (process.env.EMAIL_DEV_SINK && !prod()) return 'sink';
  return null;
}
const ready = () => !!transport();
async function send({ to, subject, text, html }) {
  const t = transport();
  if (!t) throw Object.assign(new Error('email_not_configured'), { status: 503 });
  if (t === 'sink') { fs.appendFileSync(process.env.EMAIL_DEV_SINK, JSON.stringify({ to, subject, text, at: Date.now() }) + '\n'); return { ok: true }; }
  if (t === 'resend') {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text, html }), signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('email_send_failed_' + r.status);
    return { ok: true };
  }
  const nm = require('nodemailer'); const port = +process.env.SMTP_PORT || 465;
  const tx = nm.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000 });
  await tx.sendMail({ from: process.env.EMAIL_FROM, to, subject, text, html });
  return { ok: true };
}
function codeEmail(code, purpose) {
  const what = purpose === 'add_email' ? 'confirm this email for your Neuro account' : purpose === 'signup' ? 'finish creating your Neuro account' : 'sign in to Neuro';
  const text = `Your Neuro code is ${code}\n\nUse it to ${what}. It expires in 10 minutes and works once.\n\nIf you didn't ask for this, you can ignore this email. Nobody can get in without the code.`;
  const html = `<div style="background:#080D17;padding:32px 16px;font-family:-apple-system,Segoe UI,Roboto,sans-serif"><div style="max-width:420px;margin:0 auto;background:#0f1c31;border:1px solid #2a3d5c;border-radius:20px;padding:28px;color:#e9f4ff">
<p style="margin:0 0 4px;letter-spacing:.3em;font-size:12px;color:#37d6cf">NEURO</p><p style="margin:0 0 20px;color:#8fa3bf;font-size:14px">Use this code to ${what}.</p>
<p style="margin:0 0 20px;font-size:34px;letter-spacing:.35em;font-weight:600;color:#ffffff">${code}</p>
<p style="margin:0;color:#8fa3bf;font-size:13px;line-height:1.5">It expires in 10 minutes and works once. If you didn't ask for it, ignore this email. Nobody can get in without the code.</p></div></div>`;
  return { subject: `${code} is your Neuro code`, text, html };
}
module.exports = { ready, send, codeEmail, transport };
