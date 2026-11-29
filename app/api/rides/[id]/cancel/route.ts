import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getDb } from '@/lib/db'
import { refundPaidRide } from '@/lib/rides/refund'

export const dynamic = 'force-dynamic'

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id: rideId } = await params
    const rideIdNum = Number(rideId)

    const db = getDb()

    // Verificar que el viaje existe y pertenece al usuario
    const rideRes = await db.execute({
      sql: `SELECT id, booking_reference, status, payment_status, clerk_user_id
            FROM orders WHERE id = ?`,
      args: [rideIdNum],
    })

    if (rideRes.rows.length === 0) {
      return NextResponse.json({ error: 'Ride not found' }, { status: 404 })
    }

    const ride = rideRes.rows[0] as Record<string, unknown>

    // Verificar que el usuario es dueño del viaje
    if (ride.clerk_user_id !== userId) {
      return NextResponse.json({ error: 'Forbidden: not your ride' }, { status: 403 })
    }

    // Solo se puede cancelar si no está completado ni ya cancelado
    if (['completed', 'cancelled'].includes(String(ride.status))) {
      return NextResponse.json({ error: 'Ride is already cancelled or completed' }, { status: 400 })
    }

    // Intentar reembolsar el pago si existe
    try {
      const refundResult = await refundPaidRide(db, { bookingReference: String(ride.booking_reference) })
      console.log('[Cancel Ride] Refund result:', refundResult)
    } catch (err) {
      console.error('[Cancel Ride] Refund error:', err)
      // No bloquear el cancelamiento si falla el reembolso, pero reportarlo
    }

    // Actualizar estado del viaje a cancelado
    await db.execute({
      sql: `UPDATE orders SET status = 'cancelled', dispatch_status = 'cancelled', payment_status = 'refunded', updated_at = datetime('now') WHERE id = ?`,
      args: [rideIdNum],
    })

    return NextResponse.json({
      success: true,
      message: 'Reserva cancelada y reembolso procesado',
      bookingReference: ride.booking_reference,
    })
  } catch (err) {
    console.error('[Cancel Ride] error:', err)
    return NextResponse.json({ error: 'Failed to cancel ride' }, { status: 500 })
  }
}
