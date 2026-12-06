import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DriverProvider } from '../driver-context'
import DriverAssignmentsPage from '../assignments/page'
import { ToastProvider } from '@/lib/admin/toast-context'

const BASE_DRIVER = {
  id: 7,
  name: 'Ana Torres',
  phone: null,
  email: null,
  vehicle: 'Toyota Corolla',
  plate: 'ABC123',
  category: 'standard',
  status: 'available',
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

const ACTIVE_TRIP = {
  id: 9,
  order_id: 4,
  status: 'in_progress',
  pickup_date: '2026-12-01',
  pickup_time: '10:30',
  observations: 'Pasajero con dos maletas',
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
  airport_parking: 1,
}

function jsonResponse(body: unknown, init?: { ok?: boolean; status?: number }) {
  return {
    ok: init?.ok ?? true,
    status: init?.status ?? 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response
}

function renderAssignments() {
  return render(
    <DriverProvider>
      <ToastProvider>
        <DriverAssignmentsPage />
      </ToastProvider>
    </DriverProvider>,
  )
}

describe('driver assignments', () => {
  let fetchMock: ReturnType<typeof vi.fn>
  let actionResponse: { ok: boolean; status: number }

  beforeEach(() => {
    actionResponse = { ok: true, status: 200 }
    fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : (input as Request).url

      if (url.includes('/api/driver/ensure')) return jsonResponse({ driver: BASE_DRIVER })
      if (url.includes('/api/driver/my-assignments')) return jsonResponse({ assignments: [ACTIVE_TRIP] })
      if (url.includes('/api/realtime/events')) return jsonResponse({ events: [], cursor: 0 })
      if (url.includes('/api/driver/assignments/9/action')) {
        return jsonResponse(
          actionResponse.ok ? { success: true } : { error: 'No se pudo completar el viaje' },
          actionResponse,
        )
      }
      if (url.includes('/api/driver/parking-proof/upload')) {
        return jsonResponse({ url: 'https://blob.example.com/proof.jpg' })
      }
      return jsonResponse({})
    })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('renders the active trip with its details', async () => {
    renderAssignments()

    expect(await screen.findByText('Luis Pérez')).toBeInTheDocument()
    expect(screen.getByText('Hotelcentration, Medellín')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Finalizar viaje/i })).toBeInTheDocument()
  })

  it('opens the completion dialog when the driver taps "Finalizar viaje"', async () => {
    const user = userEvent.setup()
    renderAssignments()

    await user.click(await screen.findByRole('button', { name: /Finalizar viaje/i }))

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-label', 'Finalizar viaje')
    expect(screen.getByText('¿El pasajero quedó en el parqueadero del aeropuerto?')).toBeInTheDocument()
  })

  it('requires the parking photo when the passenger stayed in the parking lot', async () => {
    const user = userEvent.setup()
    renderAssignments()

    await user.click(await screen.findByRole('button', { name: /Finalizar viaje/i }))
    await user.click(screen.getByRole('button', { name: /Sí, quedó en el parqueadero/i }))
    await user.click(screen.getByRole('button', { name: /Confirmar finalización/i }))

    expect(await screen.findByText(/Debe cargar la foto del parqueadero/i)).toBeInTheDocument()
    const completed = fetchMock.mock.calls.filter(([input]) =>
      String(input instanceof Request ? input.url : input).includes('/api/driver/assignments/9/action'),
    )
    expect(completed).toHaveLength(0)
  })

  it('completes the trip with airport_parking=false when the passenger was dropped elsewhere', async () => {
    const user = userEvent.setup()
    renderAssignments()

    await user.click(await screen.findByRole('button', { name: /Finalizar viaje/i }))
    await user.click(screen.getByRole('button', { name: /No, lo dejé en el destino/i }))
    await user.click(screen.getByRole('button', { name: /Confirmar finalización/i }))

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([input]) =>
        String(input instanceof Request ? input.url : input).includes('/api/driver/assignments/9/action'),
      )
      expect(call).toBeDefined()
      const body = JSON.parse(String((call![1] as RequestInit).body))
      expect(body.action).toBe('complete')
      expect(body.metadata).toEqual({ airport_parking: false, parking_proof_url: null })
    })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('keeps the dialog open when the completion request fails', async () => {
    actionResponse = { ok: false, status: 500 }
    const user = userEvent.setup()
    renderAssignments()

    await user.click(await screen.findByRole('button', { name: /Finalizar viaje/i }))
    await user.click(screen.getByRole('button', { name: /No, lo dejé en el destino/i }))
    await user.click(screen.getByRole('button', { name: /Confirmar finalización/i }))

    expect(await screen.findByText(/No se pudo completar el viaje/i)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('blocks accepting an offer while the driver is disconnected', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : (input as Request).url
      if (url.includes('/api/driver/ensure')) {
        return jsonResponse({ driver: { ...BASE_DRIVER, status: 'inactive' } })
      }
      if (url.includes('/api/driver/my-assignments')) {
        return jsonResponse({ assignments: [{ ...ACTIVE_TRIP, id: 11, status: 'offered' }] })
      }
      if (url.includes('/api/realtime/events')) return jsonResponse({ events: [], cursor: 0 })
      return jsonResponse({})
    })

    renderAssignments()

    const acceptButton = await screen.findByRole('button', { name: 'Aceptar' })
    expect(acceptButton).toBeDisabled()
  })

  it('uploads the parking photo and completes the trip with the evidence', async () => {
    const user = userEvent.setup()
    renderAssignments()

    await user.click(await screen.findByRole('button', { name: /Finalizar viaje/i }))
    await user.click(screen.getByRole('button', { name: /Sí, quedó en el parqueadero/i }))

    const file = new File(['parking'], 'parqueadero.jpg', { type: 'image/jpeg' })
    await user.upload(screen.getByLabelText('Foto del parqueadero'), file)
    await user.click(screen.getByRole('button', { name: /Confirmar finalización/i }))

    await waitFor(() => {
      const upload = fetchMock.mock.calls.find(([input]) =>
        String(input instanceof Request ? input.url : input).includes('/api/driver/parking-proof/upload'),
      )
      expect(upload).toBeDefined()
    })

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([input]) =>
        String(input instanceof Request ? input.url : input).includes('/api/driver/assignments/9/action'),
      )
      expect(call).toBeDefined()
      const body = JSON.parse(String((call![1] as RequestInit).body))
      expect(body.action).toBe('complete')
      expect(body.metadata).toEqual({
        airport_parking: true,
        parking_proof_url: 'https://blob.example.com/proof.jpg',
      })
    })
  })

  it('does not attach a parking photo when the passenger was dropped elsewhere', async () => {
    const user = userEvent.setup()
    renderAssignments()

    await user.click(await screen.findByRole('button', { name: /Finalizar viaje/i }))
    await user.click(screen.getByRole('button', { name: /Sí, quedó en el parqueadero/i }))
    const file = new File(['parking'], 'parqueadero.jpg', { type: 'image/jpeg' })
    await user.upload(screen.getByLabelText('Foto del parqueadero'), file)

    // The driver changes the answer after a failed attempt: the evidence
    // uploaded for "yes" must not be attached to a "no" answer.
    await user.click(screen.getByRole('button', { name: /No, lo dejé en el destino/i }))
    await user.click(screen.getByRole('button', { name: /Confirmar finalización/i }))

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([input]) =>
        String(input instanceof Request ? input.url : input).includes('/api/driver/assignments/9/action'),
      )
      expect(call).toBeDefined()
      const body = JSON.parse(String((call![1] as RequestInit).body))
      expect(body.metadata).toEqual({ airport_parking: false, parking_proof_url: null })
    })
  })
})
