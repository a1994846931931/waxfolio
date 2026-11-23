import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import multer from 'multer'
import { attachUser, enforceLogin } from './auth/middleware.js'
import { resolveAuthMode } from './auth/authService.js'
import { resolveViewerWatermarkLabel } from './auth/watermarkLabel.js'
import {
  canManageAnyWorkspace,
  getWorkspaceAccess,
  isSystemAdmin,
} from './auth/workspaceAccess.js'
import { config, getWecomMessagePublicStatus } from './config.js'
import { renderOpenBrowserPage } from './notify/openBrowserPage.js'
import { isAllowedAppUrl } from './notify/publicUrl.js'
import { authRouter } from './http/authRouter.js'
import { filesRouter } from './http/filesRouter.js'
import { foldersRouter } from './http/foldersRouter.js'
import { settingsRouter } from './http/settingsRouter.js'
import { systemRouter } from './http/systemRouter.js'
import { usersRouter } from './http/usersRouter.js'
import { workspacesRouter } from './http/workspacesRouter.js'
import { findPendingJoinRequest } from './storage/membershipStore.js'
import { getSettings, getSettingsResponse } from './storage/settingsStore.js'
import { listWorkspaces } from './storage/workspaceStore.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const publicDir = path.resolve(__dirname, '../public')
const pdfjsDir = path.resolve(__dirname, '../node_modules/pdfjs-dist/build')
const cropperDir = path.resolve(__dirname, '../node_modules/cropperjs/dist')
const xlsxDir = path.resolve(__dirname, '../node_modules/xlsx/dist')
const jszipDir = path.resolve(__dirname, '../node_modules/jszip/dist')
const docxPreviewDir = path.resolve(__dirname, '../node_modules/docx-preview/dist')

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
    const workspaces = listWorkspaces().map((ws) => {
      const access = getWorkspaceAccess(req.user, ws.id)
      const pendingJoin =
        req.user && access.canApply
          ? findPendingJoinRequest(ws.id, req.user.id, 'join')
          : null
      const pendingAdmin =
        req.user && access.canApplyAdmin
          ? findPendingJoinRequest(ws.id, req.user.id, 'become_admin')
          : null
      const { adminIds: _a, readerIds: _r, ...publicWs } = ws
      return {
        ...publicWs,
        myRole: access.myRole,
        canRead: access.canRead,
        canWrite: access.canWrite,
        canManageMembers: access.canManageMembers,
        hasAdmin: access.hasAdmin,
        canApply: access.canApply,
        canApplyAdmin: access.canApplyAdmin,
        joinRequestPending: Boolean(pendingJoin),
        adminRequestPending: Boolean(pendingAdmin),
        adminCount: ws.adminIds.length,
        readerCount: ws.readerIds.length,
      }
    })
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
      isSystemAdmin: isSystemAdmin(req.user),
      canManageAnyWorkspace: canManageAnyWorkspace(req.user),
      workspaces,
      ...(isSystemAdmin(req.user)
        ? { wecomMessage: getWecomMessagePublicStatus() }
        : {}),
    })
  })

  base.get(['/login', '/login.html'], (_req, res) => {
    res.sendFile(path.join(publicDir, 'login.html'))
  })

  /**
   * WeCom card clicks land here (in-app webview). Prompts copy-to-browser;
   * WeCom cannot open the system browser by default. Public: no session required.
   */
  base.get('/open-browser', (req, res) => {
    const raw = typeof req.query.u === 'string' ? req.query.u.trim() : ''
    if (!raw || !isAllowedAppUrl(raw)) {
      res.status(400).type('html').send(
        '<!DOCTYPE html><meta charset="utf-8"><title>无效链接</title><p>链接无效或不属于本站。</p>',
      )
      return
    }
    const appTitle = (getSettings().brand.title || '').trim() || 'waxfolio'
    res.type('html').send(renderOpenBrowserPage({ targetUrl: raw, appTitle }))
  })

  base.use(enforceLogin)

  base.use('/api/workspaces', workspacesRouter)
  base.use('/api/settings', settingsRouter)
  base.use('/api/system', systemRouter)
  base.use('/api/users', usersRouter)
  base.use('/api/folders', foldersRouter)
  base.use('/api/files', filesRouter)
  base.use('/vendor/pdfjs', express.static(pdfjsDir, { maxAge: '7d', fallthrough: false }))
  base.use('/vendor/cropperjs', express.static(cropperDir, { maxAge: '7d', fallthrough: false }))
  base.use('/vendor/xlsx', express.static(xlsxDir, { maxAge: '7d', fallthrough: false }))
  base.use('/vendor/jszip', express.static(jszipDir, { maxAge: '7d', fallthrough: false }))
  base.use('/vendor/docx-preview', express.static(docxPreviewDir, { maxAge: '7d', fallthrough: false }))

  function withPublicPath(p: string): string {
    const prefix = config.publicPathPrefix
    const pathPart = p.startsWith('/') ? p : `/${p}`
    return prefix ? `${prefix}${pathPart}` : pathPart
  }

  base.get('/', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'))
  })

  base.get(['/admin', '/admin.html'], (_req, res) => {
    res.sendFile(path.join(publicDir, 'admin.html'))
  })

  base.get(['/me', '/me.html'], (_req, res) => {
    res.sendFile(path.join(publicDir, 'me.html'))
  })

  // System settings: system admin only (open mode counts as admin).
  base.get(['/settings', '/settings.html'], (req, res) => {
    if (!isSystemAdmin(req.user)) {
      res.redirect(302, withPublicPath('/'))
      return
    }
    res.sendFile(path.join(publicDir, 'settings.html'))
  })

  // Block direct static fetch of settings.html for non-admins.
  base.use((req, res, next) => {
    const p = (req.path || '').replace(/\/+$/, '') || '/'
    if (
      (p === '/settings.html' || p === '/settings') &&
      !isSystemAdmin(req.user)
    ) {
      res.redirect(302, withPublicPath('/'))
      return
    }
    next()
  })

  base.use(express.static(publicDir))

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
