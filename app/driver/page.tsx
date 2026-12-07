'use client'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import Link from 'next/link'
import { useEventStream } from '@/lib/use-event-stream'
import { useToast } from '@/lib/admin/toast-context'
import DriverMap from '@/app/components/ui/driver-map'
import { useDriverContext, useDriverShell } from './driver-context'
import {
  ACTIVE_ASSIGNMENT_STATUSES,
  HISTORY_ASSIGNMENT_STATUSES,
  ONLINE_DRIVER_STATUSES,
  isOfferCancelled,
  isPendingOffer,
} from './driver-status'

interface DriverStats {
  total: number
  completed: number
  pending: number
  active: number
  earnings: number
  acceptanceRate: number
  commissionRate: number
  tripCompensation: number
}

interface Assignment {
  id: number
  order_id: number
  driver_id: number
  status: string
  vehicle_type: string | null
  pickup_date: string | null
  pickup_time: string | null
  observations: string | null
  created_at: string
  order_number: string | null
  booking_reference: string | null
  customer_name: string | null
  customer_phone: string | null
  customer_email: string | null
  package_name: string | null
  flight_number: string | null
  arrival_date: string | null
  arrival_time: string | null
  destination_address: string | null
  airline: string | null
  order_status: string | null
  order_dispatch_status: string | null
}

type Tab = 'pending' | 'active' | 'history'

const STATUS_STYLES: Record<string, { label: string; bg: string; fg: string; border: string }> = {
  pending: { label: 'Pendiente', bg: 'rgba(250, 204, 21, 0.15)', fg: '#d97706', border: 'rgba(250, 204, 21, 0.25)' },
  pending_acceptance: { label: 'Pendiente aceptación', bg: 'rgba(250, 204, 21, 0.15)', fg: '#d97706', border: 'rgba(250, 204, 21, 0.25)' },
  offered: { label: 'Ofrecido', bg: 'rgba(96, 165, 250, 0.15)', fg: '#3b82f6', border: 'rgba(96, 165, 250, 0.25)' },
  accepted: { label: 'Aceptado', bg: 'rgba(74, 222, 128, 0.15)', fg: '#22c55e', border: 'rgba(74, 222, 128, 0.25)' },
  confirmed: { label: 'Confirmado', bg: 'rgba(74, 222, 128, 0.15)', fg: '#22c55e', border: 'rgba(74, 222, 128, 0.25)' },
  confirmed_to_client: { label: 'Confirmada', bg: 'rgba(74, 222, 128, 0.15)', fg: '#22c55e', border: 'rgba(74, 222, 128, 0.25)' },
  en_route: { label: 'En camino', bg: 'rgba(96, 165, 250, 0.15)', fg: '#3b82f6', border: 'rgba(96, 165, 250, 0.25)' },
  in_progress: { label: 'En progreso', bg: 'rgba(74, 222, 128, 0.15)', fg: '#22c55e', border: 'rgba(74, 222, 128, 0.25)' },
  completed: { label: 'Completado', bg: 'rgba(16, 185, 129, 0.15)', fg: '#10b981', border: 'rgba(16, 185, 129, 0.25)' },
  cancelled: { label: 'Cancelado', bg: 'rgba(239, 68, 80, 0.15)', fg: '#ef4444', border: 'rgba(239, 68, 80, 0.25)' },
  expired: { label: 'Expirado', bg: 'rgba(239, 68, 80, 0.15)', fg: '#ef4444', border: 'rgba(239, 68, 80, 0.25)' },
  declined: { label: 'Rechazado', bg: 'rgba(239, 68, 80, 0.15)', fg: '#ef4444', border: 'rgba(239, 68, 80, 0.25)' },
}

const ACTIVE_STATUSES = ACTIVE_ASSIGNMENT_STATUSES
const HISTORY_STATUSES = HISTORY_ASSIGNMENT_STATUSES

export default function DriverPage() {
  const { driver, loading, error, isOnline, coords, gpsStatus, refresh, setStatus } = useDriverContext()
  const { openSidebar } = useDriverShell()
  const { showToast } = useToast()

  const [stats, setStats] = useState<DriverStats | null>(null)
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [saving, setSaving] = useState(false)
  const [activeTab, setActiveTab] = useState<Tab>('pending')
  const [actionLoading, setActionLoading] = useState<number | null>(null)
  const [editMode, setEditMode] = useState(false)
  const [togglingOnline, setTogglingOnline] = useState(false)
  const [panicConfirm, setPanicConfirm] = useState(false)
  const [panicSent, setPanicSent] = useState(false)
  const [confirmingOnline, setConfirmingOnline] = useState(false)
  const [destination, setDestination] = useState<{ lat: number; lng: number; label?: string } | null>(null)
  const panicTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [form, setForm] = useState({
    name: '', phone: '', email: '', vehicle: '', plate: '', category: 'standard',
    city: '', languages: 'Spanish', experience_level: 'Standard',
    license_number: '', license_expiry: '', bank_account: '',
    vip_compatible: false, photo_url: '',
  })

  // Keep the editable copy of the profile in sync with the shared context.
  useEffect(() => {
    if (!driver) return
    setForm({
      name: driver.name || '', phone: driver.phone || '', email: driver.email || '',
      vehicle: driver.vehicle || '', plate: driver.plate || '', category: driver.category || 'standard',
      city: driver.city || '', languages: driver.languages || 'Spanish',
      experience_level: driver.experience_level || 'Standard',
      license_number: driver.license_number || '', license_expiry: driver.license_expiry || '',
      bank_account: driver.bank_account || '', vip_compatible: !!driver.vip_compatible,
      photo_url: driver.photo_url || '',
    })
  }, [driver?.id, driver?.profile_complete])

  const fetchMetrics = useCallback(async () => {
    try {
      const res = await fetch('/api/driver/metrics')
      const data = await res.json()
      if (data.stats) setStats(data.stats)
    } catch { /* non-critical */ }
  }, [])

  const fetchAssignments = useCallback(async () => {
    if (!driver) return
    try {
      const res = await fetch(`/api/driver/my-assignments?driverId=${driver.id}`)
      // A failed request must not wipe the active trip or the pending offer:
      // keep the last known list and let the next poll recover.
      if (!res.ok) return
      const data = await res.json()
      if (Array.isArray(data.assignments)) setAssignments(data.assignments)
    } catch { /* non-critical */ }
  }, [driver?.id])

  // First load once the profile is available.
  useEffect(() => {
    if (!driver?.profile_complete) return
    fetchMetrics()
    fetchAssignments()
  }, [driver?.profile_complete, driver?.id, fetchMetrics, fetchAssignments])

  useEffect(() => {
    if (!driver?.profile_complete) return
    const interval = setInterval(fetchAssignments, 60000)
    return () => clearInterval(interval)
  }, [driver?.profile_complete, fetchAssignments])

  useEventStream({
    // Both families are emitted by the API: `/api/assignments/[id]/accept`
    // emits `assignments.*` and the driver action route emits `driver.*`.
    'driver.assignment_offered': () => { fetchAssignments() },
    'assignments.accepted': () => { fetchAssignments() },
    'assignments.declined': () => { fetchAssignments() },
    'driver.assignment_accepted': () => { fetchAssignments() },
    'driver.assignment_declined': () => { fetchAssignments() },
    'driver.en_route': () => { fetchAssignments() },
    'trip.pickedup': () => { fetchAssignments() },
    'driver.trip_completed': () => { fetchAssignments() },
    'driver.trip_cancelled': () => { fetchAssignments() },
  }, { pollMs: 20000 })

  const pendingOffer = useMemo(
    () => assignments.find(isPendingOffer) || null,
    [assignments],
  )
  const activeTrip = useMemo(
    () => assignments.find(a => ACTIVE_STATUSES.includes(a.status) && !isOfferCancelled(a)) || null,
    [assignments],
  )

  // A new trip re-arms the SOS button: the previous alert must not leave it
  // disabled for the rest of the session.
  useEffect(() => {
    setPanicSent(false)
    setPanicConfirm(false)
    if (panicTimerRef.current) {
      clearTimeout(panicTimerRef.current)
      panicTimerRef.current = null
    }
  }, [activeTrip?.id])

  // The panic confirmation timer must not outlive the page.
  useEffect(() => () => {
    if (panicTimerRef.current) clearTimeout(panicTimerRef.current)
  }, [])

  // Live GPS runs in the portal provider (driver-context) so it survives
  // navigation to /driver/assignments while the driver stays on shift.

  // Geocode the active trip destination so the map can show the drop-off pin.
  useEffect(() => {
    const address = activeTrip?.destination_address
    if (!address) {
      setDestination(null)
      return
    }
    let cancelled = false
    fetch(`/api/geocode?q=${encodeURIComponent(address)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (cancelled) return
        const first = Array.isArray(data) ? data[0] : null
        if (!first) {
          setDestination(null)
          return
        }
        const lat = parseFloat(first.lat)
        const lng = parseFloat(first.lon ?? first.lng)
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          setDestination(null)
          return
        }
        setDestination({ lat, lng, label: address })
      })
      .catch(() => { if (!cancelled) setDestination(null) })
    return () => { cancelled = true }
  }, [activeTrip?.destination_address])

  const handleToggleOnline = () => {
    setConfirmingOnline(true)
  }

  const confirmToggleOnline = async () => {
    setTogglingOnline(true)
    try {
      const nextOnline = !isOnline
      const nextStatus = nextOnline ? 'available' : 'inactive'
      const res = await fetch('/api/driver/status', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setConfirmingOnline(false)
        showToast(data.error || 'No se pudo actualizar tu estado')
        return
      }
      // The server owns the final status (it can force `inactive` when the
      // documents are not valid): mirror it instead of assuming.
      const data = await res.json().catch(() => ({}))
      const appliedStatus = typeof data?.status === 'string' ? data.status : nextStatus
      const appliedOnline = ONLINE_DRIVER_STATUSES.includes(appliedStatus)
      setStatus(appliedStatus)
      setConfirmingOnline(false)
      if (!appliedOnline) {
        // The provider stops the GPS watch and clears the shared location.
        showToast(
          nextOnline
            ? 'No pudimos conectarte: tu perfil tiene una restricción pendiente.'
            : 'Desconectado. No recibirás nuevas asignaciones.',
        )
      } else {
        showToast('Conectado. Estás disponible para recibir servicios.')
      }
    } catch {
      setConfirmingOnline(false)
      showToast('Error de red al actualizar tu estado')
    } finally {
      setTogglingOnline(false)
    }
  }

  /**
   * License expiry is compared as a local calendar date: `new Date('YYYY-MM-DD')`
   * is parsed as UTC midnight, which in Colombia (UTC-5) expired the license
   * from 19:00 the previous day.
   */
  const isLicenseExpired = Boolean(
    driver?.license_expiry && driver.license_expiry < new Date().toLocaleDateString('en-CA'),
  )

  const handlePanicTrigger = async () => {
    if (!panicConfirm) {
      setPanicConfirm(true)
      // A pending timer from another trip must not cancel this confirmation.
      if (panicTimerRef.current) clearTimeout(panicTimerRef.current)
      panicTimerRef.current = setTimeout(() => setPanicConfirm(false), 6000)
      return
    }
    if (panicTimerRef.current) {
      clearTimeout(panicTimerRef.current)
      panicTimerRef.current = null
    }
    try {
      const res = await fetch('/api/driver/panic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: activeTrip?.order_id || null,
          // Without a fix, send null instead of (0,0): the panic route would
          // store Null Island over the last real position of the driver.
          lat: coords?.lat ?? null,
          lng: coords?.lng ?? null,
          note: `Alerta SOS activada en viaje ${activeTrip?.booking_reference || ''}`,
        }),
      })
      if (res.ok) {
        setPanicSent(true)
        setPanicConfirm(false)
        showToast('Alerta SOS enviada. Nuestro equipo fue notificado.')
      } else {
        setPanicConfirm(false)
        showToast('No se pudo enviar la alerta SOS. Intentá de nuevo.')
      }
    } catch {
      setPanicConfirm(false)
      showToast('Error de red al enviar la alerta SOS')
    }
  }

  const handleAction = async (assignmentId: number, action: 'accept' | 'decline') => {
    setActionLoading(assignmentId)
    try {
      const endpoint = action === 'accept'
        ? `/api/assignments/${assignmentId}/accept`
        : `/api/assignments/${assignmentId}/decline`
      const res = await fetch(endpoint, { method: 'POST' })
      if (!res.ok) {
        showToast(action === 'accept' ? 'No se pudo aceptar el servicio' : 'No se pudo rechazar el servicio')
        return
      }
      await fetchAssignments()
      fetchMetrics()
    } catch {
      showToast('Error de red al procesar la asignación')
    } finally {
      setActionLoading(null)
    }
  }

  const filteredAssignments = assignments.filter(a => {
    if (!isOnline) return false
    if (activeTab === 'pending') return isPendingOffer(a)
    if (activeTab === 'active') return ACTIVE_STATUSES.includes(a.status)
    return HISTORY_STATUSES.includes(a.status)
  })

  const tabCounts = {
    pending: assignments.filter(isPendingOffer).length,
    active: assignments.filter(a => ACTIVE_STATUSES.includes(a.status)).length,
    history: assignments.filter(a => HISTORY_STATUSES.includes(a.status)).length,
  }

  const tabLabels: Record<Tab, string> = {
    pending: 'Pendientes',
    active: 'Activas',
    history: 'Historial',
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/driver/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        // Emergency contacts belong to operations (admin) and are not part of
        // this form: sending them empty would erase the admin's data.
        body: JSON.stringify({ ...form, vip_compatible: form.vip_compatible }),
      })
      if (res.ok) {
        await refresh()
        setEditMode(false)
        showToast('Perfil actualizado')
      } else {
        showToast('No se pudo guardar el perfil')
      }
    } catch {
      showToast('Error de red al guardar el perfil')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center bg-[var(--bg)]">
        <div className="w-8 h-8 rounded-full border-2 border-[var(--border)] border-t-[var(--accent-gold)] animate-spin" />
      </div>
    )
  }

  if (error && !driver) {
    const isNotFound = error === 'driver_not_found'
    return (
      <div style={{ padding: 24, background: 'var(--bg)' }}>
        <div style={{ maxWidth: 800, margin: '0 auto', textAlign: 'center', padding: '80px 0' }}>
          <div style={{ fontSize: 18, marginBottom: 16, color: isNotFound ? 'var(--warning)' : 'var(--danger)' }}>
            {isNotFound
              ? 'No se encontró tu perfil de conductor. Contacte al administrador para que te registre.'
              : error}
          </div>
          <button
            onClick={() => window.location.reload()}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 8,
              padding: '10px 20px', borderRadius: 8,
              background: 'var(--accent-gold)', color: 'var(--bg-dark)',
              border: 'none', fontSize: 14, fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Reintentar
          </button>
        </div>
      </div>
    )
  }

  if (!driver) return null

  const needsProfile = !driver.profile_complete || editMode

  if (needsProfile) {
    return (
      <div style={{ padding: 24, background: 'var(--bg)' }}>
        <div style={{
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: 12, padding: 24, maxWidth: 800, margin: '0 auto',
          boxShadow: 'var(--shadow-card)',
        }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--accent-gold)', marginBottom: 16 }}>
            {driver.profile_complete ? 'Editar Perfil' : 'Completa Tu Perfil'}
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 24 }}>
            Completa los datos de tu vehículo y licencia para comenzar a recibir asignaciones.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
            <Input label="Nombre completo *" value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} />
            <Input label="Teléfono" value={form.phone} onChange={v => setForm(f => ({ ...f, phone: v }))} />
            <Input label="Email" value={form.email} onChange={v => setForm(f => ({ ...f, email: v }))} type="email" />
            <Input label="Ciudad" value={form.city} onChange={v => setForm(f => ({ ...f, city: v }))} />
            <Input label="Vehículo *" value={form.vehicle} onChange={v => setForm(f => ({ ...f, vehicle: v }))} />
            <Input label="Placa *" value={form.plate} onChange={v => setForm(f => ({ ...f, plate: v }))} />
            <div>
              <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--fg-secondary)', display: 'block', marginBottom: 6 }}>Categoría</label>
              <select
                value={form.category}
                onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                style={{
                  width: '100%', padding: '10px 14px',
                  background: 'var(--bg)', border: '1px solid var(--border)',
                  borderRadius: 8, color: 'var(--fg)', fontSize: 13.5,
                  fontFamily: 'var(--font-sans)', outline: 'none', cursor: 'pointer',
                }}
              >
                <option value="standard">Estándar</option>
                <option value="premium">Premium</option>
                <option value="vip">VIP</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--fg-secondary)', display: 'block', marginBottom: 6 }}>Idiomas</label>
              <select
                value={form.languages}
                onChange={e => setForm(f => ({ ...f, languages: e.target.value }))}
                style={{
                  width: '100%', padding: '10px 14px',
                  background: 'var(--bg)', border: '1px solid var(--border)',
                  borderRadius: 8, color: 'var(--fg)', fontSize: 13.5,
                  fontFamily: 'var(--font-sans)', outline: 'none', cursor: 'pointer',
                }}
              >
                <option value="Spanish">Español</option>
                <option value="English">Inglés</option>
                <option value="Spanish, English">Español e Inglés</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--fg-secondary)', display: 'block', marginBottom: 6 }}>Experiencia</label>
              <select
                value={form.experience_level}
                onChange={e => setForm(f => ({ ...f, experience_level: e.target.value }))}
                style={{
                  width: '100%', padding: '10px 14px',
                  background: 'var(--bg)', border: '1px solid var(--border)',
                  borderRadius: 8, color: 'var(--fg)', fontSize: 13.5,
                  fontFamily: 'var(--font-sans)', outline: 'none', cursor: 'pointer',
                }}
              >
                <option value="Standard">Estándar</option>
                <option value="Experienced">Experimentado</option>
                <option value="Senior">Senior</option>
              </select>
            </div>
            <Input label="Número de licencia" value={form.license_number} onChange={v => setForm(f => ({ ...f, license_number: v }))} />
            <Input label="Vencimiento de licencia" value={form.license_expiry} onChange={v => setForm(f => ({ ...f, license_expiry: v }))} type="date" />
            <Input label="Cuenta bancaria" value={form.bank_account} onChange={v => setForm(f => ({ ...f, bank_account: v }))} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 24 }}>
              <input
                type="checkbox" id="vip" checked={form.vip_compatible}
                onChange={e => setForm(f => ({ ...f, vip_compatible: e.target.checked }))}
                style={{ width: 16, height: 16, accentColor: 'var(--accent-gold)', cursor: 'pointer' }}
              />
              <label htmlFor="vip" style={{ fontSize: 13, color: 'var(--fg-secondary)', cursor: 'pointer' }}>Compatible VIP</label>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 12, marginTop: 24 }}>
            <button
              onClick={handleSave}
              disabled={saving || !form.name || !form.vehicle || !form.plate}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 8,
                padding: '10px 20px', borderRadius: 8,
                background: 'var(--accent-gold)', color: 'var(--bg-dark)',
                border: 'none', fontSize: 14, fontWeight: 600,
                cursor: saving ? 'not-allowed' : 'pointer',
                opacity: saving ? 0.6 : 1,
              }}
            >
              {saving ? 'Guardando...' : driver.profile_complete ? 'Guardar Cambios' : 'Completar Perfil'}
            </button>
            {editMode && (
              <button
                onClick={() => setEditMode(false)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                  padding: '10px 20px', borderRadius: 8,
                  background: 'transparent', color: 'var(--fg)',
                  border: '1px solid var(--border)',
                  fontSize: 14, fontWeight: 500, cursor: 'pointer',
                }}
              >
                Cancelar
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const bottomSheet = isOnline && pendingOffer && !activeTrip ? (
    <div style={{
      position: 'absolute', left: 16, right: 16, bottom: 'calc(100px + env(safe-area-inset-bottom))', zIndex: 100,
      pointerEvents: 'auto',
      padding: 20, borderRadius: 16,
      background: 'rgba(17, 19, 24, 0.96)',
      border: '1px solid rgba(16, 185, 129, 0.5)',
      boxShadow: '0 12px 32px rgba(0,0,0,0.55)',
      color: '#fff',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{
          fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6,
          color: (pendingOffer.package_name || '').toLowerCase().includes('on-demand') ? '#10b981' : '#d4a84b',
        }}>
          {(pendingOffer.package_name || '').toLowerCase().includes('on-demand')
            ? '🚗 VIAJE ON-DEMAND'
            : '✈️ SERVICIO DE AEROPUERTO'}
        </span>
        <span style={{ fontSize: 11, color: '#9ca0b0' }}>
          {pendingOffer.booking_reference || `#${pendingOffer.order_id}`}
        </span>
      </div>
      <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>
        {pendingOffer.customer_name || 'Pasajero'} · {pendingOffer.package_name || 'Traslado'}
      </div>
      <div style={{ fontSize: 12.5, color: '#9ca0b0', marginBottom: 12, lineHeight: 1.45 }}>
        <div>📍 Destino: <strong style={{ color: '#f0f2f5' }}>{pendingOffer.destination_address || 'Aeropuerto JMC / Medellín'}</strong></div>
        {pendingOffer.observations && <div style={{ fontSize: 11.5, color: '#cbd5e1', marginTop: 2 }}>{pendingOffer.observations}</div>}
        {pendingOffer.flight_number && <div style={{ fontSize: 11.5, color: '#d4a84b', marginTop: 2 }}>✈️ Vuelo {pendingOffer.flight_number}</div>}
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        <button
          onClick={() => handleAction(pendingOffer.id, 'accept')}
          disabled={actionLoading === pendingOffer.id}
          style={{
            flex: 1, padding: '12px 16px', borderRadius: 12,
            border: 'none', background: '#10b981', color: '#0b0d14',
            fontWeight: 700, fontSize: 14, cursor: 'pointer',
            opacity: actionLoading === pendingOffer.id ? 0.6 : 1,
          }}
        >
          {actionLoading === pendingOffer.id ? 'Aceptando...' : 'Aceptar Servicio'}
        </button>
        <button
          onClick={() => handleAction(pendingOffer.id, 'decline')}
          disabled={actionLoading === pendingOffer.id}
          style={{
            padding: '12px 16px', borderRadius: 12,
            border: '1px solid rgba(239,68,80,0.5)',
            background: 'rgba(239,68,80,0.12)', color: '#ef4450',
            fontWeight: 600, fontSize: 13, cursor: 'pointer',
          }}
        >
          Rechazar
        </button>
      </div>
    </div>
  ) : activeTrip ? (
    <div style={{
      position: 'absolute', left: 16, right: 16, bottom: 'calc(100px + env(safe-area-inset-bottom))', zIndex: 100,
      pointerEvents: 'auto',
      padding: 20, borderRadius: 16,
      background: 'rgba(17, 19, 24, 0.96)',
      border: '1px solid rgba(59, 130, 246, 0.5)',
      boxShadow: '0 12px 32px rgba(0,0,0,0.55)',
      color: '#fff',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#60a5fa' }}>
          ● Viaje Activo ({activeTrip.status})
        </span>
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(activeTrip.destination_address || 'Medellín')}`}
          target="_blank" rel="noopener noreferrer"
          style={{ fontSize: 12, fontWeight: 600, color: '#10b981', textDecoration: 'none' }}
        >
          Navegar ↗
        </a>
      </div>
      <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 2 }}>
        {activeTrip.customer_name || 'Pasajero'} · {activeTrip.package_name || 'Servicio'}
      </div>
      <div style={{ fontSize: 12, color: '#9ca0b0', marginBottom: 12 }}>
        📍 {activeTrip.destination_address || 'Destino confirmado'}
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        <Link
          href="/driver/assignments"
          style={{
            flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
            height: 48, borderRadius: 12, background: '#3b82f6', color: '#fff',
            fontWeight: 700, fontSize: 14, textDecoration: 'none',
            cursor: 'pointer',
          }}
        >
          Gestionar Recorrido →
        </Link>
        <button
          onClick={handlePanicTrigger}
          disabled={panicSent}
          style={{
            padding: '0 16px', height: 48, borderRadius: 12,
            border: '2px solid #ef4450',
            background: panicSent ? '#7f1d1d' : panicConfirm ? '#ef4450' : 'rgba(239,68,80,0.18)',
            color: '#fff', fontWeight: 800, fontSize: 13,
            cursor: panicSent ? 'default' : 'pointer', whiteSpace: 'nowrap',
          }}
        >
          {panicSent ? 'SOS ENVIADO' : panicConfirm ? '¿CONFIRMAR SOS?' : '🚨 PÁNICO'}
        </button>
      </div>
    </div>
  ) : null

  // The bottom sheet owns the screen while a trip is being offered or served.
  const showAssignmentPanel = isOnline && !pendingOffer && !activeTrip

  return (
    <div style={{ position: 'absolute', inset: 0, background: 'var(--bg)', overflow: 'hidden' }}>
      {/* ── MAPA A PANTALLA COMPLETA ── */}
      <div style={{ position: 'absolute', inset: 0, zIndex: 0, background: 'var(--bg-secondary)' }}>
        <DriverMap position={coords} destination={destination} follow={isOnline} />
        {!coords && (
          <div style={{
            position: 'absolute', top: 96, left: 0, right: 0,
            display: 'flex', justifyContent: 'center', pointerEvents: 'none', zIndex: 5,
          }}>
            <div style={{
              padding: '8px 14px', borderRadius: 999,
              background: 'rgba(11, 13, 20, 0.85)', color: '#fff',
              fontSize: 12, fontWeight: 600, backdropFilter: 'blur(8px)',
            }}>
              {isOnline
                ? (gpsStatus || 'Obteniendo tu ubicación GPS…')
                : 'Conéctate para compartir tu ubicación'}
            </div>
          </div>
        )}
      </div>

      {/* ── HEADER SUPERIOR ── */}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0,
        zIndex: 60, padding: '16px 24px',
        display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
        pointerEvents: 'none',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, pointerEvents: 'auto' }}>
          <button
            onClick={openSidebar}
            className="driver-mobile-menu-btn"
            aria-label="Abrir menú"
            style={{
              display: 'none',
              width: 40, height: 40, borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(11, 13, 20, 0.8)', color: '#fff',
              alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', backdropFilter: 'blur(8px)',
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <div>
            <h1 style={{
              fontSize: 20, fontWeight: 700, color: '#fff', margin: 0,
              textShadow: '0 2px 4px rgba(0,0,0,0.5)',
            }}>
              {driver.name}
            </h1>
            <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)', margin: '2px 0 0', textShadow: '0 1px 3px rgba(0,0,0,0.5)' }}>
              {gpsStatus || (isOnline ? 'Conectado · Listo para servicios' : 'Desconectado')}
            </p>
          </div>
        </div>
        <div style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            padding: '8px 14px', borderRadius: 999,
            background: 'rgba(11, 13, 20, 0.85)',
            border: `1px solid ${isOnline ? 'rgba(16,185,129,0.5)' : 'rgba(255,255,255,0.12)'}`,
            color: '#fff', fontSize: 12.5, fontWeight: 600,
            backdropFilter: 'blur(8px)',
          }}>
            <span style={{
              width: 9, height: 9, borderRadius: '50%',
              background: isOnline ? '#10b981' : '#9ca3af',
              boxShadow: isOnline ? '0 0 10px #10b981' : 'none',
            }} />
            {isOnline ? 'EN LÍNEA' : 'DESCONECTADO'}
          </div>
          {stats && (
            <div style={{
              pointerEvents: 'auto',
              padding: '8px 14px', borderRadius: 999,
              background: 'rgba(11, 13, 20, 0.85)',
              border: '1px solid rgba(255,255,255,0.12)',
              color: '#4ade80', fontSize: 13, fontWeight: 700,
              backdropFilter: 'blur(8px)',
            }}>
              ${Number(stats.earnings || 0).toFixed(0)}
            </div>
          )}
        </div>
      </div>

      {/* ── BOTÓN FLOTANTE INICIAR / STOP ── */}
      <div style={{
        position: 'absolute', bottom: 'calc(24px + env(safe-area-inset-bottom))', left: '50%', transform: 'translateX(-50%)',
        zIndex: 90, pointerEvents: 'none',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
      }}>
        {isLicenseExpired && (
          <div style={{
            pointerEvents: 'auto',
            padding: '6px 14px', borderRadius: 8,
            background: 'rgba(239,68,80,0.92)', color: '#fff',
            fontSize: 12, fontWeight: 600,
          }}>
            Licencia vencida — actualiza tus documentos
          </div>
        )}
        <button
          onClick={handleToggleOnline}
          disabled={togglingOnline || (isLicenseExpired && !isOnline)}
          style={{
            pointerEvents: 'auto',
            minWidth: 168, padding: '16px 32px', borderRadius: 999,
            border: `2px solid ${isLicenseExpired && !isOnline ? '#646880' : isOnline ? '#ef4450' : '#10b981'}`,
            background: isLicenseExpired && !isOnline ? '#282b38' : isOnline ? '#ef4450' : '#10b981',
            color: isLicenseExpired && !isOnline ? '#9ca0b0' : isOnline ? '#fff' : '#0b0d14',
            fontSize: 16, fontWeight: 800, letterSpacing: 0.8,
            boxShadow: isLicenseExpired && !isOnline ? 'none' : isOnline ? '0 8px 28px rgba(239,68,80,0.45)' : '0 8px 28px rgba(16,185,129,0.45)',
            cursor: (togglingOnline || (isLicenseExpired && !isOnline)) ? 'not-allowed' : 'pointer',
            transition: 'transform 150ms ease',
          }}
        >
          {togglingOnline ? '...' : isOnline ? '■ STOP' : '▶ INICIAR'}
        </button>
        {isLicenseExpired && (
          <div style={{
            pointerEvents: 'auto',
            fontSize: 11, color: 'rgba(255,255,255,0.7)',
            marginTop: 4, textAlign: 'center',
          }}>
            Ve a Configuración para actualizar tu licencia
          </div>
        )}
      </div>

      {/* ── BOTTOM SHEET (viaje entrante o activo) ── */}
      {bottomSheet}

      {/* ── TABS Y LISTA DE ASIGNACIONES ── */}
      {showAssignmentPanel && (
        <>
          <div style={{
            position: 'absolute', bottom: 'calc(96px + env(safe-area-inset-bottom))', left: 0, right: 0,
            zIndex: 60, pointerEvents: 'auto',
            padding: '12px 24px',
            background: 'rgba(11, 13, 20, 0.4)',
            backdropFilter: 'blur(8px)',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            display: 'flex', justifyContent: 'center', gap: 8,
          }}>
            {(['pending', 'active', 'history'] as Tab[]).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                style={{
                  padding: '8px 16px', borderRadius: 10, fontSize: 12, fontWeight: 600,
                  background: activeTab === tab ? 'rgba(212, 168, 75, 0.15)' : 'transparent',
                  color: activeTab === tab ? 'var(--accent-gold)' : 'rgba(255,255,255,0.7)',
                  border: `1px solid ${activeTab === tab ? 'var(--accent-gold)' : 'rgba(255,255,255,0.2)'}`,
                  cursor: 'pointer', transition: 'all 200ms',
                }}
              >
                {tabLabels[tab]}
                <span style={{ marginLeft: 6, opacity: 0.6 }}>{tabCounts[tab]}</span>
              </button>
            ))}
          </div>

          <div style={{
            position: 'absolute', bottom: 'calc(152px + env(safe-area-inset-bottom))', left: 0, right: 0,
            zIndex: 70, pointerEvents: 'none',
            padding: '16px 24px', maxWidth: 500, margin: '0 auto',
            maxHeight: 'calc(100vh - 300px)', overflowY: 'auto',
          }}>
            <div style={{ pointerEvents: 'auto' }}>
              {filteredAssignments.length === 0 ? (
                <div style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center',
                  justifyContent: 'center', padding: '24px 20px', textAlign: 'center',
                  color: 'rgba(255,255,255,0.6)',
                  background: 'rgba(17, 19, 24, 0.75)', borderRadius: 12,
                  backdropFilter: 'blur(8px)',
                }}>
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ marginBottom: 10, opacity: 0.5 }}>
                    <rect x="1" y="3" width="15" height="13" rx="2" /><polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
                    <circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" />
                  </svg>
                  <p style={{ fontSize: 13, margin: 0 }}>
                    No hay {tabLabels[activeTab].toLowerCase()} por ahora
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {filteredAssignments.map(a => {
                    const statusInfo = STATUS_STYLES[a.status] || { label: a.status, bg: 'rgba(100,100,100,0.12)', fg: 'var(--ui-fg-secondary)', border: 'rgba(100,100,100,0.25)' }
                    return (
                      <div
                        key={a.id}
                        style={{
                          background: 'rgba(17, 19, 24, 0.9)', border: '1px solid rgba(255,255,255,0.1)',
                          borderRadius: 12, padding: 16,
                          color: '#fff', backdropFilter: 'blur(8px)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{
                              display: 'inline-block', padding: '3px 10px', borderRadius: 8,
                              fontSize: 10, fontWeight: 600,
                              background: statusInfo.bg, color: statusInfo.fg,
                              border: `1px solid ${statusInfo.border}`,
                            }}>
                              {statusInfo.label}
                            </span>
                            <span style={{ fontSize: 11, opacity: 0.6 }}>#{a.order_number || a.id}</span>
                          </div>
                          {['pending_acceptance', 'offered'].includes(a.status) && (
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                onClick={() => handleAction(a.id, 'accept')}
                                disabled={actionLoading === a.id}
                                style={{
                                  padding: '5px 12px', borderRadius: 6, fontSize: 12, fontWeight: 600,
                                  background: 'var(--ui-accent)', color: 'var(--ui-bg)', border: 'none',
                                  cursor: 'pointer', opacity: actionLoading === a.id ? 0.5 : 1,
                                }}
                              >
                                {actionLoading === a.id ? '...' : 'Aceptar'}
                              </button>
                              <button
                                onClick={() => handleAction(a.id, 'decline')}
                                disabled={actionLoading === a.id}
                                style={{
                                  padding: '5px 12px', borderRadius: 6, fontSize: 12, fontWeight: 600,
                                  background: 'rgba(248, 113, 113, 0.2)', color: '#ef4450',
                                  border: '1px solid rgba(248, 113, 113, 0.3)', cursor: 'pointer',
                                  opacity: actionLoading === a.id ? 0.5 : 1,
                                }}
                              >
                                Rechazar
                              </button>
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12, opacity: 0.9 }}>
                          {a.customer_name && <div><span style={{ color: 'rgba(255,255,255,0.5)' }}>Cliente:</span> {a.customer_name}</div>}
                          {a.customer_phone && <div><span style={{ color: 'rgba(255,255,255,0.5)' }}>Teléfono:</span> {a.customer_phone}</div>}
                          {a.flight_number && <div><span style={{ color: 'rgba(255,255,255,0.5)' }}>Vuelo:</span> {a.airline} {a.flight_number}</div>}
                          {a.arrival_date && <div><span style={{ color: 'rgba(255,255,255,0.5)' }}>Llegada:</span> {a.arrival_date} {a.arrival_time}</div>}
                          {a.destination_address && <div style={{ gridColumn: '1 / -1' }}><span style={{ color: 'rgba(255,255,255,0.5)' }}>Destino:</span> {a.destination_address}</div>}
                          {a.package_name && <div><span style={{ color: 'rgba(255,255,255,0.5)' }}>Paquete:</span> {a.package_name}</div>}
                        </div>
                        {a.observations && <div style={{ marginTop: 8, fontSize: 11, opacity: 0.6, fontStyle: 'italic' }}>Notas: {a.observations}</div>}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* ── MODAL CONECTAR / DESCONECTAR ── */}
      {confirmingOnline && (
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
          onClick={() => setConfirmingOnline(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={isOnline ? 'Desconectarse como conductor' : 'Conectarse como conductor'}
            style={{
              background: 'var(--surface)', border: '1px solid var(--border)',
              borderRadius: 12, padding: 24, maxWidth: 420, width: '90%',
              boxShadow: 'var(--shadow-elevated)',
              display: 'flex', flexDirection: 'column', gap: 16,
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--fg)', margin: 0 }}>
                {isOnline ? 'Desconectarse como conductor' : 'Conectarse como conductor'}
              </h2>
              <button
                onClick={() => setConfirmingOnline(false)}
                aria-label="Cerrar"
                style={{ background: 'none', border: 'none', color: 'var(--fg-muted)', cursor: 'pointer', padding: 4 }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <p style={{ fontSize: 13, color: 'var(--fg-muted)', margin: 0, lineHeight: 1.5 }}>
              {isOnline
                ? '¿Estás seguro de que quieres desconectarte? No recibirás nuevas asignaciones mientras estés desconectado.'
                : '¿Estás seguro de que quieres conectarte como conductor? Recibirás solicitudes y compartirás tu ubicación en tiempo real mientras estés conectado.'}
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={confirmToggleOnline}
                disabled={togglingOnline}
                style={{
                  flex: 1, padding: '10px 16px', borderRadius: 8,
                  background: 'var(--accent-gold)', color: 'var(--bg-dark)',
                  border: 'none', fontSize: 14, fontWeight: 700,
                  cursor: togglingOnline ? 'not-allowed' : 'pointer',
                  opacity: togglingOnline ? 0.6 : 1,
                }}
              >
                {togglingOnline ? 'Procesando...' : isOnline ? 'Sí, desconectarme' : 'Sí, conectarme'}
              </button>
              <button
                onClick={() => setConfirmingOnline(false)}
                style={{
                  flex: 1, padding: '10px 16px', borderRadius: 8,
                  background: 'transparent', color: 'var(--fg)',
                  border: '1px solid var(--border)', fontSize: 14, fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Input({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  const [focused, setFocused] = useState(false)
  return (
    <div>
      <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--fg-secondary)', display: 'block', marginBottom: 6 }}>{label}</label>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          width: '100%', padding: '10px 14px',
          background: 'var(--bg)',
          border: `1px solid ${focused ? 'var(--accent-gold)' : 'var(--border)'}`,
          borderRadius: 8, color: 'var(--fg)',
          fontFamily: 'var(--font-sans)', fontSize: 13.5,
          outline: 'none',
          transition: 'all 200ms cubic-bezier(0.4, 0, 0.2, 1)',
          boxShadow: focused ? '0 0 0 3px rgba(212, 168, 75, 0.12)' : 'none',
        }}
      />
    </div>
  )
}
