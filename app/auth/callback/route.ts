import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getDb } from '@/lib/db'
import { publicOrigin } from '@/lib/public-origin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const ALLOWED_PORTALS = new Set(['admin', 'driver', 'hotel'])

/**
 * El portal de destino se determina por el rol del usuario en la base de datos.
 * El parámetro portal es solo un fallback para usuarios no autenticados.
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
    const db = getDb()

    // Resolver el perfil del usuario desde la base de datos
    const userRes = await db.execute({
      sql: `SELECT u.id, u.clerk_id, u.name, u.email, u.role_id, u.hotel_id, u.status,
                 r.name AS role_name
            FROM users u
            JOIN roles r ON u.role_id = r.id
            WHERE u.clerk_id = ? AND u.status = 'active'`,
      args: [userId],
    })

    if (userRes.rows.length === 0) {
      // Usuario no encontrado en BD, redirigir a sign-in
      return NextResponse.redirect(new URL('/sign-in/admin?auth=user_not_found', publicOrigin(req)))
    }

    const user = userRes.rows[0] as any
    const roleName = (user.role_name as string) || 'viewer'

    // Determinar el destino según el rol
    const portalMap: Record<string, string> = {
      'super_admin': '/admin',
      'admin': '/admin',
      'manager': '/admin',
      'concierge': '/admin',
      'hotel_manager': '/hotel',
      'driver': '/driver',
      'customer': '/mis-reservas',
      'viewer': '/mis-reservas',
    }

    const destination = portalMap[roleName] || '/mis-reservas'

    return NextResponse.redirect(new URL(destination, publicOrigin(req)))
  } catch (error) {
    console.error('[Auth] Failed to resolve portal destination', error)
    return NextResponse.redirect(new URL('/?auth=session_error', publicOrigin(req)))
  }
}
