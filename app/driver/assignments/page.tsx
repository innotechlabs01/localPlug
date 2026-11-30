'use client'

import { useState, useEffect, useCallback } from 'react'
import { useEventStream } from '@/lib/use-event-stream'
import { useToast } from '@/lib/admin/toast-context'
import { useDriverContext } from '../driver-context'

interface Assignment {
  id: number
  order_id: number
  status: string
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
  airport_parking: number | null
}

interface AssignmentCardProps {
  assignment: Assignment
  statusInfo: { label: string; bg: string; fg: string; border: string }
  canAccept: boolean
  actionLoading: number | null
  handleDriverAction: (id: number, action: 'accept' | 'decline' | 'en_route' | 'pickedup' | 'complete' | 'cancel', reason?: string, metadata?: Record<string, unknown>) => void
}

const STATUS_STYLES: Record<string, { label: string; bg: string; fg: string; border: string }> = {
  pending: { label: 'Pendiente', bg: 'rgba(250, 204, 21, 0.15)', fg: '#d97706', border: 'rgba(250, 204, 21, 0.25)' },
  pending_acceptance: { label: 'Esperando aceptación', bg: 'rgba(250, 204, 21, 0.15)', fg: '#d97706', border: 'rgba(250, 204, 21, 0.25)' },
  offered: { label: 'Ofrecida', bg: 'rgba(96, 165, 250, 0.15)', fg: '#3b82f6', border: 'rgba(96, 165, 250, 0.25)' },
  accepted: { label: 'Aceptada', bg: 'rgba(74, 222, 128, 0.15)', fg: '#22c55e', border: 'rgba(74, 222, 128, 0.25)' },
  confirmed_to_client: { label: 'Confirmada', bg: 'rgba(74, 222, 128, 0.15)', fg: '#22c55e', border: 'rgba(74, 222, 128, 0.25)' },
  en_route: { label: 'En camino', bg: 'rgba(96, 165, 250, 0.15)', fg: '#3b82f6', border: 'rgba(96, 165, 250, 0.25)' },
  in_progress: { label: 'Pasajero a bordo', bg: 'rgba(74, 222, 128, 0.15)', fg: '#22c55e', border: 'rgba(74, 222, 128, 0.25)' },
  completed: { label: 'Completada', bg: 'rgba(16, 185, 129, 0.15)', fg: '#10b981', border: 'rgba(16, 185, 129, 0.25)' },
  cancelled: { label: 'Cancelada', bg: 'rgba(239, 68, 80, 0.15)', fg: '#ef4444', border: 'rgba(239, 68, 80, 0.25)' },
  declined: { label: 'Rechazada', bg: 'rgba(239, 68, 80, 0.15)', fg: '#ef4444', border: 'rgba(239, 68, 80, 0.25)' },
  expired: { label: 'Expirada', bg: 'rgba(239, 68, 80, 0.15)', fg: '#ef4444', border: 'rgba(239, 68, 80, 0.25)' },
}

type Tab = 'pending' | 'active' | 'history'

export default function DriverAssignmentsPage() {
  const { showToast } = useToast()
  const { isOnline } = useDriverContext()
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<Tab>('pending')
  const [actionLoading, setActionLoading] = useState<number | null>(null)
  const [completingId, setCompletingId] = useState<number | null>(null)
  const [parkingAnswer, setParkingAnswer] = useState<'yes' | 'no' | null>(null)
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [proofUrl, setProofUrl] = useState<string | null>(null)
  const [uploadingProof, setUploadingProof] = useState(false)

  const fetchAssignments = useCallback(async () => {
    try {
      const res = await fetch('/api/driver/my-assignments')
      if (res.ok) {
        const data = await res.json()
        setAssignments(data.assignments || [])
      } else {
        showToast('No se pudieron cargar las asignaciones')
      }
    } catch {
      showToast('Error de red cargando asignaciones')
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    fetchAssignments()
    const interval = setInterval(fetchAssignments, 30000)
    return () => clearInterval(interval)
  }, [fetchAssignments])

  useEventStream({
    'driver.assignment_offered': () => { fetchAssignments() },
    'driver.assignment_accepted': () => { fetchAssignments() },
    'driver.assignment_declined': () => { fetchAssignments() },
    'driver.en_route': () => { fetchAssignments() },
    'trip.pickedup': () => { fetchAssignments() },
    'driver.trip_completed': () => { fetchAssignments() },
    'driver.trip_cancelled': () => { fetchAssignments() },
  }, { pollMs: 15000 })

  const handleDriverAction = async (
    assignmentId: number,
    action: 'accept' | 'decline' | 'en_route' | 'pickedup' | 'complete' | 'cancel',
    reason?: string,
    metadata?: Record<string, unknown>
  ) => {
    setActionLoading(assignmentId)
    try {
      const res = await fetch(`/api/driver/assignments/${assignmentId}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason, metadata }),
      })
      if (res.ok) {
        await fetchAssignments()
      } else {
        const data = await res.json().catch(() => ({}))
        showToast(data.error || 'No se pudo procesar la acción')
      }
    } catch {
      showToast('Error de red al procesar la acción')
    } finally {
      setActionLoading(null)
    }
  }

  const startComplete = (id: number) => {
    setCompletingId(id)
    setParkingAnswer(null)
    setProofFile(null)
    setProofUrl(null)
  }

  const handleComplete = async () => {
    if (!completingId) return
    setActionLoading(completingId)
    try {
      let url: string | null = proofUrl
      if (parkingAnswer === 'yes') {
        if (!proofFile && !proofUrl) {
          showToast('Debe cargar la foto del parqueadero')
          return
        }
        if (!proofUrl) {
          if (!proofFile) {
            showToast('Debe cargar la foto del parqueadero')
            return
          }
          setUploadingProof(true)
          const form = new FormData()
          form.append('file', proofFile)
          const up = await fetch('/api/driver/parking-proof/upload', { method: 'POST', body: form })
          const upData = await up.json()
          if (!up.ok || !upData.url) {
            showToast(upData.error || 'Error al subir la foto')
            setUploadingProof(false)
            return
          }
          url = upData.url
          setUploadingProof(false)
        }
      }
      await handleDriverAction(completingId, 'complete', undefined, {
        airport_parking: parkingAnswer === 'yes',
        parking_proof_url: url,
      })
      setCompletingId(null)
      setParkingAnswer(null)
      setProofFile(null)
      setProofUrl(null)
    } finally {
      setActionLoading(null)
    }
  }

  const filtered = assignments.filter((a) => {
    if (activeTab === 'pending') return ['pending', 'pending_acceptance', 'offered'].includes(a.status)
    if (activeTab === 'active') return ['accepted', 'confirmed_to_client', 'en_route', 'in_progress'].includes(a.status)
    return ['completed', 'cancelled', 'declined', 'expired'].includes(a.status)
  })

  const counts = {
    pending: assignments.filter((a) => ['pending', 'pending_acceptance', 'offered'].includes(a.status)).length,
    active: assignments.filter((a) => ['accepted', 'confirmed_to_client', 'en_route', 'in_progress'].includes(a.status)).length,
    history: assignments.filter((a) => ['completed', 'cancelled', 'declined', 'expired'].includes(a.status)).length,
  }

  if (loading) {
    return (
      <div className="admin-page">
        <div className="admin-empty" style={{ padding: '60px 24px' }}>
          <div className="admin-skeleton-text long" style={{ height: 32, width: '40%', margin: '0 auto 16px' }} />
          <div className="admin-skeleton-text short" style={{ height: 20, width: '20%', margin: '0 auto' }} />
        </div>
      </div>
    )
  }

  return (
    <div className="admin-page space-y-6">
      {/* Header */}
      <section className="admin-section-header">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="admin-page-title">Mis Asignaciones</h1>
            <p className="admin-section-desc">
              Gestiona tus asignaciones de viajes: acepta nuevas, avisa cuando estás en camino,
              recogiste al pasajero o finalizaste el servicio.
            </p>
          </div>
          <div className="admin-flex-between">
            <button onClick={() => setActiveTab('pending')} className={`admin-tab ${activeTab === 'pending' ? 'active' : ''}`}>
              Pendientes <span className="admin-badge neutral">{counts.pending}</span>
            </button>
            <button onClick={() => setActiveTab('active')} className={`admin-tab ${activeTab === 'active' ? 'active' : ''}`}>
              Activas <span className="admin-badge neutral">{counts.active}</span>
            </button>
            <button onClick={() => setActiveTab('history')} className={`admin-tab ${activeTab === 'history' ? 'active' : ''}`}>
              Historial <span className="admin-badge neutral">{counts.history}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Driver Status Bar */}
      <div className="driver-status-bar admin-mb-4">
        <div className="driver-status-card">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] text-[var(--ui-fg-muted)] uppercase tracking-wider">Estado</div>
              <div className="flex items-center gap-2">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center ${activeTab === 'pending' ? 'bg-green-100 text-green-600 border border-green-200' : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--ui-fg-muted)]'}`}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: isOnline ? '#10b981' : '#9ca3af', boxShadow: isOnline ? '0 0 10px #10b981' : 'none' }} />
                  <span style={{ fontSize: '11px', fontWeight: 600, color: isOnline ? '#10b981' : 'var(--ui-fg-muted)' }}>
                    {isOnline ? 'Disponible' : 'Desconectado'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div>
                  <div className="text-[10px] text-[var(--ui-fg-muted)] uppercase tracking-wider">Viajes Hoy</div>
                  <div className="text-xl font-bold text-[var(--ui-fg)]">{filtered.length}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--ui-fg-muted)] uppercase tracking-wider">Ganancias Hoy</div>
                  <div className="text-xl font-bold text-[var(--ui-fg)]">$0</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="admin-grid-3 admin-mb-4">
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Pendientes</div>
          <div className="admin-kpi-value">{counts.pending}</div>
          <div className="admin-kpi-sub neutral">por aceptar</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Activas</div>
          <div className="admin-kpi-value">{counts.active}</div>
          <div className="admin-kpi-sub neutral">en curso</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Historial</div>
          <div className="admin-kpi-value">{counts.history}</div>
          <div className="admin-kpi-sub neutral">completadas</div>
        </div>
      </div>

      <div className="admin-tabs admin-mb-4">
        <button className={`admin-tab ${activeTab === 'pending' ? 'active' : ''}`} onClick={() => setActiveTab('pending')}>
          Pendientes <span className="admin-badge neutral">{counts.pending}</span>
        </button>
        <button className={`admin-tab ${activeTab === 'active' ? 'active' : ''}`} onClick={() => setActiveTab('active')}>
          Activas <span className="admin-badge neutral">{counts.active}</span>
        </button>
        <button className={`admin-tab ${activeTab === 'history' ? 'active' : ''}`} onClick={() => setActiveTab('history')}>
          Historial <span className="admin-badge neutral">{counts.history}</span>
        </button>
      </div>

      <section className="admin-card">
        <div className="admin-card-body">
          {filtered.length === 0 ? (
            <div className="admin-empty" style={{ padding: '48px 24px' }}>
              <div className="admin-empty-icon">
                <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.3"><rect x="1" y="3" width="15" height="13" rx="2"/><line x1="16" y1="8" x2="20" y2="8"/><circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" /></svg>
              </div>
              <h3>{activeTab === 'pending' ? 'No hay asignaciones pendientes' : activeTab === 'active' ? 'No tienes viajes activos' : 'Sin historial de viajes'}</h3>
              <p style={{ color: 'var(--ui-fg-muted)', fontSize: 13 }}>
                {activeTab === 'pending'
                  ? 'Cuando llegue una nueva asignación, aparecerá aquí para que la aceptes o rechaces.'
                  : activeTab === 'active'
                    ? 'Tus viajes aceptados y en curso se mostrarán aquí.'
                    : 'Tus viajes finalizados aparecerán aquí.'}
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {filtered.map((a) => {
                const status = STATUS_STYLES[a.status] || { label: a.status, bg: 'rgba(100,100,100,0.12)', fg: 'var(--ui-fg-secondary)', border: 'rgba(100,100,100,0.25)' }
                const canAccept = ['pending', 'pending_acceptance', 'offered'].includes(a.status)
                const isAccepted = ['accepted', 'confirmed_to_client'].includes(a.status)
                const isEnRoute = ['en_route', 'in_progress'].includes(a.status)
                const isCompleted = ['completed', 'confirmed_to_client'].includes(a.status)

                return (
                  <div key={a.id} className="assignment-card">
                    <div className="assignment-header">
                      <div className="driver-info">
                        <div className="driver-avatar">
                          <div className="driver-avatar-placeholder">
                            {a.customer_name?.charAt(0) || 'C'}
                          </div>
                          <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--fg-secondary)' }}>
                            {a.customer_name || 'Cliente'}
                          </span>
                        </div>
                        <div className="trip-info">
                          <div className="trip-badge" style={{ background: status.bg, color: status.fg }}>
                            {status.label}
                          </div>
                          <div className="trip-reference">
                            {a.order_number || `#${a.id}`}
                          </div>
                        </div>
                        <div className="driver-actions">
                          {!canAccept && ['accepted', 'confirmed_to_client'].includes(a.status) && (
                            <div className="trip-status-badge accepted">
                              Aceptada
                            </div>
                          )}
                          {!canAccept && a.status === 'en_route' && (
                            <div className="trip-status-badge en-route">
                              En camino
                            </div>
                          )}
                          {!canAccept && ['accepted', 'confirmed_to_client', 'en_route', 'in_progress'].includes(a.status) && (
                            <div className="trip-status-badge picking-up">
                              Recogiendo
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="trip-details">
                        <div className="detail-row">
                          <span className="detail-label">Cliente</span>
                          <span>{a.customer_name || '—'}</span>
                        </div>
                        <div className="detail-row">
                          <span className="detail-label">Teléfono</span>
                          <span>{a.customer_phone || '—'}</span>
                        </div>
                        <div className="detail-row">
                          <span className="detail-label">Paquete</span>
                          <span>{a.package_name || '—'}</span>
                        </div>
                        <div className="detail-row">
                          <span className="detail-label">Vuelo</span>
                          <span style={{ fontFamily: 'var(--ui-font-mono)', fontSize: 11 }}>{a.airline || ''} {a.flight_number || '—'}</span>
                        </div>
                        <div className="detail-row">
                          <span className="detail-label">Llegada</span>
                          <span>{a.arrival_date || ''} {a.arrival_time || ''}</span>
                        </div>
                        <div className="detail-row">
                          <span className="detail-label">Destino</span>
                          <span>{a.destination_address || '—'}</span>
                        </div>
                      </div>
                      <div className="trip-actions">
                        {canAccept && (
                          <>
                            <button
                              onClick={() => handleDriverAction(a.id, 'accept')}
                              disabled={actionLoading === a.id}
                              className="btn-accept"
                            >
                              {actionLoading === a.id ? 'Procesando...' : 'Aceptar'}
                            </button>
                            <button
                              onClick={() => handleDriverAction(a.id, 'decline')}
                              disabled={actionLoading === a.id}
                              className="btn-decline"
                            >
                              {actionLoading === a.id ? 'Procesando...' : 'Rechazar'}
                            </button>
                          </>
                        )}
                        {!canAccept && a.status === 'accepted' && (
                          <button
                            onClick={() => handleDriverAction(a.id, 'en_route')}
                            disabled={actionLoading === a.id}
                            className="btn-en-route"
                          >
                            {actionLoading === a.id ? 'Procesando...' : 'En camino'}
                          </button>
                        )}
                        {!canAccept && a.status === 'en_route' && (
                          <button
                            onClick={() => handleDriverAction(a.id, 'pickedup')}
                            disabled={actionLoading === a.id}
                            className="btn-pickedup"
                          >
                            {actionLoading === a.id ? 'Procesando...' : 'Recogí pasajero'}
                          </button>
                        )}
                        {!canAccept && ['accepted', 'confirmed_to_client', 'en_route', 'in_progress'].includes(a.status) && (
                          <button
                            onClick={() => startComplete(a.id)}
                            disabled={actionLoading === a.id}
                            className="btn-complete"
                          >
                            {actionLoading === a.id ? 'Finalizando...' : 'Finalizar viaje'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}