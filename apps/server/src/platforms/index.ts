import type { StackApp } from '@stacky/shared'
import type { AppPlatform, ExternalProject, PlatformContext } from './types'
import { trueNasPlatform } from './truenas'

export type { AppPlatform, DetectedApp, ExternalProject, LatestApp } from './types'

/** Every built-in platform, by id. The only place that knows which platforms exist. */
const FACTORIES: Record<string, (ctx: PlatformContext) => AppPlatform> = {
  truenas: trueNasPlatform,
}

export const PLATFORM_IDS = Object.keys(FACTORIES)

/**
 * The platforms `STACKY_APP_PLATFORMS` enables: a comma list of ids, `all` (the default) or
 * `none`. Unknown ids are reported through `onUnknown` and left out.
 */
export function enabledPlatformIds(
  value: string | undefined,
  onUnknown: (id: string) => void = () => {},
): string[] {
  const ids = (value ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  if (ids.length === 0 || ids.includes('all')) return PLATFORM_IDS
  if (ids.includes('none')) return []
  return ids.filter((id) => {
    if (FACTORIES[id]) return true
    onUnknown(id)
    return false
  })
}

export function createPlatforms(ctx: PlatformContext): AppPlatform[] {
  return enabledPlatformIds(ctx.env.STACKY_APP_PLATFORMS, (id) =>
    ctx.logger.warn('unknown app platform in STACKY_APP_PLATFORMS; ignoring it', { id }),
  ).map((id) => FACTORIES[id]!(ctx))
}

/** The first platform that recognises a project, as a stack's `app`. */
export function detectApp(
  platforms: readonly AppPlatform[],
  project: ExternalProject,
): StackApp | undefined {
  for (const p of platforms) {
    const app = p.detect(project)
    if (app) return { platform: p.id, platformLabel: p.label, name: app.name, version: app.version }
  }
  return undefined
}
