import { resolveAuthMode } from './auth/authService.js'
import { config, ensureDataDirs, warnWecomMessageConfig } from './config.js'
import { createApp } from './app.js'
import { migrateUserRolesOnly } from './storage/membershipStore.js'
import {
  ensureWorkspaces,
  migratePeopleFromMembershipsFile,
} from './storage/workspaceStore.js'

ensureDataDirs()
ensureWorkspaces()
migratePeopleFromMembershipsFile()
migrateUserRolesOnly()

const mode = resolveAuthMode()
if (mode === 'sso' && !config.auth.sessionSecret) {
  console.warn('[sfb] AUTH_MODE=sso but AUTH_SESSION_SECRET is empty — login will fail until set')
}
if (mode === 'sso' && !config.auth.bridgeConfigured) {
  console.warn('[sfb] AUTH_MODE=sso but bridge env is incomplete')
}
warnWecomMessageConfig()

const app = createApp()
const prefix = config.publicPathPrefix

const server = app.listen(config.port, () => {
  console.log(`[sfb] listening on http://127.0.0.1:${config.port} (app root)`)
  if (prefix) {
    console.log(`[sfb] publicPathPrefix=${prefix} (for redirects / absolute URLs; nginx may strip)`)
  }
  console.log(`[sfb] dataDir=${config.dataDir}`)
  console.log(`[sfb] authMode=${mode}`)
})

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[sfb] port ${config.port} already in use — stop the other process or change PORT in .env`)
    process.exit(1)
  }
  throw err
})
