import type { SettingsStore } from '../db/settings'
import type { Logger } from '../lib/logger'

/** What a platform can look at to recognise one of its apps: an external compose project. */
export interface ExternalProject {
  /** Compose project name. */
  name: string
  /** `com.docker.compose.project.working_dir` of its containers. */
  workingDir?: string
  /** `com.docker.compose.project.config_files` of its containers. */
  configFiles?: string
  labels: Record<string, string>
}

/** An app a platform recognised in an external project. */
export interface DetectedApp {
  /** The app's name on the platform. */
  name: string
  /** Installed app version. */
  version: string
}

/** The newest version a platform offers for an app. */
export interface LatestApp {
  status: 'found'
  version: string
  /** Version of the upstream software in `version`, when the platform reports it. */
  appVersion?: string
  /** Catalog section the app was found in (a train, channel…). */
  channel?: string
  /** Page about the app on the platform. */
  link?: string
  /** How to update the app on its platform. */
  hint?: string
  /** When the platform's data was last refreshed. */
  checkedAt?: number
}

/** Why a platform has no newest version for an app. */
export interface LatestUnknown {
  status: 'skipped' | 'error'
  message: string
  checkedAt?: number
}

/**
 * A platform that installs compose apps outside stacky and versions them itself (a NAS app
 * catalog, for example). Stacky core only talks to this interface; each platform lives in
 * its own folder under `platforms/` and is registered in `platforms/index.ts`.
 */
export interface AppPlatform {
  /** Stable id, e.g. `truenas`; also the `STACKY_APP_PLATFORMS` value. */
  id: string
  /** Display name. */
  label: string
  /** Recognises one of its apps in an external project. Pure: no I/O. */
  detect(project: ExternalProject): DetectedApp | undefined
  /**
   * Refreshes whatever `latest` answers from (a catalog, an API…). Called by the update checker
   * before each check; `force` is set for a full manual check. Implementations throttle themselves.
   */
  refresh?(force: boolean): Promise<void>
  /** The newest version on offer for a detected app, from what `refresh` cached. No I/O. */
  latest(app: DetectedApp): LatestApp | LatestUnknown
}

/** What the registry hands every platform factory. */
export interface PlatformContext {
  settings: Pick<SettingsStore, 'get' | 'set'>
  logger: Logger
  env: NodeJS.ProcessEnv
}
