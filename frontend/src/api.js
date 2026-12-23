const base = import.meta.env.VITE_API_URL || '/api'
export async function api(path, body, method = body ? 'POST' : 'GET', signal) {
  const token = sessionStorage.getItem('invoice.session')
  const headers = { 'Content-Type': 'application/json' }
  if (token && !path.startsWith('/public/') && !path.startsWith('/auth/'))
    headers.Authorization = 'Bearer ' + token
  const r = await fetch(base + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal,
    cache: 'no-store',
  })
  if (r.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('expired'))
  if (r.ok && r.headers.get('content-type')?.includes('application/pdf')) return r.blob()
  const data = await r.json().catch(() => {
    throw Error('API unavailable. Check the server connection.')
  })
  if (!r.ok) throw Object.assign(Error(data.error || 'Request failed'), { status: r.status })
  return data
}
export function save(file, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export const socialEnabled = Boolean(
  import.meta.env.VITE_FIREBASE_API_KEY &&
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN &&
    import.meta.env.VITE_FIREBASE_PROJECT_ID &&
    import.meta.env.VITE_FIREBASE_APP_ID,
)
async function socialLogin(providerName) {
  if (!socialEnabled) {
    const label = providerName === 'apple' ? 'Apple' : 'Google'
    throw Error(
      label +
        ' sign-in needs Firebase setup first. Add the VITE_FIREBASE_* keys to frontend/.env and enable ' +
        label +
        ' in Firebase Authentication.',
    )
  }
  const { initializeApp, getApps, getApp } = await import('firebase/app')
  const {
    getAuth,
    GoogleAuthProvider,
    OAuthProvider,
    signInWithPopup,
    setPersistence,
    inMemoryPersistence,
  } = await import('firebase/auth')
  const app = getApps().length
    ? getApp()
    : initializeApp({
        apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
        projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
        appId: import.meta.env.VITE_FIREBASE_APP_ID,
      })
  const auth = getAuth(app)
  await setPersistence(auth, inMemoryPersistence)
  const provider =
    providerName === 'apple'
      ? (() => {
          const p = new OAuthProvider('apple.com')
          p.addScope('email')
          p.addScope('name')
          return p
        })()
      : new GoogleAuthProvider()
  try {
    return await (await signInWithPopup(auth, provider)).user.getIdToken()
  } catch (e) {
    if (e.code === 'auth/popup-closed-by-user') throw Error('Sign-in popup was closed.')
    if (e.code === 'auth/operation-not-allowed')
      throw Error(
        (providerName === 'apple' ? 'Apple' : 'Google') +
          ' sign-in is disabled in your Firebase Authentication console.',
      )
    throw e
  }
}
export const google = () => socialLogin('google')
export const apple = () => socialLogin('apple')
