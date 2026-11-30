import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/places/details/route'

function request(placeId?: string, sessionToken?: string) {
  const params = new URLSearchParams()
  if (placeId) params.set('place_id', placeId)
  if (sessionToken) params.set('session_token', sessionToken)
  return new Request(`http://localhost:3000/api/places/details?${params.toString()}`)
}

describe('GET /api/places/details', () => {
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

  it('rejects requests without place_id', async () => {
    const res = await GET(request())
    expect(res.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('calls Google Places Details API (New) using only Essentials fields', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 'ChIJVf7Pb6kpRI4R2NFITwL29WE',
        formattedAddress: 'Cra. 35 #7-33, El Poblado, Medellín, Antioquia, Colombia',
        location: { latitude: 6.2084716, longitude: -75.5657768 },
      }),
    })

    const res = await GET(request('ChIJVf7Pb6kpRI4R2NFITwL29WE', 'session-123'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({
      success: true,
      place_id: 'ChIJVf7Pb6kpRI4R2NFITwL29WE',
      name: 'Cra. 35 #7-33, El Poblado, Medellín, Antioquia, Colombia',
      formatted_address: 'Cra. 35 #7-33, El Poblado, Medellín, Antioquia, Colombia',
      lat: 6.2084716,
      lng: -75.5657768,
    })

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe(
      'https://places.googleapis.com/v1/places/ChIJVf7Pb6kpRI4R2NFITwL29WE?languageCode=es&sessionToken=session-123',
    )
    expect(options.headers['X-Goog-Api-Key']).toBe('test-google-key')
    // Must stay strictly in Essentials SKU (no displayName) for 10,000 free/month.
    expect(options.headers['X-Goog-FieldMask']).toBe('id,formattedAddress,location')
  })

  it('returns 500 when the upstream Places Details API fails', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => 'PERMISSION_DENIED',
    })

    const res = await GET(request('ChIJVf7Pb6kpRI4R2NFITwL29WE'))
    expect(res.status).toBe(500)
  })
})
