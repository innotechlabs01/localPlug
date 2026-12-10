function firstHeaderValue(value: string | null): string | undefined {
  const first = value?.split(',')[0]?.trim()
  return first || undefined
}

function isWildcardHost(value: string): boolean {
  const hostname = value.replace(/:\d+$/, '').toLowerCase()
  return hostname === '0.0.0.0' || hostname === '[::]' || hostname === '::' || hostname === '*'
}

function originFromEnvironment(): string | undefined {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (!raw) return undefined

  try {
    const url = new URL(raw)
    if (isWildcardHost(url.hostname)) return undefined
    return url.origin
  } catch {
    return undefined
  }
}

/**
 * Build an absolute public origin for redirects.
 *
 * Next.js standalone can construct `req.url` from `HOSTNAME=0.0.0.0`, which is
 * a listen address rather than the browser's public origin. Reverse proxies
 * provide the real request origin through `Host` / `X-Forwarded-Host` and
 * `X-Forwarded-Proto`; those take precedence when present and valid.
 */
export function publicOrigin(req: Request): string {
  const forwardedHost = firstHeaderValue(req.headers.get('x-forwarded-host'))
  const host = firstHeaderValue(req.headers.get('host'))
  const proto =
    firstHeaderValue(req.headers.get('x-forwarded-proto'))?.replace(/:$/, '') || 'http'

  const originHost = [forwardedHost, host].find(
    (value): value is string => Boolean(value && !isWildcardHost(value)),
  )

  if (originHost) return `${proto}://${originHost}`

  const environmentOrigin = originFromEnvironment()
  if (environmentOrigin) return environmentOrigin

  const requestUrl = new URL(req.url)
  if (!isWildcardHost(requestUrl.hostname)) return requestUrl.origin

  throw new Error('Unable to determine the public request origin')
}
