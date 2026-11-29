import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import type { AppUpdate, ImageUpdate, UpdatesSummary } from '@stacky/shared'
import { selfQuery } from '@/hooks/use-self'
import { api } from '@/lib/api'
import { liveSocket } from '@/lib/ws'

export const updatesQuery = {
  queryKey: ['updates'] as const,
  queryFn: () => api.get<UpdatesSummary>('/api/updates'),
  staleTime: Infinity,
}

/** Keeps the `updates` query in sync with the live websocket topic. Mount once. */
export function useLiveUpdatesBridge() {
  const qc = useQueryClient()
  useEffect(
    () =>
      liveSocket.subscribe('updates', (msg) => {
        if (msg.type === 'updates') qc.setQueryData(updatesQuery.queryKey, msg.summary)
        // a newer stacky release was found: refresh the banner along with the image badge
        else if (msg.type === 'self') void qc.invalidateQueries({ queryKey: selfQuery.queryKey })
      }),
    [qc],
  )
}

export function useUpdates() {
  const query = useQuery(updatesQuery)
  const byRef = useMemo(
    () => new Map((query.data?.updates ?? []).map((u) => [u.ref, u])),
    [query.data],
  )
  /** App versions of external stacks, by stack name. */
  const byStack = useMemo(
    () => new Map<string, AppUpdate>((query.data?.apps ?? []).map((a) => [a.stack, a])),
    [query.data],
  )
  return { ...query, byRef, byStack }
}

/** An update that should be shown (available and not ignored). */
export function isActionable(u: ImageUpdate | undefined): u is ImageUpdate {
  return !!u && u.status === 'update_available' && !u.ignored
}

export function checkForUpdates(refs?: string[]) {
  return api.post<UpdatesSummary>('/api/updates/check', { refs })
}
