import { describe, expect, it } from 'vitest'
import { detectTrueNasApp } from './detect'

const project = (over: { workingDir?: string; configFiles?: string }) => ({
  name: 'ix-scrutiny',
  labels: {},
  ...over,
})

describe('detectTrueNasApp', () => {
  it('reads the app and version from the rendered compose working dir', () => {
    expect(
      detectTrueNasApp(
        project({
          workingDir: '/mnt/.ix-apps/app_configs/scrutiny/versions/1.3.17/templates/rendered',
        }),
      ),
    ).toEqual({ name: 'scrutiny', version: '1.3.17' })
  })

  it('accepts a path ending at the version dir, or only the config files', () => {
    expect(
      detectTrueNasApp(project({ workingDir: '/mnt/.ix-apps/app_configs/plex/versions/1.2.3' })),
    ).toEqual({ name: 'plex', version: '1.2.3' })
    expect(
      detectTrueNasApp(
        project({
          workingDir: '/somewhere/else',
          configFiles:
            '/other.yaml,/mnt/.ix-apps/app_configs/my-app/versions/2.0.1/templates/rendered/docker-compose.yaml',
        }),
      ),
    ).toEqual({ name: 'my-app', version: '2.0.1' })
  })

  it('ignores everything else', () => {
    expect(detectTrueNasApp(project({}))).toBeUndefined()
    expect(detectTrueNasApp(project({ workingDir: '/opt/stacks/scrutiny' }))).toBeUndefined()
    expect(
      detectTrueNasApp(project({ workingDir: '/mnt/.ix-apps/app_configs/scrutiny' })),
    ).toBeUndefined()
  })
})
