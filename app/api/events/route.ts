import { NextResponse } from 'next/server'
import { listEventsSince, getLatestEventId } from '@/lib/events-outbox'
import { auth } from '@clerk/nextjs/server'
import { canAccessRealtimeOutbox } from '@/lib/realtime-auth'
import { verifyRideToken } from '@/lib/ride-token'

export const dynamic = 'force-dynamic'

/**
 * Alias of /api/realtime/events for clients that call /api/events?since=<id>.
 * Returns outbox events strictly newer than `since`.
 * 
 * Access rules:
 * - Authenticated users with permissions: full access
 * - Unauthenticated users with valid ride_token + ride_id: read access
 * - Others: 401/403
 */
export async function GET(req: Request) {
  try {
    const { userId } = await auth()
    const { searchParams } = new URL(req.url)

    // Allow access with ride token if not authenticated
    let rideToken = searchParams.get('ride_token') || searchParams.get('token')
    const rideId = searchParams.get('ride_id') || searchParams.get('rideId')

    if (!userId && !rideToken) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Validate ride token if provided
    if (rideToken) {
      if (!rideId) {
        return NextResponse.json({ error: 'ride_id required with ride_token' }, { status: 400 })
      }
      const isValid = verifyRideToken(rideToken, Number(rideId))
      if (!isValid) {
        return NextResponse.json({ error: 'Invalid ride token' }, { status: 403 })
      }
    }

    // If authenticated, verify permissions
    if (userId) {
      if (!(await canAccessRealtimeOutbox(userId))) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
    }

    const since = Number(searchParams.get('since') || 0)
    const events = await listEventsSince(Number.isFinite(since) ? since : 0)
    const latest = await getLatestEventId()
    return NextResponse.json({ events, cursor: latest })
  } catch (err) {
    console.error('[Events API] error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
