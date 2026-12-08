import { describe, expect, it, beforeEach, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

type MiddlewareCallback = (auth: unknown, req: NextRequest) => unknown

const { captured, auth, clerkMiddleware } = vi.hoisted(() => {
  const captured: { current: MiddlewareCallback | null } = { current: null }
  const auth = Object.assign(vi.fn(), { protect: vi.fn() }) as ReturnType<typeof vi.fn> & {
    protect: ReturnType<typeof vi.fn>
  }
  const clerkMiddleware = vi.fn((callback: MiddlewareCallback) => {
    captured.current = callback
    return async (req: NextRequest) => {
      const result = await callback(auth, req)
      return (result as Response | undefined) ?? NextResponse.next()
    }
  })
  return { captured, auth, clerkMiddleware }
})

vi.mock('@clerk/nextjs/server', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>
  return {
    ...actual,
    auth,
    clerkMiddleware,
  }
})

import middleware from '@/middleware'

const PUBLIC_ORIGIN = 'https://localplug.lat'

// Next.js 15 tipa el middleware con (req, event: NextFetchEvent) requerido, pero
// el mock de clerkMiddleware solo usa req. Ajustamos la firma para el test.
const runMiddleware = (req: NextRequest) =>
  (middleware as unknown as (req: NextRequest) => Promise<Response>)(req)

function buildReq(path: string, authenticated = false): NextRequest {
  auth.mockResolvedValue(authenticated ? { userId: 'user_123' } : {})
  return new NextRequest(`https://0.0.0.0:3000${path}`, {
    headers: {
      host: 'localplug.lat',
      'x-forwarded-host': 'localplug.lat',
      'x-forwarded-proto': 'https',
    },
  })
}

describe('middleware: redirects con origen público (no 0.0.0.0)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    auth.mockResolvedValue({})
  })

  it('redirige /driver sin auth a /sign-in/driver en el dominio real', async () => {
    const res = await runMiddleware(buildReq('/driver'))
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe(`${PUBLIC_ORIGIN}/sign-in/driver`)
  })

  it('redirige /admin sin auth a /sign-in/admin en el dominio real', async () => {
    const res = await runMiddleware(buildReq('/admin'))
    expect(res.headers.get('location')).toBe(`${PUBLIC_ORIGIN}/sign-in/admin`)
  })

  it('redirige /sign-in/driver con auth a /auth/callback en el dominio real', async () => {
    const res = await runMiddleware(buildReq('/sign-in/driver', true))
    expect(res.headers.get('location')).toBe(`${PUBLIC_ORIGIN}/auth/callback`)
  })

  it('no redirige /mis-reservas (ruta pública) y nunca apunta a 0.0.0.0', async () => {
    const res = await runMiddleware(buildReq('/mis-reservas'))
    expect(res.headers.get('location')).toBeNull()
  })

  it('no redirige /auth/callback (ruta pública)', async () => {
    const res = await runMiddleware(buildReq('/auth/callback'))
    expect(res.headers.get('location')).toBeNull()
  })

  it('jamás construye un Location con host 0.0.0.0 aunque req.url lo use', async () => {
    for (const path of ['/driver', '/admin']) {
      const res = await runMiddleware(buildReq(path))
      const location = res.headers.get('location')
      expect(location).not.toBeNull()
      expect(location).not.toContain('0.0.0.0')
      expect(location).toContain(PUBLIC_ORIGIN)
    }
  })
})
