import { describe, expect, it } from 'vitest'
import { silentLogger } from '../../lib/logger'
import { CATALOG_KEY, REFRESH_MS, slimCatalog, TrueNasCatalog, type CachedCatalog } from './catalog'

const RAW = {
  stable: { plex: { latest_version: '1.2.0', latest_app_version: '1.41', sources: [] } },
  community: {
    scrutiny: {
      latest_version: '1.3.21',
      latest_app_version: 'v0.10.0-omnibus',
      sources: [
        'https://apps.truenas.com/catalog/scrutiny_community/',
        'https://github.com/AnalogJ/scrutiny',
      ],
      app_readme: '<h1>big</h1>',
    },
    plex: { latest_version: '9.9.9' },
    broken: { title: 'no version' },
  },
  odd: { scrutiny: { latest_version: '0.0.1' } },
}

function memorySettings() {
  const map = new Map<string, unknown>()
  return {
    map,
    get: <T>(k: string) => map.get(k) as T | undefined,
    set: <T>(k: string, v: T) => void map.set(k, JSON.parse(JSON.stringify(v))),
  }
}

function setup(responses: (() => Response)[]) {
  const settings = memorySettings()
  const calls: RequestInit[] = []
  let now = 1_000_000
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    calls.push(init)
    const next = responses.shift()
    if (!next) throw new Error('unexpected fetch')
    return next()
  }) as unknown as typeof fetch
  const catalog = new TrueNasCatalog(
    settings,
    silentLogger,
    'https://x.test/c.json',
    fetchImpl,
    () => now,
  )
  return { settings, calls, catalog, advance: (ms: number) => (now += ms), now: () => now }
}

const ok =
  (body: unknown = RAW, etag = '"v1"') =>
  () =>
    new Response(JSON.stringify(body), { status: 200, headers: { etag } })

describe('slimCatalog', () => {
  it('keeps the latest versions and the TrueNAS page of each app', () => {
    const trains = slimCatalog(RAW)
    expect(trains.community!.scrutiny).toEqual({
      latest: '1.3.21',
      appVersion: 'v0.10.0-omnibus',
      link: 'https://apps.truenas.com/catalog/scrutiny_community/',
    })
    expect(trains.community!.broken).toBeUndefined()
    expect(trains.stable!.plex).toEqual({ latest: '1.2.0', appVersion: '1.41' })
  })

  it('rejects something that is not a catalog', () => {
    expect(() => slimCatalog('nope')).toThrow(/not a JSON object/)
  })
})

describe('TrueNasCatalog', () => {
  it('reports the newest version from the preferred train', async () => {
    const { catalog } = setup([ok()])
    await catalog.refresh()
    expect(catalog.latest({ name: 'scrutiny', version: '1.3.17' })).toMatchObject({
      status: 'found',
      version: '1.3.21',
      appVersion: 'v0.10.0-omnibus',
      channel: 'community',
      link: 'https://apps.truenas.com/catalog/scrutiny_community/',
      hint: expect.stringMatching(/TrueNAS/),
    })
    // stable wins over community
    expect(catalog.latest({ name: 'plex', version: '1' })).toMatchObject({
      version: '1.2.0',
      channel: 'stable',
    })
  })

  it('skips apps the catalog does not list, and errors before it ever loaded', async () => {
    const { catalog } = setup([() => new Response('', { status: 500 })])
    expect(catalog.latest({ name: 'scrutiny', version: '1' })).toMatchObject({
      status: 'error',
      message: 'TrueNAS catalog not loaded yet',
    })
    await catalog.refresh()
    expect(catalog.latest({ name: 'scrutiny', version: '1' })).toMatchObject({
      status: 'error',
      message: expect.stringMatching(/HTTP 500/),
    })
    const loaded = setup([ok()])
    await loaded.catalog.refresh()
    expect(loaded.catalog.latest({ name: 'my-renamed-app', version: '1' })).toMatchObject({
      status: 'skipped',
      message: expect.stringMatching(/not in the TrueNAS catalog/),
    })
  })

  it('refetches at most hourly unless forced, revalidating with the etag', async () => {
    const t = setup([ok(), () => new Response(null, { status: 304 }), ok(RAW, '"v2"')])
    await t.catalog.refresh()
    await t.catalog.refresh()
    expect(t.calls).toHaveLength(1)
    t.advance(REFRESH_MS)
    await t.catalog.refresh()
    expect(t.calls).toHaveLength(2)
    expect(t.calls[1]!.headers).toEqual({ 'If-None-Match': '"v1"' })
    expect(t.settings.get<CachedCatalog>(CATALOG_KEY)).toMatchObject({
      etag: '"v1"',
      fetchedAt: t.now(),
    })
    expect(t.catalog.latest({ name: 'scrutiny', version: '1' })).toMatchObject({
      version: '1.3.21',
    })
    await t.catalog.refresh(true)
    expect(t.calls).toHaveLength(3)
    expect(t.settings.get<CachedCatalog>(CATALOG_KEY)?.etag).toBe('"v2"')
  })

  it('keeps the last catalog when a refresh fails', async () => {
    const t = setup([
      ok(),
      () => {
        throw new Error('offline')
      },
    ])
    await t.catalog.refresh()
    await t.catalog.refresh(true)
    expect(t.settings.get<CachedCatalog>(CATALOG_KEY)?.error).toBe('offline')
    expect(t.catalog.latest({ name: 'scrutiny', version: '1' })).toMatchObject({
      status: 'found',
      version: '1.3.21',
    })
  })

  it('shares one request between concurrent refreshes', async () => {
    const t = setup([ok()])
    await Promise.all([t.catalog.refresh(true), t.catalog.refresh(true)])
    expect(t.calls).toHaveLength(1)
  })
})
