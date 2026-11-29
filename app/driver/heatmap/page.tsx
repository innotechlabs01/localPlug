'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import 'leaflet/dist/leaflet.css'

import type {
  Map as LMap,
  LayerGroup as LLayerGroup,
} from 'leaflet'

interface HeatmapPoint {
  lat: number
  lng: number
  intensity: number // 0 a 1
  count: number
}

interface HeatmapResponse {
  window: string
  points: HeatmapPoint[]
  totalRequests: number
}

const DEFAULT_CENTER: [number, number] = [6.2088, -75.567]

const WINDOWS: Array<{ value: string; label: string }> = [
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
]

function heatStyle(intensity: number): { fillColor: string; fillOpacity: number; radius: number } {
  const t = Math.max(0, Math.min(1, Number(intensity)))
  const stops = [
    { t: 0.0, r: 59, g: 130, b: 246, a: 0.35 },   // azul (baja demanda)
    { t: 0.33, r: 16, g: 185, b: 129, a: 0.55 },  // verde
    { t: 0.66, r: 245, g: 158, b: 11, a: 0.75 },  // ámbar
    { t: 1.0, r: 239, g: 68, b: 68, a: 0.90 },    // rojo (alta demanda)
  ]
  let r = stops[stops.length - 1].r
  let g = stops[stops.length - 1].g
  let b = stops[stops.length - 1].b
  let a = stops[stops.length - 1].a
  for (let i = 0; i < stops.length - 1; i++) {
    const lo = stops[i]
    const hi = stops[i + 1]
    if (t >= lo.t && t <= hi.t) {
      const local = (t - lo.t) / (hi.t - lo.t)
      r = lo.r + (hi.r - lo.r) * local
      g = lo.g + (hi.g - lo.g) * local
      b = lo.b + (hi.b - lo.b) * local
      a = lo.a + (hi.a - lo.a) * local
      break
    }
  }
  const radius = 6 + t * (22 - 6)
  return {
    fillColor: `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`,
    fillOpacity: Number(a.toFixed(2)),
    radius,
  }
}

export default function DriverHeatmapPage() {
  const [points, setPoints] = useState<HeatmapPoint[]>([])
  const [totalRequests, setTotalRequests] = useState(0)
  const [windowValue, setWindowValue] = useState<string>('24h')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)

  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LMap | null>(null)
  const heatLayerRef = useRef<LLayerGroup | null>(null)

  useEffect(() => {
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReducedMotion(mql.matches)
    const handler = () => setReducedMotion(mql.matches)
    mql.addEventListener('change', handler)
    return () => mql.removeEventListener('change', handler)
  }, [])

  const fetchHeatmap = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/rides/heatmap?window=${encodeURIComponent(windowValue)}`, {
        cache: 'no-store',
      })
      if (!res.ok) {
        throw new Error(`Error ${res.status} al cargar el mapa de demanda`)
      }
      const data: HeatmapResponse = await res.json()
      setPoints(data.points || [])
      setTotalRequests(Number(data.totalRequests || 0))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el mapa de demanda')
    } finally {
      setLoading(false)
    }
  }, [windowValue])

  useEffect(() => {
    fetchHeatmap()
  }, [fetchHeatmap])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const container = containerRef.current
    let mounted = true
    ;(async () => {
      const leaflet = await import('leaflet')
      if (!mounted) return
      const map = leaflet.map(container, {
        center: DEFAULT_CENTER,
        zoom: 13,
        zoomControl: true,
        attributionControl: false,
      })
      leaflet
        .tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '',
        })
        .addTo(map)
      const group = leaflet.layerGroup().addTo(map)

      mapRef.current = map
      heatLayerRef.current = group
      setMapReady(true)
    })()
    return () => {
      mounted = false
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
        heatLayerRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    ;(async () => {
      const leaflet = await import('leaflet')
      const map = mapRef.current
      const group = heatLayerRef.current
      if (!map || !group) return
      group.clearLayers()
      for (const p of points) {
        if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue
        const { fillColor, fillOpacity, radius } = heatStyle(p.intensity)
        const marker = leaflet.circleMarker([p.lat, p.lng] as [number, number], {
          radius,
          fillColor,
          color: fillColor,
          weight: 0,
          fillOpacity,
        })
        marker
          .addTo(group)
          .bindTooltip(`Zona de demanda: ${p.count} solicitudes`, {
            direction: 'top',
            offset: [0, -10],
          })
      }
    })()
  }, [points, mapReady])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const onResize = () => map.invalidateSize()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const transition = reducedMotion ? 'none' : 'all 200ms ease'

  return (
    <div style={{ height: '100vh', width: '100%', position: 'relative', background: '#0b0d14', color: '#e5e7eb' }}>
      <div ref={containerRef} style={{ position: 'absolute', inset: 0, zIndex: 0 }} />

      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 10,
          padding: '16px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          pointerEvents: 'none',
        }}
      >
        <div style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0, letterSpacing: '-0.02em' }}>
              Mapa de Demanda — Conductor
            </h1>
            <p style={{ fontSize: 13, color: '#9ca3af', margin: '2px 0 0' }}>
              Zonas donde más piden viajes
            </p>
          </div>
          <div style={{ flex: 1 }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12.5, color: '#9ca3af' }}>Ventana</span>
            {WINDOWS.map((w) => (
              <button
                key={w.value}
                onClick={() => setWindowValue(w.value)}
                disabled={windowValue === w.value}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  fontSize: 12.5,
                  fontWeight: 600,
                  border: `1px solid ${windowValue === w.value ? '#f59e0b' : 'rgba(255,255,255,0.25)'}`,
                  background: windowValue === w.value ? '#f59e0b' : 'rgba(17, 24, 39, 0.6)',
                  color: windowValue === w.value ? '#0b0d14' : '#e5e7eb',
                  cursor: 'pointer',
                  backdropFilter: 'blur(6px)',
                  transition,
                }}
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 14px',
              borderRadius: 999,
              background: 'rgba(16, 185, 129, 0.15)',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              color: '#34d399',
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            Total de solicitudes: <span style={{ fontSize: 15 }}>{totalRequests}</span>
          </div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12.5,
              color: '#9ca3af',
            }}
          >
            <span>Ventana seleccionada:</span>
            <span style={{ color: '#e5e7eb', fontWeight: 600 }}>{windowValue}</span>
          </div>
          <button
            onClick={fetchHeatmap}
            disabled={loading}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              background: 'var(--accent-gold, #d4a84b)',
              color: '#0b0d14',
              border: 'none',
              cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.6 : 1,
              transition,
            }}
          >
            {loading ? 'Refrescando...' : 'Refrescar datos'}
          </button>
          {error && (
            <div
              style={{
                fontSize: 12.5,
                color: '#fca5a5',
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.4)',
                padding: '8px 12px',
                borderRadius: 8,
              }}
            >
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
