import { NextResponse } from 'next/server'

interface NewPlaceDetailsResponse {
  id?: string
  formattedAddress?: string
  location?: {
    latitude?: number
    longitude?: number
  }
}

// Keep strictly to Place Details Essentials fields (10,000 free/month).
// Requesting `displayName` would upgrade billing to Place Details Pro (5,000 free/month).
const DETAILS_ESSENTIALS_FIELD_MASK = 'id,formattedAddress,location'

export async function GET(req: Request): Promise<NextResponse> {
  const { searchParams } = new URL(req.url)
  const placeId = (searchParams.get('place_id') || '').trim()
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

  const sessionToken = (searchParams.get('session_token') || '').trim()

  try {
    const params = new URLSearchParams({ languageCode: 'es' })
    if (sessionToken) {
      params.set('sessionToken', sessionToken)
    }

    const res = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?${params.toString()}`,
      {
        method: 'GET',
        headers: {
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': DETAILS_ESSENTIALS_FIELD_MASK,
        },
        signal: AbortSignal.timeout(5000),
        cache: 'no-store',
      },
    )

    if (!res.ok) {
      const errorText = await res.text().catch(() => '')
      throw new Error(`Google Places Details API (New) responded ${res.status}: ${errorText}`)
    }

    const data = (await res.json()) as NewPlaceDetailsResponse
    const lat = data.location?.latitude ?? null
    const lng = data.location?.longitude ?? null

    return NextResponse.json({
      success: true,
      place_id: data.id || placeId,
      name: data.formattedAddress || null,
      formatted_address: data.formattedAddress || null,
      lat,
      lng,
    })
  } catch (err) {
    console.error('[Places Details] error:', err)
    return NextResponse.json({ error: 'Details failed' }, { status: 500 })
  }
}
