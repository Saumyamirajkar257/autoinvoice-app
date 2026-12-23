const nodemailer = require('nodemailer')

/**
 * AutoInvoice Backend Email Service
 * Sends transactional emails through configurable SMTP/provider.
 *
 * Supports: Resend, SendGrid, Gmail SMTP, or any SMTP provider
 * via environment variables.
 */

// Create reusable transporter based on environment config
function createTransporter() {
  const provider = (process.env.EMAIL_PROVIDER || 'smtp').toLowerCase()

  if (provider === 'resend') {
    return nodemailer.createTransport({
      host: 'smtp.resend.com',
      port: 465,
      secure: true,
      auth: {
        user: 'resend',
        pass: process.env.EMAIL_API_KEY,
      },
    })
  }

  if (provider === 'sendgrid') {
    return nodemailer.createTransport({
      host: 'smtp.sendgrid.net',
      port: 587,
      secure: false,
      auth: {
        user: 'apikey',
        pass: process.env.EMAIL_API_KEY,
      },
    })
  }

  if (provider === 'gmail') {
    return nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.EMAIL_FROM,
        pass: process.env.EMAIL_APP_PASSWORD,
      },
    })
  }

  // Default: generic SMTP
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER || process.env.EMAIL_FROM,
      pass: process.env.SMTP_PASS || process.env.EMAIL_API_KEY,
    },
  })
}
async function dispatch(to, subject, text, attachment) {
  const transport =
    process.env.EMAIL_MODE !== 'smtp'
      ? nodemailer.createTransport({ jsonTransport: true })
      : createTransporter()
  await transport.sendMail({
    from: process.env.EMAIL_FROM || 'demo@example.invalid',
    to,
    subject,
    text,
    attachments: [attachment],
  })
  return process.env.EMAIL_MODE !== 'smtp' ? 'Mock sent' : 'Sent'
}
module.exports = { dispatch }
