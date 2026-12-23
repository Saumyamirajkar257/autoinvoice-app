const fs = require('fs')
const path = require('path')
const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'invoice-browser-'))
Object.assign(process.env, {
  DATA_DIR: dir,
  FIRESTORE_MIRROR: 'false',
  FIREBASE_SERVICE_ACCOUNT_PATH: 'disabled',
  EMAIL_MODE: 'mock',
  SESSION_SIGNING_KEY: require('crypto').randomBytes(48).toString('hex'),
})
const express = require('express')
const app = express()
const root = path.resolve(__dirname, '../frontend/dist')
const backend = require('./server')
app.use((req, res, next) => (req.path.startsWith('/api/') ? backend(req, res, next) : next()))
app.use(express.static(root))
app.get('*', (req, res) => res.sendFile(path.join(root, 'index.html')))
app.listen(5173, '127.0.0.1', () => console.log('Test edition on http://127.0.0.1:5173'))
