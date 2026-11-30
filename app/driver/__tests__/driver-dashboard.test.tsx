import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DriverProvider, DriverShellProvider } from '../driver-context'
import DriverPage from '../page'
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

const BASE_DRIVER = {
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

function jsonResponse(body: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response
}

function renderDashboard() {
  return render(
    <DriverProvider>
      <DriverShellProvider>
        <ToastProvider>
          <DriverPage />
        </ToastProvider>
      </DriverShellProvider>
    </DriverProvider>,
  )
}

describe('driver dashboard', () => {
  let fetchMock: ReturnType<typeof vi.fn>
  let currentDriver: typeof BASE_DRIVER

  beforeEach(() => {
    currentDriver = { ...BASE_DRIVER }
    fetchMock = vi.fn(async (input: RequestInfo | URL) => {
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
      if (url.includes('/api/driver/my-assignments')) return jsonResponse({ assignments: [] })
      if (url.includes('/api/realtime/events')) return jsonResponse({ events: [], cursor: 0 })
      if (url.includes('/api/driver/status')) return jsonResponse({ success: true, status: 'available' })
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
})
