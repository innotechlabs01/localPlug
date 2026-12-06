import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { metadata } from '../app/layout'

vi.mock('next/font/google', () => ({
  Playfair_Display: () => ({ variable: '--font-display' }),
  Plus_Jakarta_Sans: () => ({ variable: '--font-body' }),
}))

interface WebManifest {
  name: string
  short_name: string
  start_url: string
  scope: string
  display: string
  icons: Array<{ sizes: string; type: string }>
}

describe('PWA installability', () => {
  it('publishes an app-wide manifest linked from the root layout', () => {
    expect(metadata.manifest).toBe('/manifest.webmanifest')
  })

  it('provides the installability fields and icon sizes shared by all roles', () => {
    const manifestPath = resolve(process.cwd(), 'public/manifest.webmanifest')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as WebManifest

    expect(manifest.name).toBeTruthy()
    expect(manifest.short_name).toBeTruthy()
    expect(manifest.start_url).toBe('/')
    expect(manifest.scope).toBe('/')
    expect(manifest.display).toBe('standalone')
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: '192x192', type: 'image/png' }),
        expect.objectContaining({ sizes: '512x512', type: 'image/png' }),
      ]),
    )
  })
})
