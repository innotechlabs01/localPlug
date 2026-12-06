'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useEventStream } from '@/lib/use-event-stream'
import { useToast } from '@/lib/admin/toast-context'
import { useDriverContext } from '../driver-context'
import {
  ACTIVE_ASSIGNMENT_STATUSES,
  HISTORY_ASSIGNMENT_STATUSES,
  PENDING_ASSIGNMENT_STATUSES,
  assignmentTabOf,
  isOfferCancelled,
  isPendingOffer,
  type AssignmentTab,
} from '../driver-status'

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
  order_status?: string | null
  order_dispatch_status?: string | null
}

type DriverAction = 'accept' | 'decline' | 'en_route' | 'pickedup' | 'complete' | 'cancel'

const STATUS_STYLES: Record<string, { label: string; bg: string; fg: string }> = {
  pending: { label: 'Pendiente', bg: 'rgba(250, 204, 21, 0.15)', fg: '#facc15' },
  pending_acceptance: { label: 'Esperando aceptación', bg: 'rgba(250, 204, 21, 0.15)', fg: '#facc15' },
  offered: { label: 'Ofrecida', bg: 'rgba(96, 165, 250, 0.15)', fg: '#60a5fa' },
  accepted: { label: 'Aceptada', bg: 'rgba(74, 222, 128, 0.15)', fg: '#4ade80' },
  confirmed: { label: 'Confirmada', bg: 'rgba(74, 222, 128, 0.15)', fg: '#4ade80' },
  confirmed_to_client: { label: 'Confirmada', bg: 'rgba(74, 222, 128, 0.15)', fg: '#4ade80' },
  en_route: { label: 'En camino', bg: 'rgba(96, 165, 250, 0.15)', fg: '#60a5fa' },
  in_progress: { label: 'Pasajero a bordo', bg: 'rgba(74, 222, 128, 0.15)', fg: '#4ade80' },
  completed: { label: 'Completada', bg: 'rgba(16, 185, 129, 0.15)', fg: '#10b981' },
  cancelled: { label: 'Cancelada', bg: 'rgba(239, 68, 80, 0.15)', fg: '#f87171' },
  declined: { label: 'Rechazada', bg: 'rgba(239, 68, 80, 0.15)', fg: '#f87171' },
  expired: { label: 'Expirada', bg: 'rgba(239, 68, 80, 0.15)', fg: '#f87171' },
}

const TAB_LABELS: Record<AssignmentTab, string> = {
  pending: 'Pendientes',
  active: 'Activas',
  history: 'Historial',
}

const SURFACE = 'rgba(17, 19, 24, 0.92)'
const BORDER = '1px solid rgba(255, 255, 255, 0.1)'
const MUTED = '#9ca0b0'

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 0.6, color: '#646880', marginBottom: 3 }}>
        {label}
      </div>
      <div style={{ fontSize: 13, color: '#f0f2f5', wordBreak: 'break-word' }}>{value || '—'}</div>
    </div>
  )
}

export default function DriverAssignmentsPage() {
  const { showToast } = useToast()
  const { isOnline } = useDriverContext()
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<AssignmentTab>('pending')
  const [actionLoading, setActionLoading] = useState<number | null>(null)
  const [listError, setListError] = useState<string | null>(null)

  // Completion modal state. The modal used to be missing entirely: the
  // driver tapped "Finalizar viaje" and nothing happened, so trips could
  // never be closed.
  const [completingId, setCompletingId] = useState<number | null>(null)
  const [parkingAnswer, setParkingAnswer] = useState<'yes' | 'no' | null>(null)
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [proofUrl, setProofUrl] = useState<string | null>(null)
  const [uploadingProof, setUploadingProof] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  // The tab is only auto-selected once: afterwards the driver decides.
  const tabInitializedRef = useRef(false)
  // Sequence guard: a slow poll must not overwrite a fresher list (for
  // example, the reload that follows an accepted offer).
  const fetchSeqRef = useRef(0)

  const fetchAssignments = useCallback(async () => {
    const seq = ++fetchSeqRef.current
    try {
      const res = await fetch('/api/driver/my-assignments')
      if (!res.ok) {
        // Keep the last known list: a failed poll must not wipe the active
        // trip from the screen.
        setListError('No pudimos actualizar las asignaciones. Reintentando…')
        return
      }
      const data = await res.json().catch(() => ({}))
      if (seq !== fetchSeqRef.current) return
      const list: Assignment[] = Array.isArray(data.assignments) ? data.assignments : []
      setAssignments(list)
      setListError(null)

      if (!tabInitializedRef.current) {
        tabInitializedRef.current = true
        // Open the tab that actually has work: an active trip outranks an
        // empty pending list, otherwise the driver sees an empty page.
        const hasPending = list.some(a => isPendingOffer(a))
        const hasActive = list.some(a => ACTIVE_ASSIGNMENT_STATUSES.includes(a.status))
        setActiveTab(hasPending ? 'pending' : hasActive ? 'active' : 'pending')
      }
    } catch {
      setListError('Error de red cargando las asignaciones. Reintentando…')
    } finally {
      setLoading(false)
    }
  }, [])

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
    action: DriverAction,
    reason?: string,
    metadata?: Record<string, unknown>,
  ): Promise<boolean> => {
    setActionLoading(assignmentId)
    try {
      const res = await fetch(`/api/driver/assignments/${assignmentId}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason, metadata }),
      })
      if (res.ok) {
        await fetchAssignments()
        return true
      }
      const data = await res.json().catch(() => ({}))
      showToast(data.error || 'No se pudo procesar la acción')
      return false
    } catch {
      showToast('Error de red al procesar la acción')
      return false
    } finally {
      setActionLoading(null)
    }
  }

  const closeComplete = useCallback(() => {
    // Closing mid-flight would let the upload finish on a closed dialog and
    // leave the next one stuck on "Subiendo foto…".
    if (uploadingProof || actionLoading === completingId) return
    setCompletingId(null)
    setParkingAnswer(null)
    setProofFile(null)
    setProofUrl(null)
    setModalError(null)
  }, [uploadingProof, actionLoading, completingId])

  const startComplete = (id: number) => {
    setCompletingId(id)
    setParkingAnswer(null)
    setProofFile(null)
    setProofUrl(null)
    setModalError(null)
    setUploadingProof(false)
  }

  const handleComplete = async () => {
    if (!completingId) return
    if (!parkingAnswer) {
      setModalError('Indicá si el pasajero quedó en el parqueadero')
      return
    }
    setModalError(null)
    setActionLoading(completingId)
    // If the driver closes or switches trips while the upload runs, the
    // response must not write into the next dialog.
    const requestId = completingId
    try {
      // The proof only belongs to the "yes" answer: switching to "no" must
      // not persist a stale evidence URL.
      let url: string | null = parkingAnswer === 'yes' ? proofUrl : null
      if (parkingAnswer === 'yes') {
        if (!url) {
          if (!proofFile) {
            setModalError('Debe cargar la foto del parqueadero')
            return
          }
          setUploadingProof(true)
          const form = new FormData()
          form.append('file', proofFile)
          const up = await fetch('/api/driver/parking-proof/upload', { method: 'POST', body: form })
          const upData = await up.json().catch(() => ({}))
          setUploadingProof(false)
          if (!up.ok || !upData.url) {
            setModalError(upData.error || 'Error al subir la foto')
            return
          }
          url = upData.url
          // Keep the uploaded URL so a failed completion does not force the
          // driver to upload the same photo again.
          setProofUrl(url)
        }
      }

      const completed = await handleDriverAction(requestId, 'complete', undefined, {
        airport_parking: parkingAnswer === 'yes',
        parking_proof_url: parkingAnswer === 'yes' ? url : null,
      })
      if (!completed) {
        setModalError('No se pudo completar el viaje. Intentá de nuevo.')
        return
      }
      setCompletingId(null)
      setParkingAnswer(null)
      setProofFile(null)
      setProofUrl(null)
    } catch {
      setUploadingProof(false)
      setModalError('Error de red al finalizar el viaje')
    } finally {
      setActionLoading(null)
    }
  }

  // Escape closes the completion dialog.
  useEffect(() => {
    if (completingId === null) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeComplete()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [completingId, closeComplete])

  // If the trip disappears or is cancelled while the dialog is open, the
  // driver must not be able to upload evidence for a trip that no longer
  // exists.
  useEffect(() => {
    if (completingId === null || uploadingProof || actionLoading === completingId) return
    const assignment = assignments.find(a => a.id === completingId)
    if (assignment && ACTIVE_ASSIGNMENT_STATUSES.includes(assignment.status) && !isOfferCancelled(assignment)) {
      return
    }
    const gone = !assignment
    setCompletingId(null)
    setParkingAnswer(null)
    setProofFile(null)
    setProofUrl(null)
    setModalError(null)
    if (gone) showToast('El viaje ya no está disponible')
  }, [assignments, completingId, uploadingProof, actionLoading, showToast])

  const filtered = assignments.filter((a) => {
    const tab = assignmentTabOf(a.status)
    if (tab !== activeTab) return false
    // Cancelled orders leave stale offers behind: they cannot be accepted.
    if (tab === 'pending' && isOfferCancelled(a)) return false
    return true
  })

  const counts = {
    pending: assignments.filter(a => assignmentTabOf(a.status) === 'pending' && !isOfferCancelled(a)).length,
    active: assignments.filter(a => assignmentTabOf(a.status) === 'active').length,
    history: assignments.filter(a => assignmentTabOf(a.status) === 'history').length,
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {[0, 1, 2].map(i => (
          <div key={i} style={{ height: 118, borderRadius: 16, background: SURFACE, border: BORDER, opacity: 0.5 }} />
        ))}
      </div>
    )
  }

  const completingAssignment = completingId !== null
    ? assignments.find(a => a.id === completingId) || null
    : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, paddingBottom: 48 }}>
      {/* ── Header ── */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: '#fff', margin: 0 }}>Asignaciones</h1>
          <p style={{ fontSize: 13, color: MUTED, margin: '4px 0 0' }}>
            Gestiona tus servicios, ofertas y viajes en curso.
          </p>
        </div>
        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 8,
          padding: '8px 14px', borderRadius: 999,
          background: 'rgba(11, 13, 20, 0.85)', border: `1px solid ${isOnline ? 'rgba(16,185,129,0.5)' : 'rgba(255,255,255,0.12)'}`,
          color: '#fff', fontSize: 12.5, fontWeight: 600,
        }}>
          <span style={{
            width: 8, height: 8, borderRadius: '50%',
            background: isOnline ? '#10b981' : '#9ca3af',
            boxShadow: isOnline ? '0 0 8px #10b981' : 'none',
          }} />
          {isOnline ? 'EN LÍNEA' : 'DESCONECTADO'}
        </div>
      </div>

      {!isOnline && (
        <div style={{
          padding: '12px 16px', borderRadius: 12,
          background: 'rgba(250, 204, 21, 0.1)', border: '1px solid rgba(250, 204, 21, 0.35)',
          color: '#facc15', fontSize: 13,
        }}>
          Estás desconectado: no recibes nuevas ofertas. Conéctate desde el mapa para volver a recibir servicios.
        </div>
      )}

      {listError && (
        <div style={{
          padding: '10px 16px', borderRadius: 12,
          background: 'rgba(239, 68, 80, 0.12)', border: '1px solid rgba(239, 68, 80, 0.35)',
          color: '#f87171', fontSize: 12.5,
        }}>
          {listError}
        </div>
      )}

      {/* ── Tabs ── */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {(['pending', 'active', 'history'] as AssignmentTab[]).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: '10px 18px', borderRadius: 12, fontSize: 13, fontWeight: 600,
              background: activeTab === tab ? 'rgba(212, 168, 75, 0.15)' : 'transparent',
              color: activeTab === tab ? 'var(--accent-gold)' : 'rgba(255,255,255,0.7)',
              border: `1px solid ${activeTab === tab ? 'var(--accent-gold)' : 'rgba(255,255,255,0.2)'}`,
              cursor: 'pointer', transition: 'all 200ms',
            }}
          >
            {TAB_LABELS[tab]}
            <span style={{ marginLeft: 6, opacity: 0.65 }}>{counts[tab]}</span>
          </button>
        ))}
      </div>

      {/* ── List ── */}
      {filtered.length === 0 ? (
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          padding: '48px 20px', textAlign: 'center', color: 'rgba(255,255,255,0.6)',
          background: SURFACE, border: BORDER, borderRadius: 16,
        }}>
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ marginBottom: 12, opacity: 0.5 }}>
            <rect x="1" y="3" width="15" height="13" rx="2" /><polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
            <circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" />
          </svg>
          <p style={{ fontSize: 14, margin: 0, color: '#f0f2f5' }}>
            No hay {TAB_LABELS[activeTab].toLowerCase()} por ahora
          </p>
          <p style={{ fontSize: 12.5, margin: '6px 0 0' }}>
            {activeTab === 'pending'
              ? 'Cuando llegue una nueva oferta, aparecerá aquí.'
              : activeTab === 'active'
                ? 'Tus viajes aceptados y en curso se mostrarán aquí.'
                : 'Tus viajes finalizados aparecerán aquí.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {filtered.map(a => {
            const status = STATUS_STYLES[a.status] || { label: a.status, bg: 'rgba(100,100,100,0.12)', fg: MUTED }
            const canAccept = PENDING_ASSIGNMENT_STATUSES.includes(a.status) && !isOfferCancelled(a)
            const canAdvance = ACTIVE_ASSIGNMENT_STATUSES.includes(a.status)

            return (
              <article
                key={a.id}
                style={{
                  background: SURFACE, border: BORDER, borderRadius: 16, padding: 18,
                  display: 'flex', flexDirection: 'column', gap: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{
                        fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6,
                        padding: '4px 10px', borderRadius: 999,
                        background: status.bg, color: status.fg,
                      }}>
                        {status.label}
                      </span>
                      <span style={{ fontSize: 12, color: MUTED }}>{a.order_number || `#${a.id}`}</span>
                      {a.booking_reference && (
                        <span style={{ fontSize: 12, color: '#646880' }}>· {a.booking_reference}</span>
                      )}
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#fff', marginTop: 8 }}>
                      {a.customer_name || 'Pasajero'}
                    </div>
                    <div style={{ fontSize: 12.5, color: MUTED, marginTop: 2 }}>
                      {a.package_name || 'Servicio'} · {a.airline} {a.flight_number}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 0.6, color: '#646880' }}>Llegada</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#f0f2f5', marginTop: 2 }}>
                      {a.arrival_date || '—'} {a.arrival_time || ''}
                    </div>
                  </div>
                </div>

                <div style={{
                  display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14,
                  padding: '14px 0', borderTop: '1px solid rgba(255,255,255,0.07)', borderBottom: '1px solid rgba(255,255,255,0.07)',
                }}>
                  <Detail label="Teléfono" value={a.customer_phone} />
                  <Detail label="Vuelo" value={[a.airline, a.flight_number].filter(Boolean).join(' ') || null} />
                  <Detail label="Destino" value={a.destination_address} />
                  <Detail label="Recogida" value={[a.pickup_date, a.pickup_time].filter(Boolean).join(' ') || null} />
                </div>

                {a.observations && (
                  <p style={{ margin: 0, fontSize: 12.5, color: '#cbd5e1' }}>📝 {a.observations}</p>
                )}

                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  {canAccept && (
                    <>
                      <button
                        onClick={() => handleDriverAction(a.id, 'accept')}
                        disabled={actionLoading === a.id || !isOnline}
                        title={isOnline ? undefined : 'Conectate para aceptar servicios'}
                        style={{
                          padding: '10px 20px', borderRadius: 12, border: 'none',
                          background: '#10b981', color: '#0b0d14', fontWeight: 700, fontSize: 13,
                          cursor: isOnline ? 'pointer' : 'not-allowed',
                          opacity: actionLoading === a.id || !isOnline ? 0.5 : 1,
                        }}
                      >
                        {actionLoading === a.id ? 'Procesando…' : 'Aceptar'}
                      </button>
                      <button
                        onClick={() => handleDriverAction(a.id, 'decline')}
                        disabled={actionLoading === a.id}
                        style={{
                          padding: '10px 20px', borderRadius: 12,
                          border: '1px solid rgba(239,68,80,0.5)', background: 'rgba(239,68,80,0.12)',
                          color: '#ef4450', fontWeight: 600, fontSize: 13,
                          cursor: actionLoading === a.id ? 'not-allowed' : 'pointer',
                          opacity: actionLoading === a.id ? 0.6 : 1,
                        }}
                      >
                        Rechazar
                      </button>
                    </>
                  )}

                  {(a.status === 'accepted' || a.status === 'confirmed_to_client') && (
                    <button
                      onClick={() => handleDriverAction(a.id, 'en_route')}
                      disabled={actionLoading === a.id}
                      style={{
                        padding: '10px 20px', borderRadius: 12, border: 'none',
                        background: '#3b82f6', color: '#fff', fontWeight: 700, fontSize: 13,
                        cursor: actionLoading === a.id ? 'not-allowed' : 'pointer',
                        opacity: actionLoading === a.id ? 0.6 : 1,
                      }}
                    >
                      {actionLoading === a.id ? 'Procesando…' : 'En camino'}
                    </button>
                  )}

                  {a.status === 'en_route' && (
                    <button
                      onClick={() => handleDriverAction(a.id, 'pickedup')}
                      disabled={actionLoading === a.id}
                      style={{
                        padding: '10px 20px', borderRadius: 12, border: 'none',
                        background: '#3b82f6', color: '#fff', fontWeight: 700, fontSize: 13,
                        cursor: actionLoading === a.id ? 'not-allowed' : 'pointer',
                        opacity: actionLoading === a.id ? 0.6 : 1,
                      }}
                    >
                      {actionLoading === a.id ? 'Procesando…' : 'Recogí pasajero'}
                    </button>
                  )}

                  {canAdvance && (
                    <button
                      onClick={() => startComplete(a.id)}
                      disabled={actionLoading === a.id}
                      style={{
                        padding: '10px 20px', borderRadius: 12, border: 'none',
                        background: 'var(--accent-gold)', color: '#0b0d14', fontWeight: 700, fontSize: 13,
                        cursor: 'pointer', opacity: actionLoading === a.id ? 0.6 : 1,
                      }}
                    >
                      {actionLoading === a.id ? 'Finalizando…' : 'Finalizar viaje'}
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* ── MODAL: cierre de viaje ── */}
      {completingId !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Finalizar viaje"
          onClick={(e) => { if (e.target === e.currentTarget) closeComplete() }}
          style={{
            position: 'fixed', inset: 0, zIndex: 250,
            background: 'rgba(5, 6, 10, 0.72)', backdropFilter: 'blur(6px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
          }}
        >
          <div style={{
            width: '100%', maxWidth: 480, background: '#111318',
            border: '1px solid rgba(255,255,255,0.12)', borderRadius: 18,
            boxShadow: '0 24px 60px rgba(0,0,0,0.6)', color: '#f0f2f5', overflow: 'hidden',
          }}>
            <div style={{ padding: '20px 22px 0' }}>
              <h2 id="complete-trip-title" style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Finalizar viaje</h2>
              <p style={{ fontSize: 13, color: MUTED, margin: '6px 0 0', lineHeight: 1.5 }}>
                {completingAssignment?.customer_name || 'Pasajero'}
                {completingAssignment?.destination_address ? ` · ${completingAssignment.destination_address}` : ''}
              </p>
            </div>

            <div style={{ padding: '18px 22px 0' }}>
              <p style={{ fontSize: 13.5, fontWeight: 600, margin: '0 0 10px' }}>
                ¿El pasajero quedó en el parqueadero del aeropuerto?
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  onClick={() => { setParkingAnswer('yes'); setModalError(null) }}
                  aria-pressed={parkingAnswer === 'yes'}
                  style={{
                    flex: '1 1 180px', padding: '12px 16px', borderRadius: 12,
                    border: `1px solid ${parkingAnswer === 'yes' ? '#10b981' : 'rgba(255,255,255,0.18)'}`,
                    background: parkingAnswer === 'yes' ? 'rgba(16,185,129,0.15)' : 'transparent',
                    color: parkingAnswer === 'yes' ? '#4ade80' : '#f0f2f5',
                    fontWeight: 600, fontSize: 13, cursor: 'pointer',
                  }}
                >
                  Sí, quedó en el parqueadero
                </button>
                <button
                  onClick={() => { setParkingAnswer('no'); setModalError(null) }}
                  aria-pressed={parkingAnswer === 'no'}
                  style={{
                    flex: '1 1 180px', padding: '12px 16px', borderRadius: 12,
                    border: `1px solid ${parkingAnswer === 'no' ? '#10b981' : 'rgba(255,255,255,0.18)'}`,
                    background: parkingAnswer === 'no' ? 'rgba(16,185,129,0.15)' : 'transparent',
                    color: parkingAnswer === 'no' ? '#4ade80' : '#f0f2f5',
                    fontWeight: 600, fontSize: 13, cursor: 'pointer',
                  }}
                >
                  No, lo dejé en el destino
                </button>
              </div>

              {parkingAnswer === 'yes' && (
                <div style={{ marginTop: 16 }}>
                  <label
                    htmlFor="parking-proof"
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                      padding: '14px 16px', borderRadius: 12, cursor: 'pointer',
                      border: '1px dashed rgba(255,255,255,0.25)', background: 'rgba(255,255,255,0.03)',
                      color: proofFile ? '#4ade80' : MUTED, fontSize: 13, fontWeight: 600,
                    }}
                  >
                    📷 {proofFile ? proofFile.name : 'Seleccionar foto del parqueadero'}
                  </label>
                  <input
                    id="parking-proof"
                    aria-label="Foto del parqueadero"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null
                      setProofFile(file)
                      setProofUrl(null)
                      setModalError(null)
                    }}
                    style={{ display: 'none' }}
                  />
                  <p style={{ fontSize: 11.5, color: '#646880', margin: '8px 0 0' }}>
                    La foto es obligatoria para acreditar que el pasajero quedó en el parqueadero.
                  </p>
                </div>
              )}

              {modalError && (
                <div
                  role="alert"
                  style={{
                    marginTop: 14, padding: '10px 14px', borderRadius: 10,
                    background: 'rgba(239,68,80,0.12)', border: '1px solid rgba(239,68,80,0.35)',
                    color: '#f87171', fontSize: 12.5,
                  }}
                >
                  {modalError}
                </div>
              )}
            </div>

            <div style={{
              display: 'flex', gap: 10, justifyContent: 'flex-end', padding: '20px 22px 22px',
            }}>
              <button
                onClick={closeComplete}
                disabled={uploadingProof}
                style={{
                  padding: '11px 18px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.18)',
                  background: 'transparent', color: '#f0f2f5', fontWeight: 600, fontSize: 13,
                  cursor: uploadingProof ? 'not-allowed' : 'pointer',
                }}
              >
                Cancelar
              </button>
              <button
                onClick={handleComplete}
                disabled={uploadingProof || actionLoading === completingId}
                style={{
                  padding: '11px 18px', borderRadius: 12, border: 'none',
                  background: uploadingProof || actionLoading === completingId ? '#282b38' : 'var(--accent-gold)',
                  color: uploadingProof || actionLoading === completingId ? '#9ca0b0' : '#0b0d14',
                  fontWeight: 700, fontSize: 13,
                  cursor: uploadingProof || actionLoading === completingId ? 'not-allowed' : 'pointer',
                }}
              >
                {uploadingProof ? 'Subiendo foto…' : actionLoading === completingId ? 'Finalizando…' : 'Confirmar finalización'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
