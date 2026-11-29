import { ArrowUp, Package } from 'lucide-react'
import type { AppUpdate, StackApp } from '@stacky/shared'
import { cn } from '@/lib/utils'
import { updateKindMeta } from './update-badge'

/** The newest version text of an app update: `1.3.21 (v0.10.0-omnibus)`. */
export function latestLabel(update: AppUpdate): string {
  const v = update.latestVersion ?? ''
  return update.latestAppVersion ? `${v} (${update.latestAppVersion})` : v
}

/** Tooltip text for an app's version chip. */
export function appVersionTitle(app: StackApp, update: AppUpdate | undefined): string {
  const lines = [`${app.platformLabel} app ${app.name}, version ${app.version}`]
  if (update?.channel) lines[0] += ` (${update.channel})`
  if (update?.status === 'update_available') {
    lines.push(`${latestLabel(update)} is available.`)
    lines.push(update.hint ?? 'Update it from the platform that installed it.')
  } else if (update?.status === 'up_to_date') lines.push('Up to date.')
  else if (update?.message) lines.push(update.message)
  return lines.join('\n')
}

/**
 * The version of an external stack that another platform installed (a NAS app, for example),
 * with the newest version that platform offers. Stacky can't update these, so the badge links
 * to the app's page on its platform instead of opening the update dialog.
 */
export function AppVersion({
  app,
  update,
  className,
}: {
  app: StackApp
  update: AppUpdate | undefined
  className?: string
}) {
  const title = appVersionTitle(app, update)
  const available = update?.status === 'update_available'
  const meta = available && update.kind ? updateKindMeta(update.kind) : undefined
  return (
    <span
      className={cn('inline-flex flex-wrap items-center gap-1.5 text-sm', className)}
      data-testid="app-version"
    >
      <span
        className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1"
        title={title}
      >
        <Package className="text-muted-foreground size-3.5" />
        <span className="text-muted-foreground">{app.platformLabel} app</span>
        <span className="font-medium">{app.name}</span>
        <span className="font-mono text-xs">{app.version}</span>
        {(update?.status === 'error' || update?.status === 'skipped') && (
          <span className="text-muted-foreground text-xs">· version check unavailable</span>
        )}
      </span>
      {available && update.latestVersion && (
        <a
          href={update.link}
          target="_blank"
          rel="noreferrer"
          title={title}
          aria-label={`${app.platformLabel} app update available: ${latestLabel(update)}`}
          className={cn(
            'inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-xs font-semibold shadow-sm transition-opacity hover:opacity-85',
            meta?.className ?? 'bg-primary text-primary-foreground',
            !update.link && 'pointer-events-none',
          )}
        >
          <ArrowUp className="size-3" strokeWidth={3} />
          {latestLabel(update)}
        </a>
      )}
    </span>
  )
}
