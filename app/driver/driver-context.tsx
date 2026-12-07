'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { ONLINE_DRIVER_STATUSES } from './driver-status'

export interface DriverProfile {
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

/**
 * Statuses that mean "the driver is on shift". Anything else (notably
 * `inactive`) means the driver must not receive requests or assignments.
 * Mirrors the filter used by `/api/drivers/available` and the admin dispatch.
 */
export { ONLINE_DRIVER_STATUSES } from './driver-status'

interface DriverContextValue {
  driver: DriverProfile | null
  loading: boolean
  error: string | null
  isOnline: boolean
  /** Live driver position, shared by every page of the portal. */
  coords: { lat: number; lng: number } | null
  /** Human readable GPS state (active / no signal / unavailable). */
  gpsStatus: string
  /** Re-reads the driver profile from the API (single source of truth). */
  refresh: () => Promise<DriverProfile | null>
  /** Applies a status locally after a successful mutation (no extra fetch). */
  setStatus: (status: string) => void
}

interface DriverShellContextValue {
  sidebarOpen: boolean
  openSidebar: () => void
  closeSidebar: () => void
}

const DriverContext = createContext<DriverContextValue | null>(null)
const DriverShellContext = createContext<DriverShellContextValue | null>(null)

/**
 * Loads the driver profile once for the whole driver portal. Before this
 * provider, `/driver` and the portal layout each called `/api/driver/ensure`
 * on mount, so the same payload was downloaded twice on every page load.
 */
export function DriverProvider({ children }: { children: React.ReactNode }) {
  const [driver, setDriver] = useState<DriverProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [gpsStatus, setGpsStatus] = useState('')
  const watchActiveRef = useRef(false)
  // A pending DELETE of the shared location can land after the first POST of
  // the next session when the driver reconnects quickly, hiding a driver that
  // is back on shift from the admin map.
  const deleteControllerRef = useRef<AbortController | null>(null)
  // Incremented every time the driver changes the shift status: a profile
  // refresh started before the change must not overwrite the new status.
  const statusSeqRef = useRef(0)

  const refresh = useCallback(async () => {
    const statusSeq = statusSeqRef.current
    try {
      const res = await fetch('/api/driver/ensure', { cache: 'no-store' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        // Keep the previous profile: dropping it would blank the portal on a
        // transient 500 or a rate-limited request.
        setError(data?.error || `HTTP ${res.status}`)
        return null
      }
      if (data?.error) {
        setError(String(data.error))
        setDriver(null)
        return null
      }
      setError(null)
      const next = (data?.driver ?? null) as DriverProfile | null
      if (statusSeq !== statusSeqRef.current) {
        // The driver changed the shift status while this request was in
        // flight: take the fresh profile but keep the new status.
        setDriver(prev => (next && prev ? { ...next, status: prev.status } : next))
      } else {
        setDriver(next)
      }
      return next
    } catch {
      setError('Failed to load profile')
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const setStatus = useCallback((status: string) => {
    // Any refresh already in flight is now stale: it must not restore the
    // status the driver just left behind.
    statusSeqRef.current += 1
    setDriver(prev => (prev ? { ...prev, status } : prev))
  }, [])

  const isOnline = Boolean(driver && ONLINE_DRIVER_STATUSES.includes(driver.status))

  /** Removes the shared position of the driver from the operations map. */
  const clearSharedLocation = useCallback(() => {
    // Only the latest intent matters: a previous DELETE still in flight is
    // cancelled before starting a new one.
    deleteControllerRef.current?.abort()
    const controller = new AbortController()
    deleteControllerRef.current = controller
    fetch('/api/driver/location', { method: 'DELETE', signal: controller.signal })
      .catch(() => {})
      .finally(() => {
        if (deleteControllerRef.current === controller) deleteControllerRef.current = null
      })
  }, [])

  /**
   * Live GPS lives in the portal provider (not in the dashboard page) so the
   * watch survives navigation between /driver, /driver/assignments and the
   * rest of the portal while the driver stays on shift.
   */
  useEffect(() => {
    if (!isOnline) {
      if (watchActiveRef.current) {
        watchActiveRef.current = false
        // Stop sharing the location when the driver explicitly disconnects.
        clearSharedLocation()
      }
      setCoords(null)
      setGpsStatus('')
      return
    }

    // The DELETE of the previous offline period must not land after the
    // first POST of this session and hide the driver from the admin map.
    deleteControllerRef.current?.abort()
    deleteControllerRef.current = null

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus('GPS no disponible')
      return
    }

    let lastSentAt = 0
    // Aborting in-flight uploads prevents a position POST from landing after
    // the DELETE and re-creating a ghost driver on the admin map.
    const controller = new AbortController()

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (controller.signal.aborted) return
        const { latitude, longitude, heading, speed, accuracy } = pos.coords
        setCoords({ lat: latitude, lng: longitude })
        setGpsStatus('GPS activo')

        const now = Date.now()
        if (now - lastSentAt < 15000) return
        lastSentAt = now
        fetch('/api/driver/location', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lat: latitude, lng: longitude, heading, speed, accuracy }),
          signal: controller.signal,
        })
          .then(res => {
            if (controller.signal.aborted) return
            if (res.status === 401) {
              // The session expired: stop the watch instead of retrying every
              // 15 seconds with a dead session.
              watchActiveRef.current = false
              navigator.geolocation.clearWatch(watchId)
              setGpsStatus('Sesión expirada')
            }
          })
          .catch(() => { /* aborted or transient: the next fix retries */ })
      },
      (err) => {
        if (controller.signal.aborted) return
        const code = (err as GeolocationPositionError | undefined)?.code
        // PERMISSION_DENIED is 1 in the W3C spec.
        setGpsStatus(code === 1 ? 'Permiso de ubicación denegado' : 'Sin señal GPS')
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
    )
    watchActiveRef.current = true

    return () => {
      controller.abort()
      navigator.geolocation.clearWatch(watchId)
    }
  }, [isOnline, clearSharedLocation])

  // Leaving the portal (logout) while on shift must stop the broadcast: the
  // effect above only stops the watch when the shift status changes.
  useEffect(() => {
    return () => {
      if (watchActiveRef.current) {
        watchActiveRef.current = false
        fetch('/api/driver/location', { method: 'DELETE', keepalive: true }).catch(() => {})
      }
    }
  }, [])

  const value = useMemo<DriverContextValue>(
    () => ({
      driver,
      loading,
      error,
      isOnline,
      coords,
      gpsStatus,
      refresh,
      setStatus,
    }),
    [driver, loading, error, isOnline, coords, gpsStatus, refresh, setStatus],
  )

  return <DriverContext.Provider value={value}>{children}</DriverContext.Provider>
}

/** Shell-level UI state shared between the portal layout and its pages. */
export function DriverShellProvider({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const value = useMemo<DriverShellContextValue>(
    () => ({
      sidebarOpen,
      openSidebar: () => setSidebarOpen(true),
      closeSidebar: () => setSidebarOpen(false),
    }),
    [sidebarOpen],
  )

  return <DriverShellContext.Provider value={value}>{children}</DriverShellContext.Provider>
}

export function useDriverContext(): DriverContextValue {
  const ctx = useContext(DriverContext)
  if (!ctx) throw new Error('useDriverContext must be used inside <DriverProvider>')
  return ctx
}

export function useDriverShell(): DriverShellContextValue {
  const ctx = useContext(DriverShellContext)
  if (!ctx) throw new Error('useDriverShell must be used inside <DriverShellProvider>')
  return ctx
}
