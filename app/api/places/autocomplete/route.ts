import { NextResponse } from 'next/server'

export interface PlaceSuggestion {
  id: string
  label: string
  detail: string
  lat: number | null
  lng: number | null
}

interface NewPlacesAutocompleteResponse {
  suggestions?: Array<{
    placePrediction?: {
      placeId?: string
      text?: { text?: string }
      structuredFormat?: {
        mainText?: { text?: string }
        secondaryText?: { text?: string }
      }
    }
  }>
}

const AUTOCOMPLETE_FIELD_MASK = [
  'suggestions.placePrediction.placeId',
  'suggestions.placePrediction.text.text',
  'suggestions.placePrediction.structuredFormat.mainText.text',
  'suggestions.placePrediction.structuredFormat.secondaryText.text',
].join(',')

// Bias results toward Medellín metro area while still allowing any address in Colombia.
const MEDELLIN_LOCATION_BIAS = {
  circle: {
    center: {
      latitude: 6.2442,
      longitude: -75.5812,
    },
    radius: 50000.0,
  },
}

export async function GET(req: Request): Promise<NextResponse> {
  const { searchParams } = new URL(req.url)
  const query = (searchParams.get('q') || '').trim()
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

  const sessionToken = (searchParams.get('session_token') || '').trim()

  try {
    const requestBody: Record<string, unknown> = {
      input: query,
      languageCode: 'es',
      regionCode: 'CO',
      includedRegionCodes: ['CO'],
      locationBias: MEDELLIN_LOCATION_BIAS,
    }
    if (sessionToken) {
      requestBody.sessionToken = sessionToken
    }

    const res = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': AUTOCOMPLETE_FIELD_MASK,
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    })

    if (!res.ok) {
      const errorText = await res.text().catch(() => '')
      throw new Error(`Google Places API (New) responded ${res.status}: ${errorText}`)
    }

    const data = (await res.json()) as NewPlacesAutocompleteResponse
    const suggestions: PlaceSuggestion[] = (data.suggestions || [])
      .map((item) => item.placePrediction)
      .filter((p): p is NonNullable<typeof p> => Boolean(p?.placeId))
      .map((p) => {
        const fullText = p.text?.text || ''
        const mainText = p.structuredFormat?.mainText?.text || fullText
        const secondaryText = p.structuredFormat?.secondaryText?.text || fullText
        return {
          id: p.placeId!,
          label: mainText,
          detail: secondaryText,
          lat: null,
          lng: null,
        }
      })

    return NextResponse.json({ success: true, suggestions })
  } catch (err) {
    console.error('[Places Autocomplete] error:', err)
    return NextResponse.json({ error: 'Autocomplete failed' }, { status: 500 })
  }
}
