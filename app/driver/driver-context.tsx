'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'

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
export const ONLINE_DRIVER_STATUSES = ['available', 'active', 'on_route', 'busy']

interface DriverContextValue {
  driver: DriverProfile | null
  loading: boolean
  error: string | null
  isOnline: boolean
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

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/driver/ensure', { cache: 'no-store' })
      const data = await res.json().catch(() => ({}))
      if (data?.error) {
        setError(String(data.error))
        setDriver(null)
        return null
      }
      setError(null)
      setDriver(data?.driver ?? null)
      return (data?.driver ?? null) as DriverProfile | null
    } catch {
      setError('Failed to load profile')
      setDriver(null)
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const setStatus = useCallback((status: string) => {
    setDriver(prev => (prev ? { ...prev, status } : prev))
  }, [])

  const value = useMemo<DriverContextValue>(
    () => ({
      driver,
      loading,
      error,
      isOnline: Boolean(driver && ONLINE_DRIVER_STATUSES.includes(driver.status)),
      refresh,
      setStatus,
    }),
    [driver, loading, error, refresh, setStatus],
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
