import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DriverProvider, DriverShellProvider } from '../driver-context'
import DriverPage from '../page'
import { DriverToasts } from '../layout'
import { ToastProvider } from '@/lib/admin/toast-context'

vi.mock('leaflet', () => {
  const marker = {
    addTo: vi.fn(() => marker),
    setLatLng: vi.fn(),
    bindTooltip: vi.fn(),
    setTooltipContent: vi.fn(),
  }
  const map = {
    remove: vi.fn(),
    invalidateSize: vi.fn(),
    getCenter: vi.fn(() => ({ lat: 0, lng: 0 })),
    getZoom: vi.fn(() => 13),
    setView: vi.fn(),
    removeLayer: vi.fn(),
  }
  return {
    map: vi.fn(() => map),
    tileLayer: vi.fn(() => ({ addTo: vi.fn(() => map) })),
    divIcon: vi.fn(() => ({ html: '' })),
    marker: vi.fn(() => marker),
  }
})

interface DriverFixture {
  id: number
  name: string
  phone: string | null
  email: string | null
  vehicle: string
  plate: string
  category: string
  status: string
  rating: number
  languages: string | null
  experience_level: string | null
  photo_url: string | null
  commission_rate: number | null
  profile_complete: number
  license_number: string | null
  license_expiry: string | null
  bank_account: string | null
  city: string | null
  vip_compatible: number
}

const BASE_DRIVER: DriverFixture = {
  id: 7,
  name: 'Ana Torres',
  phone: null,
  email: null,
  vehicle: 'Toyota Corolla',
  plate: 'ABC123',
  category: 'standard',
  status: 'inactive',
  rating: 5,
  languages: 'Spanish',
  experience_level: 'Standard',
  photo_url: null,
  commission_rate: null,
  profile_complete: 1,
  license_number: 'LIC-1',
  license_expiry: null,
  bank_account: null,
  city: 'Medellín',
  vip_compatible: 0,
}

function jsonResponse(body: unknown, init?: { ok?: boolean; status?: number }) {
  return {
    ok: init?.ok ?? true,
    status: init?.status ?? 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response
}

/** Renders the real toast viewport of the driver portal. */
function renderDashboard() {
  return render(
    <DriverProvider>
      <DriverShellProvider>
        <ToastProvider>
          <DriverToasts />
          <DriverPage />
        </ToastProvider>
      </DriverShellProvider>
    </DriverProvider>,
  )
}

const ACTIVE_TRIP = {
  id: 9,
  order_id: 4,
  driver_id: 7,
  status: 'in_progress',
  vehicle_type: 'standard',
  pickup_date: '2026-12-01',
  pickup_time: '10:30',
  observations: null,
  created_at: '2026-11-30T10:00:00Z',
  order_number: 'ORD-004',
  booking_reference: 'BK-9',
  customer_name: 'Luis Pérez',
  customer_phone: '+57 300 000 0000',
  customer_email: 'luis@example.com',
  package_name: 'Premium SUV',
  flight_number: 'AV123',
  arrival_date: '2026-12-01',
  arrival_time: '09:45',
  destination_address: 'Hotelcentration, Medellín',
  airline: 'Avianca',
  order_status: 'confirmed',
  order_dispatch_status: 'in_progress',
}

const PENDING_OFFER = {
  ...ACTIVE_TRIP,
  id: 10,
  order_id: 5,
  status: 'offered',
  customer_name: 'María Gómez',
  order_number: 'ORD-005',
  booking_reference: 'BK-10',
}

describe('driver dashboard', () => {
  let fetchMock: ReturnType<typeof vi.fn>
  let currentDriver: DriverFixture
  let assignmentsResponse: { assignments: unknown[] } | null
  let assignmentsFailAfterFirst: boolean
  let listCallCount: number
  let panicOk: boolean
  let watchPosition: ReturnType<typeof vi.fn>
  let clearWatch: ReturnType<typeof vi.fn>
  let watchCallbacks: {
    onSuccess?: (position: GeolocationPosition) => void
    onError?: (error: GeolocationPositionError) => void
  }

  beforeEach(() => {
    currentDriver = { ...BASE_DRIVER }
    assignmentsResponse = { assignments: [] }
    assignmentsFailAfterFirst = false
    listCallCount = 0
    panicOk = true
    watchCallbacks = {}
    watchPosition = vi.fn((onSuccess?: any, onError?: any) => {
      watchCallbacks = { onSuccess, onError }
      return 42
    })
    clearWatch = vi.fn()
    Object.defineProperty(navigator, 'geolocation', {
      value: { watchPosition, clearWatch },
      configurable: true,
    })
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : (input as Request).url

      if (url.includes('/api/driver/ensure')) return jsonResponse({ driver: currentDriver })
      if (url.includes('/api/driver/metrics')) {
        return jsonResponse({
          stats: {
            total: 0, completed: 0, pending: 0, active: 0,
            earnings: 0, acceptanceRate: 0, commissionRate: 0, tripCompensation: 0,
          },
        })
      }
      if (url.includes('/api/driver/my-assignments')) {
        listCallCount += 1
        if (assignmentsFailAfterFirst && listCallCount > 1) {
          return jsonResponse({ error: 'rate limited' }, { ok: false, status: 429 })
        }
        return jsonResponse(assignmentsResponse)
      }
      if (url.includes('/api/realtime/events')) return jsonResponse({ events: [], cursor: 0 })
      if (url.includes('/api/driver/panic')) {
        return jsonResponse(
          panicOk ? { success: true } : { error: 'boom' },
          panicOk ? undefined : { ok: false, status: 500 },
        )
      }
      if (url.includes('/api/driver/status')) {
        // The route echoes the applied status.
        const body = init?.body ? JSON.parse(String(init.body)) : {}
        return jsonResponse({ success: true, status: body.status })
      }
      return jsonResponse({})
    })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('renders the fullscreen map and the floating INICIAR button when disconnected', async () => {
    renderDashboard()

    expect(await screen.findByLabelText('Mapa del conductor')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /INICIAR/ })).toBeInTheDocument()
    expect(screen.getByText('DESCONECTADO')).toBeInTheDocument()
  })

  it('confirms before connecting and then sends status=available', async () => {
    const user = userEvent.setup()
    renderDashboard()

    await user.click(await screen.findByRole('button', { name: /INICIAR/ }))

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-label', 'Conectarse como conductor')
    expect(screen.getByText(/comenzarás a recibir solicitudes|recibirás solicitudes/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sí, conectarme' }))

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([input, init]) =>
        String(input instanceof Request ? input.url : input).includes('/api/driver/status') &&
        (init as RequestInit | undefined)?.method === 'PUT',
      )
      expect(call).toBeDefined()
      expect(JSON.parse(String((call![1] as RequestInit).body))).toEqual({ status: 'available' })
    })

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /STOP/ })).toBeInTheDocument()
    })
  })

  it('confirms before disconnecting and then sends status=inactive', async () => {
    currentDriver = { ...BASE_DRIVER, status: 'available' }
    const user = userEvent.setup()
    renderDashboard()

    await user.click(await screen.findByRole('button', { name: /STOP/ }))

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-label', 'Desconectarse como conductor')

    await user.click(screen.getByRole('button', { name: 'Sí, desconectarme' }))

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([input, init]) =>
        String(input instanceof Request ? input.url : input).includes('/api/driver/status') &&
        (init as RequestInit | undefined)?.method === 'PUT',
      )
      expect(call).toBeDefined()
      expect(JSON.parse(String((call![1] as RequestInit).body))).toEqual({ status: 'inactive' })
    })
  })

  it('hides the assignments panel while the driver is disconnected', async () => {
    renderDashboard()

    await screen.findByLabelText('Mapa del conductor')
    expect(screen.queryByRole('button', { name: /Pendientes/ })).not.toBeInTheDocument()
  })

  it('shows the assignments panel while the driver is connected', async () => {
    currentDriver = { ...BASE_DRIVER, status: 'available' }
    renderDashboard()

    await screen.findByLabelText('Mapa del conductor')
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Pendientes/ })).toBeInTheDocument()
    })
  })

  it('watches the GPS while connected and clears the watch when the driver stops', async () => {
    currentDriver = { ...BASE_DRIVER, status: 'available' }
    const user = userEvent.setup()
    renderDashboard()

    await waitFor(() => {
      expect(watchPosition).toHaveBeenCalled()
    })

    await user.click(await screen.findByRole('button', { name: /STOP/ }))
    await user.click(screen.getByRole('button', { name: 'Sí, desconectarme' }))

    await waitFor(() => {
      expect(clearWatch).toHaveBeenCalledWith(42)
    })
    const deleteCall = fetchMock.mock.calls.find(([input, init]) =>
      String(input instanceof Request ? input.url : input).includes('/api/driver/location') &&
      (init as RequestInit | undefined)?.method === 'DELETE',
    )
    expect(deleteCall).toBeDefined()
  })

  it('keeps the assignments list when a refresh fails', async () => {
    currentDriver = { ...BASE_DRIVER, status: 'available' }
    assignmentsResponse = { assignments: [PENDING_OFFER] }
    assignmentsFailAfterFirst = true

    const user = userEvent.setup()
    renderDashboard()

    await user.click(await screen.findByRole('button', { name: /Aceptar Servicio/i }))

    // The follow-up refresh fails: the offer must survive instead of
    // vanishing from the bottom sheet.
    await waitFor(() => {
      expect(listCallCount).toBeGreaterThan(1)
    })
    expect(screen.getByRole('button', { name: /Aceptar Servicio/i })).toBeInTheDocument()
  })

  it('allows the driver to disconnect even when the license is expired', async () => {
    currentDriver = { ...BASE_DRIVER, status: 'available', license_expiry: '2020-01-01' }
    renderDashboard()

    await screen.findByLabelText('Mapa del conductor')
    expect(screen.getByRole('button', { name: /STOP/ })).not.toBeDisabled()
  })

  it('blocks connecting when the license is expired', async () => {
    currentDriver = { ...BASE_DRIVER, license_expiry: '2020-01-01' }
    renderDashboard()

    await screen.findByLabelText('Mapa del conductor')
    expect(screen.getByRole('button', { name: /INICIAR/ })).toBeDisabled()
  })

  it('warns the driver when the SOS request fails', async () => {
    currentDriver = { ...BASE_DRIVER, status: 'available' }
    assignmentsResponse = { assignments: [ACTIVE_TRIP] }
    panicOk = false
    const user = userEvent.setup()
    renderDashboard()

    const panicButton = await screen.findByRole('button', { name: /PÁNICO/i })
    await user.click(panicButton)
    await user.click(screen.getByRole('button', { name: /CONFIRMAR SOS/i }))

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/No se pudo enviar la alerta SOS/i)
    })
  })

  it('publishes the GPS position while the driver is on shift', async () => {
    currentDriver = { ...BASE_DRIVER, status: 'available' }
    renderDashboard()

    await waitFor(() => {
      expect(watchPosition).toHaveBeenCalled()
    })

    act(() => {
      watchCallbacks.onSuccess?.({
        coords: { latitude: 6.2088, longitude: -75.567, heading: 90, speed: 12, accuracy: 5 },
      } as unknown as GeolocationPosition)
    })

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([input, init]) =>
        String(input instanceof Request ? input.url : input).includes('/api/driver/location') &&
        (init as RequestInit | undefined)?.method === 'POST',
      )
      expect(call).toBeDefined()
      const body = JSON.parse(String((call![1] as RequestInit).body))
      expect(body.lat).toBeCloseTo(6.2088)
      expect(body.lng).toBeCloseTo(-75.567)
    })
  })

  it('tells the driver when the location permission is denied', async () => {
    currentDriver = { ...BASE_DRIVER, status: 'available' }
    renderDashboard()

    await waitFor(() => {
      expect(watchPosition).toHaveBeenCalled()
    })

    act(() => {
      watchCallbacks.onError?.({ code: 1 } as GeolocationPositionError)
    })

    await waitFor(() => {
      // Shown in the header subtitle and in the map banner.
      expect(screen.getAllByText('Permiso de ubicación denegado').length).toBeGreaterThan(0)
    })
  })
})
