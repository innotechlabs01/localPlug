import { NextResponse } from 'next/server'

export async function GET(req: Request): Promise<NextResponse> {
  const { searchParams } = new URL(req.url)
  const placeId = searchParams.get('place_id')
  if (!placeId) {
    return NextResponse.json({ error: 'place_id required' }, { status: 400 })
  }

  const apiKey = process.env.GOOGLE_MAPS_API_KEY
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Google Maps API key not configured' },
      { status: 500 },
    )
  }

  try {
    const res = await fetch(
      `https://maps.googleapis.com/maps/api/place/details/json` +
        `?place_id=${placeId}` +
        `&key=${apiKey}` +
        `&fields=name,formatted_address,geometry` +
        `&language=es`,
      { signal: AbortSignal.timeout(5000) },
    )

    if (!res.ok) {
      throw new Error(`Google Places Details API responded ${res.status}`)
    }

    const data = await res.json()
    const result = data.result
    const location = result.geometry?.location

    return NextResponse.json({
      success: true,
      place_id: placeId,
      name: result.name,
      formatted_address: result.formatted_address,
      lat: location?.lat || null,
      lng: location?.lng || null,
    })
  } catch (err) {
    console.error('[Places Details] error:', err)
    return NextResponse.json({ error: 'Details failed' }, { status: 500 })
  }
}
