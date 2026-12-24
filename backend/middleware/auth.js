const fs = require('fs')
const path = require('path')
const admin = require('firebase-admin/app')
const jwt = require('jsonwebtoken')

// Secret for local JWT tokens
if (process.env.HOST && !process.env.SESSION_SIGNING_KEY)
  throw Error('Set SESSION_SIGNING_KEY for hosted mode')
const JWT_SECRET =
  process.env.SESSION_SIGNING_KEY || require('crypto').randomBytes(48).toString('hex')
if (JWT_SECRET.length < 32) throw new Error('Set a longer SESSION_SIGNING_KEY')

// Initialize Firebase Admin SDK safely
let app = null
let firestore = null
let hasServiceAccount = false
const apps = admin.getApps ? admin.getApps() : admin.apps || []

function parseServiceAccountEnv() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  if (!raw) return null
  try {
    const trimmed = raw.trim()
    const json = trimmed.startsWith('{')
      ? trimmed
      : Buffer.from(trimmed, 'base64').toString('utf8')
    const parsed = JSON.parse(json)
    return parsed && parsed.project_id && parsed.private_key && parsed.client_email ? parsed : null
  } catch {
    console.warn('Invalid FIREBASE_SERVICE_ACCOUNT_JSON value.')
    return null
  }
}

if (!apps.length) {
  const serviceAccountPath =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH || process.env.GOOGLE_APPLICATION_CREDENTIALS
  const envAccount = serviceAccountPath !== 'disabled' ? parseServiceAccountEnv() : null
  if (envAccount) {
    try {
      app = admin.initializeApp({
        credential: admin.cert(envAccount),
        projectId: envAccount.project_id,
      })
      hasServiceAccount = true
      const { getFirestore } = require('firebase-admin/firestore')
      firestore = getFirestore(app)
      console.log('Firebase Admin & Firestore initialized from FIREBASE_SERVICE_ACCOUNT_JSON')
    } catch {
      console.warn('Firebase service account initialization failed.')
    }
  } else if (
    serviceAccountPath &&
    serviceAccountPath !== 'disabled' &&
    fs.existsSync(serviceAccountPath)
  ) {
    try {
      const serviceAccount = require(path.resolve(serviceAccountPath))
      app = admin.initializeApp({
        credential: admin.cert(serviceAccount),
        projectId: serviceAccount.project_id,
      })
      hasServiceAccount = true
      const { getFirestore } = require('firebase-admin/firestore')
      firestore = getFirestore(app)
      console.log('Firebase Admin & Firestore initialized from service account file')
    } catch {
      console.warn('Firebase service account initialization failed.')
    }
  } else if (serviceAccountPath !== 'disabled' && process.env.FIREBASE_PROJECT_ID) {
    app = admin.initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID })
    console.log(
      'Firebase Auth token verification enabled for project',
      process.env.FIREBASE_PROJECT_ID,
    )
  }
} else {
  app = apps[0]
  hasServiceAccount = Boolean(
    parseServiceAccountEnv() ||
      (process.env.FIREBASE_SERVICE_ACCOUNT_PATH &&
        process.env.FIREBASE_SERVICE_ACCOUNT_PATH !== 'disabled' &&
        fs.existsSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)) ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS,
  )
  if (hasServiceAccount) {
    try {
      const { getFirestore } = require('firebase-admin/firestore')
      firestore = getFirestore(app)
    } catch {}
  }
}

/**
 * Mint a secure JWT token for authenticated user sessions.
 */
function generateToken(user) {
  const isAdmin = false

  return jwt.sign(
    {
      uid: user.id || user.uid,
      email: user.email,
      name: user.fullName || user.name || 'User',
      admin: isAdmin,
    },
    JWT_SECRET,
    { expiresIn: '8h', algorithm: 'HS256', issuer: 'autoinvoice' },
  )
}

/**
 * Required auth middleware.
 * Verifies either a Firebase ID token or a local JWT token.
 */
async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Authentication required',
      message: 'Please sign in to access this resource.',
    })
  }

  const token = authHeader.split('Bearer ')[1].trim()
  if (!token) {
    return res.status(401).json({
      error: 'Authentication required',
      message: 'Empty authorization token provided.',
    })
  }

  // 1. Try Firebase Admin ID token verification first if Firebase is configured
  if (app) {
    try {
      const decodedToken = await require('firebase-admin/auth')
        .getAuth(app)
        .verifyIdToken(token, hasServiceAccount)
      const emailLower = (decodedToken.email || '').toLowerCase()
      const linked =
        decodedToken.email_verified && emailLower
          ? require('../database')
              .load()
              .users.find((u) => u.email.toLowerCase() === emailLower)
          : null
      req.user = {
        uid: linked ? linked.id : 'firebase:' + decodedToken.uid,
        email: decodedToken.email,
        name: decodedToken.name || decodedToken.email?.split('@')[0] || 'User',
        admin: Boolean(decodedToken.admin),
      }
      return next()
    } catch (firebaseErr) {
      // If not a Firebase token, continue to JWT verification
    }
  }

  // 2. Try JWT verification
  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'], issuer: 'autoinvoice' })
    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name || decoded.email?.split('@')[0] || 'User',
      admin: Boolean(decoded.admin),
    }
    return next()
  } catch (jwtErr) {
    if (jwtErr.name === 'TokenExpiredError') {
      return res.status(401).json({
        error: 'Session expired',
        message: 'Your session has expired. Please sign in again.',
      })
    }

    return res.status(401).json({
      error: 'Invalid credentials',
      message: 'Unable to verify your identity. Please sign in again.',
    })
  }
}

/**
 * Optional auth middleware.
 * Attaches user info if token is present, but doesn't reject unauthenticated requests.
 */
async function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1].trim()

    // Try Firebase if configured
    if (app) {
      try {
        const decodedToken = await require('firebase-admin/auth')
          .getAuth(app)
          .verifyIdToken(token, hasServiceAccount)
        req.user = {
          uid: 'firebase:' + decodedToken.uid,
          email: decodedToken.email,
          name: decodedToken.name || decodedToken.email?.split('@')[0] || 'User',
          admin: Boolean(decodedToken.admin),
        }
        return next()
      } catch (e) {}
    }

    // Try JWT
    try {
      const decoded = jwt.verify(token, JWT_SECRET, {
        algorithms: ['HS256'],
        issuer: 'autoinvoice',
      })
      req.user = {
        uid: decoded.uid,
        email: decoded.email,
        name: decoded.name || decoded.email?.split('@')[0] || 'User',
        admin: Boolean(decoded.admin),
      }
      return next()
    } catch (e) {
      req.user = null
    }
  } else {
    req.user = null
  }
  next()
}

/**
 * Admin auth middleware.
 * Verifies that the authenticated user has administrative privileges.
 */
function requireAdmin(req, res, next) {
  if (!req.user || !req.user.uid) {
    return res.status(401).json({
      error: 'Authentication required',
      message: 'You must be signed in to access this admin resource.',
    })
  }

  if (!req.user.admin) {
    return res.status(403).json({
      error: 'Access denied',
      message: 'Administrative privileges are required for this action.',
    })
  }

  req.user.isAdmin = true
  next()
}

module.exports = {
  requireAuth,
  requireAdmin,
  optionalAuth,
  generateToken,
  admin,
  firestore,
}
