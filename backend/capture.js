const { SMTPServer } = require('smtp-server')
// Test-only SMTP sink. Loopback binding and no relay, forwarding or external DNS.
async function startCapture(accept = (_, done) => done(null, 'Stored locally')) {
  const server = new SMTPServer({
    disabledCommands: ['AUTH', 'STARTTLS'],
    disableReverseLookup: true,
    authOptional: true,
    onData(stream, session, done) {
      let body = ''
      stream.setEncoding('utf8')
      stream.on('data', (part) => {
        body += part
      })
      stream.on('end', () => accept(body, done))
    },
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  process.env.EMAIL_MODE = 'capture'
  process.env.TEST_SMTP_PORT = String(server.server.address().port)
  return server
}
module.exports = { startCapture }
