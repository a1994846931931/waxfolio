import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import multer from 'multer'
import { attachUser, enforceLogin } from './auth/middleware.js'
import { resolveAuthMode } from './auth/authService.js'
import { resolveViewerWatermarkLabel } from './auth/watermarkLabel.js'
import { config } from './config.js'
import { authRouter } from './http/authRouter.js'
import { filesRouter } from './http/filesRouter.js'
import { foldersRouter } from './http/foldersRouter.js'
import { settingsRouter } from './http/settingsRouter.js'
import { workspacesRouter } from './http/workspacesRouter.js'
import { getSettingsResponse } from './storage/settingsStore.js'
import { listWorkspaces } from './storage/workspaceStore.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const publicDir = path.resolve(__dirname, '../public')
const pdfjsDir = path.resolve(__dirname, '../node_modules/pdfjs-dist/build')
const cropperDir = path.resolve(__dirname, '../node_modules/cropperjs/dist')

export function createApp() {
  const app = express()
  const prefix = config.publicPathPrefix

  app.disable('x-powered-by')
  app.set('trust proxy', 1)

  const base = express.Router()

  // Logo upload still arrives once as a small PNG data URL in PATCH; not stored in JSON.
  base.use(express.json({ limit: '256kb' }))
  base.use(attachUser)

  base.get('/health', (_req, res) => {
    res.json({ ok: true })
  })

  base.use('/api/auth', authRouter)

  base.get('/api/config', (req, res) => {
    const { settings, effective } = getSettingsResponse()
    const authMode = resolveAuthMode()
    res.json({
      watermarkLabel: resolveViewerWatermarkLabel(effective.watermarkLabel, {
        mode: authMode,
        user: req.user,
      }),
      title: settings.brand.title,
      logoUrl: settings.brand.logoUrl,
      settings,
      effective,
      authMode,
      // Discoverable now; membership / apply comes later.
      workspaces: listWorkspaces(),
    })
  })

  base.get(['/login', '/login.html'], (_req, res) => {
    res.sendFile(path.join(publicDir, 'login.html'))
  })

  base.use(enforceLogin)

  base.use('/api/workspaces', workspacesRouter)
  base.use('/api/settings', settingsRouter)
  base.use('/api/folders', foldersRouter)
  base.use('/api/files', filesRouter)
  base.use('/vendor/pdfjs', express.static(pdfjsDir, { maxAge: '7d', fallthrough: false }))
  base.use('/vendor/cropperjs', express.static(cropperDir, { maxAge: '7d', fallthrough: false }))
  base.use(express.static(publicDir))

  base.get('/', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'))
  })

  base.get(['/admin', '/admin.html'], (_req, res) => {
    res.sendFile(path.join(publicDir, 'admin.html'))
  })

  base.get(['/settings', '/settings.html'], (_req, res) => {
    res.sendFile(path.join(publicDir, 'settings.html'))
  })

  // Listen at root so a reverse proxy can strip PUBLIC_PATH_PREFIX.
  // Dual-mount under the prefix for preserve-prefix proxies.
  app.use(base)
  if (prefix) {
    app.use(prefix, base)
  }

  app.use(
    (
      err: Error & { code?: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      if (err instanceof multer.MulterError || err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'file_too_large' })
        return
      }
      console.error('[http]', err)
      res.status(500).json({ error: 'internal' })
    },
  )

  return app
}
