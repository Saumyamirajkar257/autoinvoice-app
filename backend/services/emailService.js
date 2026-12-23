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
function apiProvider() {
  const env = process.env
  if (
    env.EMAIL_MODE === 'api' &&
    ['brevo', 'resend'].includes(env.EMAIL_PROVIDER) &&
    valid(env.EMAIL_FROM) &&
    Boolean(env.EMAIL_API_KEY)
  )
    return env.EMAIL_PROVIDER
}
function mode() {
  const api = apiProvider()
  if (api) return api === 'brevo' ? 'Brevo API' : 'Resend API'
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
const buildHtml = (brand, color, subject, text, filename) =>
  '<div style="font:16px/1.6 Arial;color:#202824;max-width:600px;margin:auto;border-top:5px solid ' +
  color +
  '"><h2 style="font-family:Georgia">' +
  escape(brand) +
  '</h2><h3>' +
  escape(subject) +
  '</h3><p>' +
  escape(text).replaceAll('\n', '<br>') +
  '</p><hr><small>Attached PDF · ' +
  escape(filename) +
  '</small></div>'
async function httpJson(url, options) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = Error(data.message || 'Email provider rejected the request')
    err.code = 'HTTP_' + res.status
    err.httpStatus = res.status
    err.apiName = data.name
    if (res.status === 429 || res.status >= 500) err.responseCode = 451
    throw err
  }
  return data
}
async function verifyApi(provider) {
  const key = process.env.EMAIL_API_KEY
  if (provider === 'brevo') {
    await httpJson('https://api.brevo.com/v3/account', {
      headers: { 'api-key': key, accept: 'application/json' },
    })
    return true
  }
  try {
    await httpJson('https://api.resend.com/domains', {
      headers: { authorization: 'Bearer ' + key },
    })
  } catch (e) {
    // Restricted sending-only Resend keys are valid for POST /emails even if GET /domains returns 401.
    if (e.httpStatus === 401 && e.apiName === 'restricted_api_key') return true
    throw e
  }
  return true
}
async function dispatchApi(provider, job, business, prefs, text, attachment) {
  const from = process.env.EMAIL_FROM
  const key = process.env.EMAIL_API_KEY
  const brand = String(prefs.sender || business.businessName).replace(/[\r\n]+/g, ' ').trim()
  const color = /^#[0-9a-f]{6}$/i.test(business.color) ? business.color : '#153e35'
  const html = buildHtml(brand, color, job.subject, text, attachment.filename)
  const content = Buffer.from(attachment.content).toString('base64')
  if (provider === 'brevo') {
    const data = await httpJson('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': key,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: brand, email: from },
        to: [{ email: job.to }],
        ...(prefs.replyTo ? { replyTo: { email: prefs.replyTo } } : {}),
        subject: job.subject,
        textContent: text,
        htmlContent: html,
        attachment: [{ name: attachment.filename, content }],
      }),
    })
    return { status: 'Provider accepted', messageId: data.messageId }
  }
  const safeBrand = brand.replace(/["<>]/g, '')
  const data = await httpJson('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + key,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: safeBrand ? `${safeBrand} <${from}>` : from,
      to: [job.to],
      ...(prefs.replyTo ? { reply_to: prefs.replyTo } : {}),
      subject: job.subject,
      text,
      html,
      attachments: [{ filename: attachment.filename, content }],
    }),
  })
  return { status: 'Provider accepted', messageId: data.id }
}
async function dispatch(job, business, prefs, text, attachment) {
  const api = apiProvider()
  if (api) {
    check(valid(job.to), 'Missing recipient.')
    return dispatchApi(api, job, business, prefs, text, attachment)
  }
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
    html: buildHtml(brand, color, job.subject, text, attachment.filename),
    attachments: [attachment],
  })
  if (!result.accepted?.length) throw Error('Recipient rejected')
  return { status: capture ? 'Captured locally' : 'Provider accepted', messageId: result.messageId }
}
module.exports = {
  mode,
  dispatch,
  verify: () => {
    const api = apiProvider()
    return api ? verifyApi(api) : transport().verify()
  },
}
