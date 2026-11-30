import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'

type OrderRow = Record<string, unknown>

interface HeatmapPoint {
  lat: number
  lng: number
  intensity: number
  count: number
}

interface HeatmapResponse {
  window: string
  points: HeatmapPoint[]
  totalRequests: number
}

const DEFAULT_WINDOW = '24h'

const WINDOW_DAYS: Record<string, number> = {
  '24h': 1,
  '7d': 7,
  '30d': 30,
}

function resolveWindow(value: string | null): string {
  if (value !== null && Object.prototype.hasOwnProperty.call(WINDOW_DAYS, value)) {
    return value
  }
  return DEFAULT_WINDOW
}

function computeCutoff(windowValue: string): string {
  const days = WINDOW_DAYS[windowValue] ?? 1
  const now = new Date()
  now.setDate(now.getDate() - days)
  // SQLite almacena created_at con datetime('now') -> 'YYYY-MM-DD HH:MM:SS' (UTC).
  // Formateamos igual para que la comparación lexicográfica sea correcta.
  return now.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '')
}

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(request.url)
    const windowValue = resolveWindow(searchParams.get('window'))
    const cutoff = computeCutoff(windowValue)

    const db = getDb()
    const result = await db.execute({
      sql: `SELECT pickup_lat, pickup_lng
            FROM orders
            WHERE pickup_lat IS NOT NULL
              AND pickup_lng IS NOT NULL
              AND created_at >= ?
              AND status != 'cancelled'`,
      args: [cutoff],
    })

    const rows = (result as { rows: Array<OrderRow> }).rows

    const counts = new Map<string, { lat: number; lng: number; count: number }>()

    for (const row of rows) {
      const lat = Number(row.pickup_lat)
      const lng = Number(row.pickup_lng)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue

      const key = `${lat.toFixed(3)}|${lng.toFixed(3)}`
      const existing = counts.get(key)
      if (existing) {
        existing.count += 1
      } else {
        counts.set(key, {
          lat: Math.round(lat * 1000) / 1000,
          lng: Math.round(lng * 1000) / 1000,
          count: 1,
        })
      }
    }

    let maxCount = 0
    for (const entry of counts.values()) {
      if (entry.count > maxCount) maxCount = entry.count
    }

    const points: HeatmapPoint[] = []
    for (const entry of counts.values()) {
      const intensity = maxCount > 0 ? entry.count / maxCount : 0
      points.push({
        lat: entry.lat,
        lng: entry.lng,
        intensity: Math.round(intensity * 100) / 100,
        count: entry.count,
      })
    }

    points.sort((a, b) => b.count - a.count || b.intensity - a.intensity)

    return NextResponse.json<HeatmapResponse>({
      window: windowValue,
      points,
      totalRequests: rows.length,
    })
  } catch (err) {
    console.error('[Rides Heatmap] GET error:', err)
    return NextResponse.json(
      { error: 'No se pudo calcular el mapa de calor de viajes' },
      { status: 500 },
    )
  }
}
