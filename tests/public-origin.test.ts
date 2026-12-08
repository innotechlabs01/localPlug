import { afterEach, describe, expect, it, vi } from 'vitest'
import { publicOrigin } from '@/lib/public-origin'

function buildReq(headers: Record<string, string>, url = 'https://0.0.0.0:3000/driver'): Request {
  return new Request(url, { headers })
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('publicOrigin', () => {
  it('prefers X-Forwarded-Host and X-Forwarded-Proto', () => {
    expect(publicOrigin(buildReq({
      host: 'internal:3000',
      'x-forwarded-host': 'localplug.citocafecito.work',
      'x-forwarded-proto': 'https',
    }))).toBe('https://localplug.citocafecito.work')
  })

  it('falls back to Host when X-Forwarded-Host is absent', () => {
    expect(publicOrigin(buildReq({ host: 'localhost:3000' }, 'http://0.0.0.0:3000/driver')))
      .toBe('http://localhost:3000')
  })

  it('ignores wildcard X-Forwarded-Host and uses the real Host', () => {
    expect(publicOrigin(buildReq({
      host: 'localplug.citocafecito.work',
      'x-forwarded-host': '0.0.0.0',
      'x-forwarded-proto': 'https',
    }))).toBe('https://localplug.citocafecito.work')
  })

  it('uses NEXT_PUBLIC_SITE_URL only when request hosts are wildcard', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://localplug.citocafecito.work')

    expect(publicOrigin(buildReq({
      host: '0.0.0.0:3000',
      'x-forwarded-host': '0.0.0.0',
    }))).toBe('https://localplug.citocafecito.work')
  })

  it('handles comma-separated proxy values and a trailing proto colon', () => {
    expect(publicOrigin(buildReq({
      'x-forwarded-host': 'localplug.citocafecito.work, internal',
      'x-forwarded-proto': 'https:,http',
    }))).toBe('https://localplug.citocafecito.work')
  })

  it('never returns a wildcard origin', () => {
    expect(() => publicOrigin(buildReq({
      host: '0.0.0.0:3000',
      'x-forwarded-host': '0.0.0.0',
    }))).toThrow('Unable to determine the public request origin')
  })
})
