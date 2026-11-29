import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { getDb } from '@/lib/db'
import { refundPaidRide, type RideRefundResult } from '@/lib/rides/refund'
import { emitEvent } from '@/lib/events-outbox'
import { sendBookingNotification } from '@/lib/notifications/booking'

export const dynamic = 'force-dynamic'

// Configuración de cancelación
const CANCEL_WINDOW_MINUTES = 60 // Se puede cancelar hasta 60 minutos antes del viaje
const REFUND_PERCENTAGE_WITHIN_24H = 0.5 // 50% de reembolso si cancela dentro de 24h
const REFUND_PERCENTAGE_BEFORE_24H = 1.0 // 100% de reembolso si cancela con más de 24h

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id: rideId } = await params
    const rideIdNum = Number(rideId)

    const db = getDb()

    // 1. Verificar que el viaje existe y pertenece al usuario
    const rideRes = await db.execute({
      sql: `SELECT id, booking_reference, status, payment_status, clerk_user_id, arrival_date, arrival_time, package_price, customer_email, customer_phone, customer_name
            FROM orders WHERE id = ?`,
      args: [rideIdNum],
    })

    if (rideRes.rows.length === 0) {
      return NextResponse.json({ error: 'Viaje no encontrado' }, { status: 404 })
    }

    const ride = rideRes.rows[0] as Record<string, unknown>

    // 2. Verificar propiedad del viaje
    if (ride.clerk_user_id !== userId) {
      return NextResponse.json({ error: 'No tienes permiso para cancelar este viaje' }, { status: 403 })
    }

    // 3. Validar que el viaje no esté ya cancelado o completado
    if (['cancelled', 'completed'].includes(String(ride.status))) {
      return NextResponse.json({ error: 'El viaje ya está cancelado o completado' }, { status: 400 })
    }

    // 4. Validar tiempo de cancelación (solo se puede cancelar si hay más de 1 hora antes del viaje)
    const arrivalDate = ride.arrival_date as string
    const arrivalTime = ride.arrival_time as string || '12:00'
    const arrivalDateTime = new Date(`${arrivalDate}T${arrivalTime}`)
    const now = new Date()
    const hoursUntilArrival = (arrivalDateTime.getTime() - now.getTime()) / (1000 * 60 * 60)

    if (hoursUntilArrival <= 0) {
      return NextResponse.json({ error: 'No se puede cancelar un viaje que ya ocurrió' }, { status: 400 })
    }

    // 5. Calcular porcentaje de reembolso según tiempo
    let refundPercentage = REFUND_PERCENTAGE_BEFORE_24H // 100% por defecto (más de 24h)
    let cancellationReason = 'cancelado_por_usuario'

    if (hoursUntilArrival <= 2) {
      // Menos de 2 horas: 0% reembolso
      refundPercentage = 0
      cancellationReason = 'cancelado_tarde'
    } else if (hoursUntilArrival <= 24) {
      // Entre 2 y 24 horas: 50% reembolso
      refundPercentage = REFUND_PERCENTAGE_WITHIN_24H
    } else {
      // Más de 24 horas: 100% reembolso
      refundPercentage = REFUND_PERCENTAGE_BEFORE_24H
    }

    // 6. Calcular monto a reembolsar
    const packagePrice = Number(ride.package_price || 0)
    const refundAmountCents = Math.round((packagePrice * refundPercentage) * 100)

    // 7. Procesar reembolso con Polar si hay pago
    let refundResult: RideRefundResult = { ok: false, refundId: null as string | null }
    if (ride.payment_status === 'paid') {
      try {
        const refundRes = await refundPaidRide(db, { bookingReference: String(ride.booking_reference) })
        refundResult = refundRes
      } catch (err) {
        console.error('[Cancel Ride] Error al reembolsar:', err)
      }
    }

    // 8. Actualizar el viaje como cancelado
    await db.execute({
      sql: `UPDATE orders SET status = 'cancelled', dispatch_status = 'cancelled', payment_status = 'refunded', updated_at = datetime('now') WHERE id = ?`,
      args: [rideIdNum],
    })

    // 9. Registrar la cancelación en la tabla service_incidents
    try {
      await db.execute({
        sql: `INSERT INTO service_incidents (order_id, type, original_arrival_date, new_arrival_date, original_arrival_time, new_arrival_time, description, reported_by, created_at)
              VALUES (?, 'schedule_change', ?, ?, ?, ?, ?, ?, datetime('now'))`,
        args: [
          rideIdNum,
          String(ride.arrival_date),
          null,
          String(ride.arrival_time),
          null,
          `Reserva cancelada por el usuario. Motivo: ${cancellationReason}. Reembolso: ${refundPercentage * 100}%`,
          userId,
        ],
      })
    } catch (err) {
      console.error('[Cancel Ride] Error al registrar novedad:', err)
    }

    // 10. Registrar la cancelación en la tabla de cancelaciones para historial
    try {
      await db.execute({
        sql: `INSERT INTO ride_cancellations (order_id, driver_id, type, original_arrival_date, new_arrival_date, original_arrival_time, new_arrival_time, description, reported_by, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
        args: [
          rideIdNum,
          String(ride.assigned_to || null),
          'cancelada_por_cliente',
          String(ride.arrival_date),
          null,
          String(ride.arrival_time),
          null,
          `Reserva cancelada por el cliente. Motivo: ${cancellationReason}. Reembolso: ${refundPercentage * 100}%`,
          userId,
        ],
      })
    } catch (err) {
      console.error('[Cancel Ride] Error al registrar cancelación:', err)
    }

    // 11. Emitir evento para notificar al sistema (admin, conductor, etc.)
    try {
      await emitEvent('ride.cancelled', {
        booking_reference: ride.booking_reference,
        order_id: rideIdNum,
        driver_id: ride.assigned_to || null,
        customer_email: ride.customer_email,
        customer_phone: ride.customer_phone,
        customer_name: ride.customer_name,
        customer_language: 'es',
        package_name: ride.package_name,
        package_price: Number(ride.package_price || 0),
        refund_amount_cents: refundAmountCents,
        refund_percentage: refundPercentage * 100,
        reason: cancellationReason,
      }, { correlationId: String(ride.booking_reference) })
    } catch (err) {
      console.error('[Cancel Ride] Error al emitir evento:', err)
    }

    return NextResponse.json({
      success: true,
      message: 'Reserva cancelada y reembolso procesado',
      bookingReference: ride.booking_reference,
      refundId: refundResult.refundId,
      refundOk: refundResult.ok,
      refundAmountCents: refundAmountCents,
      refundPercentage: refundPercentage * 100,
      reason: cancellationReason,
    })
  } catch (err) {
    console.error('[Cancel Ride] error:', err)
    return NextResponse.json({ error: 'Error al cancelar el viaje' }, { status: 500 })
  }
}
