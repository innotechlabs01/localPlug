import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/places/autocomplete/route'

function request(query: string, sessionToken?: string) {
  const params = new URLSearchParams({ q: query })
  if (sessionToken) params.set('session_token', sessionToken)
  return new Request(`http://localhost:3000/api/places/autocomplete?${params.toString()}`)
}

function placesNewResponse() {
  return {
    ok: true,
    json: async () => ({
      suggestions: [
        {
          placePrediction: {
            placeId: 'ChIJVf7Pb6kpRI4R2NFITwL29WE',
            text: {
              text: 'Provenza, Carrera 35, El Poblado, Medellín, Antioquia, Colombia',
            },
            structuredFormat: {
              mainText: { text: 'Provenza' },
              secondaryText: { text: 'Carrera 35, El Poblado, Medellín, Antioquia, Colombia' },
            },
          },
        },
      ],
    }),
  }
}

describe('GET /api/places/autocomplete', () => {
  const fetchMock = vi.fn()
  const originalKey = process.env.GOOGLE_MAPS_API_KEY

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.GOOGLE_MAPS_API_KEY = 'test-google-key'
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.GOOGLE_MAPS_API_KEY
    } else {
      process.env.GOOGLE_MAPS_API_KEY = originalKey
    }
  })

  it('rejects queries shorter than three characters', async () => {
    const res = await GET(request('Pr'))
    expect(res.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns 500 when GOOGLE_MAPS_API_KEY is missing', async () => {
    delete process.env.GOOGLE_MAPS_API_KEY
    const res = await GET(request('Provenza'))
    expect(res.status).toBe(500)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('calls Google Places API (New) with session token and returns mapped suggestions', async () => {
    fetchMock.mockResolvedValue(placesNewResponse())

    const res = await GET(request('Provenza', 'session-123'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({
      success: true,
      suggestions: [
        {
          id: 'ChIJVf7Pb6kpRI4R2NFITwL29WE',
          label: 'Provenza',
          detail: 'Carrera 35, El Poblado, Medellín, Antioquia, Colombia',
          lat: null,
          lng: null,
        },
      ],
    })

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('https://places.googleapis.com/v1/places:autocomplete')
    expect(options.method).toBe('POST')
    expect(options.headers['X-Goog-Api-Key']).toBe('test-google-key')
    expect(options.headers['X-Goog-FieldMask']).toContain('suggestions.placePrediction.placeId')
    const sentBody = JSON.parse(options.body)
    expect(sentBody).toMatchObject({
      input: 'Provenza',
      languageCode: 'es',
      regionCode: 'CO',
      includedRegionCodes: ['CO'],
      sessionToken: 'session-123',
    })
  })

  it('returns 500 when the upstream Places API fails', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => 'PERMISSION_DENIED',
    })

    const res = await GET(request('Laureles'))
    expect(res.status).toBe(500)
  })

  it('returns an empty list when nothing matches', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
    const res = await GET(request('Calle Inexistente 98765'))
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toMatchObject({ success: true, suggestions: [] })
  })
})
