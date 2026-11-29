import type { Logger } from '../../lib/logger'
import type { SettingsStore } from '../../db/settings'
import type { DetectedApp, LatestApp, LatestUnknown } from '../types'

export const CATALOG_URL = 'https://raw.githubusercontent.com/truenas/apps/master/catalog.json'
export const CATALOG_KEY = 'platforms.truenas.catalog'
/** The catalog is rebuilt a few times a day; an automatic check refetches it at most hourly. */
export const REFRESH_MS = 60 * 60_000
const TIMEOUT_MS = 30_000
/** Trains searched for an app, most preferred first; other trains follow in catalog order. */
const TRAINS = ['stable', 'community', 'enterprise', 'test', 'dev']
const HINT = 'Update it from the Apps page in TrueNAS'

/** What is kept of an app's catalog entry. */
export interface CatalogEntry {
  latest: string
  appVersion?: string
  link?: string
}

/** The cached catalog, as saved in Settings. */
export interface CachedCatalog {
  /** train -> app -> entry */
  trains: Record<string, Record<string, CatalogEntry>>
  etag?: string
  /** When the catalog was last fetched (or confirmed unchanged). */
  fetchedAt?: number
  /** Why the last refresh failed; cleared by a successful one. */
  error?: string
  /** When the last refresh was attempted, successful or not. */
  attemptedAt?: number
}

interface RawEntry {
  latest_version?: unknown
  latest_app_version?: unknown
  sources?: unknown
}

/** Keeps the three fields stacky needs from TrueNAS's ~1.6 MB `catalog.json`. */
export function slimCatalog(raw: unknown): CachedCatalog['trains'] {
  if (!raw || typeof raw !== 'object') throw new Error('catalog is not a JSON object')
  const trains: CachedCatalog['trains'] = {}
  for (const [train, apps] of Object.entries(raw as Record<string, unknown>)) {
    if (!apps || typeof apps !== 'object') continue
    const out: Record<string, CatalogEntry> = {}
    for (const [name, entry] of Object.entries(apps as Record<string, RawEntry>)) {
      if (typeof entry?.latest_version !== 'string') continue
      const link = Array.isArray(entry.sources)
        ? entry.sources.find(
            (s): s is string => typeof s === 'string' && s.includes('apps.truenas.com'),
          )
        : undefined
      out[name] = {
        latest: entry.latest_version,
        ...(typeof entry.latest_app_version === 'string'
          ? { appVersion: entry.latest_app_version }
          : {}),
        ...(link ? { link } : {}),
      }
    }
    trains[train] = out
  }
  return trains
}

/** TrueNAS's public app catalog, fetched from GitHub and cached in Settings. */
export class TrueNasCatalog {
  private refreshing: Promise<void> | undefined

  constructor(
    private readonly settings: Pick<SettingsStore, 'get' | 'set'>,
    private readonly logger: Logger,
    private readonly url = CATALOG_URL,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  cached(): CachedCatalog | undefined {
    return this.settings.get<CachedCatalog>(CATALOG_KEY)
  }

  /** Refetches the catalog when it is over an hour old (or always, with `force`). */
  refresh(force = false): Promise<void> {
    const cached = this.cached()
    if (!force && cached?.attemptedAt !== undefined && this.now() - cached.attemptedAt < REFRESH_MS)
      return Promise.resolve()
    this.refreshing ??= this.fetch(cached).finally(() => (this.refreshing = undefined))
    return this.refreshing
  }

  private async fetch(cached: CachedCatalog | undefined) {
    const attemptedAt = this.now()
    try {
      const res = await this.fetchImpl(this.url, {
        headers: cached?.etag && cached.trains ? { 'If-None-Match': cached.etag } : {},
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (res.status === 304 && cached) {
        this.settings.set<CachedCatalog>(CATALOG_KEY, {
          ...cached,
          fetchedAt: attemptedAt,
          attemptedAt,
          error: undefined,
        })
        return
      }
      if (!res.ok) throw new Error(`catalog request failed: HTTP ${res.status}`)
      const trains = slimCatalog(await res.json())
      this.settings.set<CachedCatalog>(CATALOG_KEY, {
        trains,
        etag: res.headers.get('etag') ?? undefined,
        fetchedAt: attemptedAt,
        attemptedAt,
      })
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      this.logger.warn('TrueNAS catalog unavailable', { url: this.url, err: error })
      this.settings.set<CachedCatalog>(CATALOG_KEY, {
        ...(cached ?? { trains: {} }),
        error,
        attemptedAt,
      })
    }
  }

  /** The newest version of an app, from the first train that lists it. */
  latest(app: DetectedApp): LatestApp | LatestUnknown {
    const cached = this.cached()
    if (!cached?.fetchedAt) {
      return {
        status: 'error',
        message: cached?.error
          ? `TrueNAS catalog unavailable: ${cached.error}`
          : 'TrueNAS catalog not loaded yet',
        checkedAt: cached?.attemptedAt,
      }
    }
    const order = [
      ...TRAINS.filter((t) => cached.trains[t]),
      ...Object.keys(cached.trains).filter((t) => !TRAINS.includes(t)),
    ]
    for (const train of order) {
      const entry = cached.trains[train]?.[app.name]
      if (!entry) continue
      return {
        status: 'found',
        version: entry.latest,
        appVersion: entry.appVersion,
        channel: train,
        link: entry.link,
        hint: HINT,
        checkedAt: cached.fetchedAt,
      }
    }
    return {
      status: 'skipped',
      message: `"${app.name}" is not in the TrueNAS catalog (a custom app, or installed under another name)`,
      checkedAt: cached.fetchedAt,
    }
  }
}
