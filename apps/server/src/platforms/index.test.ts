import { describe, expect, it } from 'vitest'
import { silentLogger } from '../lib/logger'
import { createPlatforms, detectApp, enabledPlatformIds, PLATFORM_IDS } from '.'
import type { AppPlatform } from './types'

describe('enabledPlatformIds', () => {
  it('enables every platform by default or with all', () => {
    expect(enabledPlatformIds(undefined)).toEqual(PLATFORM_IDS)
    expect(enabledPlatformIds(' ')).toEqual(PLATFORM_IDS)
    expect(enabledPlatformIds('all')).toEqual(PLATFORM_IDS)
    expect(PLATFORM_IDS).toContain('truenas')
  })

  it('disables them with none, and picks the listed ones', () => {
    expect(enabledPlatformIds('none')).toEqual([])
    const unknown: string[] = []
    expect(enabledPlatformIds('TrueNAS, nope', (id) => unknown.push(id))).toEqual(['truenas'])
    expect(unknown).toEqual(['nope'])
  })
})

describe('createPlatforms', () => {
  it('builds the enabled platforms', () => {
    const settings = { get: () => undefined, set: () => {} }
    const ids = (env: NodeJS.ProcessEnv) =>
      createPlatforms({ settings, logger: silentLogger, env }).map((p) => p.id)
    expect(ids({})).toEqual(PLATFORM_IDS)
    expect(ids({ STACKY_APP_PLATFORMS: 'none' })).toEqual([])
  })
})

describe('detectApp', () => {
  const fake = (id: string, name?: string): AppPlatform => ({
    id,
    label: id.toUpperCase(),
    detect: () => (name ? { name, version: '1.0' } : undefined),
    latest: () => ({ status: 'skipped', message: '' }),
  })

  it('uses the first platform that recognises the project', () => {
    const project = { name: 'p', labels: {} }
    expect(detectApp([fake('a'), fake('b', 'x'), fake('c', 'y')], project)).toEqual({
      platform: 'b',
      platformLabel: 'B',
      name: 'x',
      version: '1.0',
    })
    expect(detectApp([fake('a')], project)).toBeUndefined()
  })
})
