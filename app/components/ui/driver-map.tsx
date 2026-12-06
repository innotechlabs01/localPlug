'use client'

import { useEffect, useRef, useState } from 'react'
import 'leaflet/dist/leaflet.css'

export interface DriverMapPoint {
  lat: number
  lng: number
  label?: string
}

interface DriverMapProps {
  /** Live driver position. When null the marker is hidden. */
  position?: DriverMapPoint | null
  /** Active trip destination. */
  destination?: DriverMapPoint | null
  /** Keeps the viewport centered on the driver as GPS updates arrive. */
  follow?: boolean
  className?: string
}

const DEFAULT_CENTER: [number, number] = [6.2088, -75.567]

function isValid(point: DriverMapPoint | null | undefined): point is DriverMapPoint {
  return Boolean(point && Number.isFinite(point.lat) && Number.isFinite(point.lng))
}

/**
 * Leaflet injects a string tooltip with `innerHTML`. The destination address
 * comes from the customer's booking form, so a plain string would be a
 * stored XSS in the driver's authenticated session. A text node is escaped
 * by the DOM.
 */
function tooltipContent(label: string): HTMLElement {
  const span = document.createElement('span')
  span.textContent = label
  return span
}

/**
 * Full-bleed Leaflet map for the driver portal.
 *
 * The previous implementation embedded OpenStreetMap through an iframe, which
 * reloaded the whole map on every GPS tick and could not draw the driver
 * marker. Leaflet renders tiles in place, so the marker moves smoothly and
 * the map never flashes.
 */
export default function DriverMap({
  position = null,
  destination = null,
  follow = false,
  className = '',
}: DriverMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<any>(null)
  const leafletRef = useRef<any>(null)
  const driverMarkerRef = useRef<any>(null)
  const destinationMarkerRef = useRef<any>(null)
  // A counter instead of a boolean: React Strict Mode remounts the effect,
  // the second map is created with the flag already true and setting it
  // again does not re-render, so the marker effects never ran for the new map.
  const [mapVersion, setMapVersion] = useState(0)

  // Create the map once. Leaflet is loaded lazily because it touches `window`.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    let mounted = true

    ;(async () => {
      const leaflet = await import('leaflet')
      if (!mounted || !containerRef.current || mapRef.current) return

      const map = leaflet.map(containerRef.current, {
        center: DEFAULT_CENTER,
        zoom: 13,
        zoomControl: false,
        attributionControl: true,
      })

      leaflet
        .tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap',
        })
        .addTo(map)

      mapRef.current = map
      // Keep the module around: markers are created synchronously from it,
      // otherwise two effect runs before the import resolves create two
      // markers and leave one orphaned on the map.
      leafletRef.current = leaflet
      setMapVersion(v => v + 1)
    })().catch(() => { /* map stays empty if tiles/leaflet fail to load */ })

    return () => {
      mounted = false
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
      }
      leafletRef.current = null
      driverMarkerRef.current = null
      destinationMarkerRef.current = null
    }
  }, [])

  // The map lives inside a flex/absolute shell; keep its size in sync.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const invalidate = () => map.invalidateSize()
    const timer = window.setTimeout(invalidate, 120)
    window.addEventListener('resize', invalidate)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('resize', invalidate)
    }
  }, [mapVersion])

  // Driver marker + optional follow.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (!isValid(position)) {
      if (driverMarkerRef.current) {
        map.removeLayer(driverMarkerRef.current)
        driverMarkerRef.current = null
      }
      return
    }

    const latLng: [number, number] = [position.lat, position.lng]

    if (!driverMarkerRef.current) {
      const leaflet = leafletRef.current
      if (!leaflet) return
      const icon = leaflet.divIcon({
        className: 'driver-map-marker',
        html: '<div class="driver-map-pulse"></div><div class="driver-map-dot"></div>',
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      })
      driverMarkerRef.current = leaflet.marker(latLng, { icon, zIndexOffset: 1000 }).addTo(map)
    } else {
      driverMarkerRef.current.setLatLng(latLng)
    }

    if (follow) {
      const center = map.getCenter()
      const drift = Math.abs(center.lat - position.lat) + Math.abs(center.lng - position.lng)
      // Ignore sub-block GPS jitter so the map does not shake on every fix.
      if (drift > 0.0015) map.setView(latLng, map.getZoom(), { animate: true })
    }
  }, [position?.lat, position?.lng, follow, mapVersion])

  // Destination marker for the active trip.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (!isValid(destination)) {
      if (destinationMarkerRef.current) {
        map.removeLayer(destinationMarkerRef.current)
        destinationMarkerRef.current = null
      }
      return
    }

    const latLng: [number, number] = [destination.lat, destination.lng]
    const label = destination.label || 'Destino'

    if (!destinationMarkerRef.current) {
      const leaflet = leafletRef.current
      if (!leaflet) return
      const icon = leaflet.divIcon({
        className: 'driver-map-marker',
        html: '<div class="driver-map-pin">B</div>',
        iconSize: [30, 30],
        iconAnchor: [15, 30],
      })
      const marker = leaflet.marker(latLng, { icon, zIndexOffset: 900 }).addTo(map)
      marker.bindTooltip(tooltipContent(label), { direction: 'top', offset: [0, -26] })
      destinationMarkerRef.current = marker
    } else {
      destinationMarkerRef.current.setLatLng(latLng)
      destinationMarkerRef.current.setTooltipContent(tooltipContent(label))
    }
  }, [destination?.lat, destination?.lng, destination?.label, mapVersion])

  return <div ref={containerRef} className={`h-full w-full ${className}`} aria-label="Mapa del conductor" />
}
