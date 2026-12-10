import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { publicOrigin } from '@/lib/public-origin'
import { resolvePortalDestination } from '@/lib/auth/portal'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const ALLOWED_PORTALS = new Set(['admin', 'driver', 'hotel'])

/**
 * El portal de destino se determina por el rol del usuario en la base de datos
 * a través de resolvePortalDestination (lib/auth/portal). El parámetro portal
 * es solo un fallback para usuarios no autenticados.
 */
export async function GET(req: Request) {
  const { userId } = await auth()
  const searchParams = new URL(req.url).searchParams
  const requestedPortal = searchParams.get('portal')
  const portal = requestedPortal && ALLOWED_PORTALS.has(requestedPortal) ? requestedPortal : null

  if (!userId) {
    // No hay usuario autenticado, redirigir al sign-in correspondiente
    return NextResponse.redirect(new URL(portal ? `/sign-in/${portal}` : '/sign-in/admin', publicOrigin(req)))
  }

  try {
    const result = await resolvePortalDestination()

    if ('error' in result) {
      if (result.error === 'no_portal_role') {
        return NextResponse.redirect(new URL('/?auth=no_portal_role', publicOrigin(req)))
      }
      return NextResponse.redirect(new URL('/?auth=session_error', publicOrigin(req)))
    }

    return NextResponse.redirect(new URL(result.destination, publicOrigin(req)))
  } catch (error) {
    console.error('[Auth] Failed to resolve portal destination', error)
    return NextResponse.redirect(new URL('/?auth=session_error', publicOrigin(req)))
  }
}
