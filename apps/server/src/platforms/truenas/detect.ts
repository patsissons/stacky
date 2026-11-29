import type { DetectedApp, ExternalProject } from '../types'

/** `/mnt/.ix-apps/app_configs/<app>/versions/<version>/…`: where TrueNAS renders an app's compose file. */
const APP_PATH = /\/\.ix-apps\/app_configs\/([^/]+)\/versions\/([^/]+)\//

/**
 * A TrueNAS SCALE app, recognised from the compose working dir (or config file) TrueNAS
 * renders for each installed version. The app name is the instance name the user chose,
 * which is the catalog name unless the app was installed under another name.
 */
export function detectTrueNasApp(project: ExternalProject): DetectedApp | undefined {
  for (const value of [project.workingDir, project.configFiles]) {
    for (const p of value?.split(',') ?? []) {
      const m = APP_PATH.exec(`${p.trim()}/`)
      if (m) return { name: m[1]!, version: m[2]! }
    }
  }
  return undefined
}
