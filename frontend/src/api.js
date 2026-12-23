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
export async function google() {
  const { initializeApp } = await import('firebase/app')
  const { getAuth, GoogleAuthProvider, signInWithPopup, setPersistence, inMemoryPersistence } =
    await import('firebase/auth')
  const auth = getAuth(
    initializeApp({
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    }),
  )
  await setPersistence(auth, inMemoryPersistence)
  return (await signInWithPopup(auth, new GoogleAuthProvider())).user.getIdToken()
}
