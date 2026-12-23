const nodemailer = require('nodemailer')
const { z } = require('zod')
const { check } = require('../../frontend/src/finance.mjs')
const valid = (x) => z.email().safeParse(x).success
const capture = process.env.EMAIL_MODE === 'capture'
function settings() {
  const env = process.env
  if (capture && env.TEST_SMTP_PORT)
    return { host: '127.0.0.1', port: Number(env.TEST_SMTP_PORT), secure: false, ignoreTLS: true }
  if (env.EMAIL_MODE !== 'smtp' || !valid(env.EMAIL_FROM)) return
  const config = {
    gmail: ['smtp.gmail.com', 465, env.EMAIL_FROM, env.EMAIL_APP_PASSWORD],
    resend: ['smtp.resend.com', 465, 'resend', env.EMAIL_API_KEY],
    sendgrid: ['smtp.sendgrid.net', 587, 'apikey', env.EMAIL_API_KEY],
    smtp: [env.SMTP_HOST, Number(env.SMTP_PORT || 587), env.SMTP_USER, env.SMTP_PASS],
  }[env.EMAIL_PROVIDER || 'smtp']
  if (!Array.isArray(config) || config.some((x) => !x)) return
  const [host, port, user, pass] = config
  return {
    host,
    port,
    secure: port === 465 || env.SMTP_SECURE === 'true',
    requireTLS: true,
    auth: { user, pass },
  }
}
function mode() {
  return !settings() ? 'Disabled' : capture ? 'Local capture' : 'SMTP'
}
function transport() {
  const config = settings()
  check(config, 'Email is disabled. Configure the server first.')
  return nodemailer.createTransport({
    ...config,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
}
const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
async function dispatch(job, business, prefs, text, attachment) {
  const from = capture ? 'billing@example.invalid' : process.env.EMAIL_FROM
  check(valid(job.to), 'Missing recipient.')
  const brand = prefs.sender || business.businessName
  const color = /^#[0-9a-f]{6}$/i.test(business.color) ? business.color : '#153e35'
  const result = await transport().sendMail({
    from: { name: brand, address: from },
    to: job.to,
    replyTo: prefs.replyTo || undefined,
    messageId: '<' + job.id + '@' + from.split('@')[1] + '>',
    subject: job.subject,
    text,
    html:
      '<div style="font:16px/1.6 Arial;color:#202824;max-width:600px;margin:auto;border-top:5px solid ' +
      color +
      '"><h2 style="font-family:Georgia">' +
      escape(brand) +
      '</h2><h3>' +
      escape(job.subject) +
      '</h3><p>' +
      escape(text).replaceAll('\n', '<br>') +
      '</p><hr><small>Attached PDF · ' +
      escape(attachment.filename) +
      '</small></div>',
    attachments: [attachment],
  })
  if (!result.accepted?.length) throw Error('Recipient rejected')
  return { status: capture ? 'Captured locally' : 'Provider accepted', messageId: result.messageId }
}
module.exports = { mode, dispatch, verify: () => transport().verify() }
