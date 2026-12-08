import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/auth/callback/route'

const { mockAuth, mockExecute, mockGetDb } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockExecute: vi.fn(),
  mockGetDb: vi.fn(),
}))

vi.mock('@clerk/nextjs/server', () => ({
  auth: mockAuth,
}))

vi.mock('@/lib/db', () => ({
  getDb: mockGetDb,
}))

function buildReq(path = '/auth/callback?portal=driver'): Request {
  return new Request(`https://0.0.0.0:3000${path}`, {
    headers: {
      host: 'localplug.citocafecito.work',
      'x-forwarded-host': 'localplug.citocafecito.work',
      'x-forwarded-proto': 'https',
    },
  })
}

describe('GET /auth/callback: public origin', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth.mockResolvedValue({ userId: 'user_driver' })
    mockGetDb.mockReturnValue({ execute: mockExecute })
    mockExecute.mockResolvedValue({ rows: [{ role_name: 'driver' }] })
  })

  it('sends an authenticated driver to /driver on the public domain, never 0.0.0.0', async () => {
    const res = await GET(buildReq())

    expect(res.headers.get('location')).toBe('https://localplug.citocafecito.work/driver')
    expect(res.headers.get('location')).not.toContain('0.0.0.0')
  })

  it('uses the public origin for driver sign-in and session-error redirects', async () => {
    mockAuth.mockResolvedValueOnce({ userId: null })
    const signIn = await GET(buildReq())
    expect(signIn.headers.get('location')).toBe(
      'https://localplug.citocafecito.work/sign-in/driver',
    )

    mockExecute.mockRejectedValueOnce(new Error('db down'))
    const sessionError = await GET(buildReq())
    expect(sessionError.headers.get('location')).toBe(
      'https://localplug.citocafecito.work/?auth=session_error',
    )
  })
})
