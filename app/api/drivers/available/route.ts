import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { auth } from '@clerk/nextjs/server'

export const dynamic = 'force-dynamic'

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const { userId } = await auth()

    const db = getDb()

    // Obtener conductores disponibles con su ubicación más reciente
    // driver_locations se crea dinámicamente vía ensureRideDispatchSchema;
    // si no existe aún, devolvemos vacío en lugar de fallar.
    let result
    try {
      result = await db.execute({
        sql: `SELECT 
              d.id, d.name, d.vehicle, d.plate, d.category, d.rating,
              dl.lat, dl.lng, dl.updated_at
            FROM drivers d
            LEFT JOIN driver_locations dl ON d.id = dl.driver_id
            WHERE d.status = 'available'
              AND dl.lat IS NOT NULL
              AND dl.lng IS NOT NULL
            ORDER BY d.rating DESC, dl.updated_at DESC
            LIMIT 20`,
        args: [],
      })
    } catch {
      // driver_locations table doesn't exist yet or another schema error
      return NextResponse.json({ success: true, drivers: [] })
    }

    const drivers = result.rows.map((row: any) => ({
      id: String(row.id),
      name: row.name,
      vehicle: row.vehicle,
      plate: row.plate,
      category: row.category,
      rating: row.rating,
      lat: row.lat,
      lng: row.lng,
      label: `${row.name} - ${row.vehicle}`,
    }))

    return NextResponse.json({ success: true, drivers })
  } catch (err) {
    console.error('[Drivers Available] error:', err)
    return NextResponse.json({ error: 'Failed to load available drivers' }, { status: 500 })
  }
}
