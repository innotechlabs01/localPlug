import { NextResponse } from 'next/server'

export interface PlaceSuggestion {
  id: string
  label: string
  detail: string
  lat: number | null
  lng: number | null
}

export async function GET(req: Request): Promise<NextResponse> {
  const query = (new URL(req.url).searchParams.get('q') || '').trim()
  if (query.length < 3) {
    return NextResponse.json({ error: 'Query too short' }, { status: 400 })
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
      `https://maps.googleapis.com/maps/api/place/autocomplete/json` +
        `?input=${encodeURIComponent(query)}` +
        `&key=${apiKey}` +
        `&language=es` +
        `&region=CO` +
        `&components=country:CO`,
      { signal: AbortSignal.timeout(5000) },
    )

    if (!res.ok) {
      throw new Error(`Google Places API responded ${res.status}`)
    }

    const data = await res.json()
    const predictions = data.predictions || []

    const suggestions: PlaceSuggestion[] = predictions.map((p: any) => ({
      id: p.place_id,
      label: p.structured_formatting?.main_text || p.description,
      detail: p.structured_formatting?.secondary_text || p.description,
      lat: null,
      lng: null,
    }))

    return NextResponse.json({ success: true, suggestions })
  } catch (err) {
    console.error('[Places Autocomplete] error:', err)
    return NextResponse.json({ error: 'Autocomplete failed' }, { status: 500 })
  }
}
