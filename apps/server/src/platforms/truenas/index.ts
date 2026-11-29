import type { AppPlatform, PlatformContext } from '../types'
import { CATALOG_URL, TrueNasCatalog } from './catalog'
import { detectTrueNasApp } from './detect'

/**
 * TrueNAS SCALE apps (24.10+, docker compose based). The installed version comes from the
 * path TrueNAS renders the app's compose file to; the newest one from TrueNAS's public app
 * catalog (`STACKY_TRUENAS_CATALOG_URL` points elsewhere, e.g. a mirror).
 */
export function trueNasPlatform(
  { settings, logger, env }: PlatformContext,
  fetchImpl: typeof fetch = fetch,
): AppPlatform {
  const catalog = new TrueNasCatalog(
    settings,
    logger,
    env.STACKY_TRUENAS_CATALOG_URL?.trim() || CATALOG_URL,
    fetchImpl,
  )
  return {
    id: 'truenas',
    label: 'TrueNAS',
    detect: detectTrueNasApp,
    refresh: (force) => catalog.refresh(force),
    latest: (app) => catalog.latest(app),
  }
}
