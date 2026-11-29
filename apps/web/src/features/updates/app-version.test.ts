import { describe, expect, it } from 'vitest'
import type { AppUpdate, StackApp } from '@stacky/shared'
import { appVersionTitle, latestLabel } from './app-version'

const app: StackApp = {
  platform: 'truenas',
  platformLabel: 'TrueNAS',
  name: 'scrutiny',
  version: '1.3.17',
}
const update = (over: Partial<AppUpdate>): AppUpdate => ({
  stack: 'ix-scrutiny',
  platform: 'truenas',
  platformLabel: 'TrueNAS',
  name: 'scrutiny',
  version: '1.3.17',
  status: 'update_available',
  latestVersion: '1.3.21',
  ...over,
})

describe('latestLabel', () => {
  it('adds the upstream version when the platform reports it', () => {
    expect(latestLabel(update({}))).toBe('1.3.21')
    expect(latestLabel(update({ latestAppVersion: 'v0.10.0-omnibus' }))).toBe(
      '1.3.21 (v0.10.0-omnibus)',
    )
  })
})

describe('appVersionTitle', () => {
  it('describes the installed version and what to do about an update', () => {
    expect(appVersionTitle(app, update({ channel: 'community', hint: 'Use the Apps page' }))).toBe(
      'TrueNAS app scrutiny, version 1.3.17 (community)\n1.3.21 is available.\nUse the Apps page',
    )
    expect(appVersionTitle(app, update({ status: 'up_to_date' }))).toMatch(/Up to date/)
    expect(appVersionTitle(app, update({ status: 'skipped', message: 'not listed' }))).toMatch(
      /not listed/,
    )
    expect(appVersionTitle(app, undefined)).toBe('TrueNAS app scrutiny, version 1.3.17')
  })
})
