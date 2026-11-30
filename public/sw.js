/* LocalPlug — Service Worker v3
 * Cubre: landing (/), booking (/booking*), mis-reservas, y conductor (/driver/*)
 * Estrategia:
 * - /api/* : NetworkOnly (nunca cachear APIs)
 *   /api/drivers/available : NetworkFirst con caché (datos de conductores cambian poco)
 * - Navegaciones (/booking/*, /mis-reservas, /driver/*): NetworkFirst con fallback offline
 * - Estáticos (/ _next/static/*, /images/*): CacheFirst (inmutables)
 */

const CACHE = 'localplug-v3'
const PRECACHE = [
  '/',
  '/booking',
  '/mis-reservas',
  '/driver',
  '/driver/offline',
  '/manifest.webmanifest',
  '/images/icon/icon.png',
]

// Rutas que son SPA (no necesitan SSR cada vez, se pueden cachear como navegar)
const SPA_ROUTES = ['/booking', '/mis-reservas', '/driver']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).catch(() => {}),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
    ),
  )
  self.clients.claim()
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
  if (event.data?.type === 'CLEAR_CACHE') {
    caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).catch(() => {})
  }
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)

  // Never intercept cross-origin requests (Clerk, analytics, Polar, etc.) or API routes
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    // Excepción: /api/drivers/available se puede cachear un poco
    if (url.pathname === '/api/drivers/available') {
      event.respondWith(
        caches.open(CACHE).then((cache) => {
          return fetch(request)
            .then((resp) => {
              if (resp && resp.ok && resp.type === 'basic') {
                const copy = resp.clone()
                cache.put(request, copy).catch(() => {})
              }
              return resp
            })
            .catch(() => caches.match(request))
        }),
      )
      return
    }
    return
  }

  // 1) Navegaciones (HTML): NetworkFirst con timeout -> fallback offline
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 3500)
        try {
          const resp = await fetch(request, { signal: controller.signal })
          clearTimeout(timer)
          return resp
        } catch {
          clearTimeout(timer)
          const offline = await caches.match('/') // fallback a landing
          return offline || new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
        }
      })(),
    )
    return
  }

  // 2) Estáticos inmutables: CacheFirst
  const isStaticAsset =
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/images/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/favicon.ico'

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached
        return fetch(request).then((resp) => {
          if (resp && resp.ok && resp.type === 'basic') {
            const copy = resp.clone()
            caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {})
          }
          return resp
        })
      }),
    )
    return
  }

  // 3) Resto (JSON, otros): Network first, cache optional
  event.respondWith(
    fetch(request).catch(() => caches.match(request)),
  )
})
