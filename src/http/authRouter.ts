import { Router } from 'express'
import { config, getWecomMessagePublicStatus } from '../config.js'
import {
  SESSION_COOKIE,
  buildClearSessionCookie,
  buildGoLoginUrl,
  buildSessionCookie,
  cookieSecureFromRequest,
  createDevSession,
  isDevLoginEnabled,
  loginFromBridgeToken,
  logoutRequest,
  normalizeDevPersona,
  resolveAuthMode,
} from '../auth/authService.js'
import { parseCookies } from '../auth/sessionStore.js'
import {
  canManageAnyWorkspace,
  getWorkspaceAccess,
  isSystemAdmin,
} from '../auth/workspaceAccess.js'
import {
  findPendingJoinRequest,
  listJoinRequestsForUser,
  markApplicantRequestsSeen,
  requestNeedsApplicantAttention,
  summarizeApplicantAttention,
  summarizePlatformAttention,
  summarizeWorkspaceAdminAttention,
} from '../storage/membershipStore.js'
import { getWorkspace, listWorkspaces } from '../storage/workspaceStore.js'
import { requireAuth } from '../auth/middleware.js'

export const authRouter = Router()

function absoluteUrl(req: { protocol: string; get(name: string): string | undefined }, pathOrUrl: string): string {
  const raw = String(pathOrUrl || '').trim()
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw
  const configured = config.baseUrl.replace(/\/$/, '')
  const prefix = config.publicPathPrefix
  const path = raw.startsWith('/') ? raw : `/${raw}`
  const withPref = path.startsWith(prefix) || !prefix ? path : `${prefix}${path}`
  if (configured) return `${configured}${withPref}`
  const proto = String(req.get('x-forwarded-proto') || req.protocol || 'http')
    .split(',')[0]
    .trim()
  const host = String(req.get('x-forwarded-host') || req.get('host') || 'localhost')
    .split(',')[0]
    .trim()
  return `${proto}://${host}${withPref}`
}

function stripAuthQuery(urlStr: string): string {
  try {
    const u = new URL(urlStr)
    u.searchParams.delete('token')
    u.searchParams.delete('auth_error')
    const qs = u.searchParams.toString()
    return `${u.origin}${u.pathname}${qs ? `?${qs}` : ''}`
  } catch {
    return urlStr
  }
}

function appendAuthError(urlStr: string, code: string): string {
  try {
    const u = new URL(urlStr)
    u.searchParams.set('auth_error', code)
    return u.toString()
  } catch {
    return urlStr
  }
}

function defaultRedirect(req: { protocol: string; get(name: string): string | undefined }): string {
  const prefix = config.publicPathPrefix || ''
  return absoluteUrl(req, `${prefix}/` || '/')
}

function devPersonaForUser(user: { id: string } | null | undefined): string | null {
  if (!user) return null
  if (user.id === 'dev-admin') return 'admin'
  if (user.id === 'dev-a') return 'a'
  if (user.id === 'dev-b') return 'b'
  if (user.id === 'dev-c') return 'c'
  // legacy
  if (user.id === 'dev-ws_admin') return 'a'
  if (user.id === 'dev-member') return 'b'
  return null
}

function workspacePermissionsFor(user: Express.Request['user']) {
  return listWorkspaces().map((ws) => {
    const access = getWorkspaceAccess(user, ws.id)
    const pendingJoin =
      user && access.canApply ? findPendingJoinRequest(ws.id, user.id, 'join') : null
    const pendingAdmin =
      user && access.canApplyAdmin
        ? findPendingJoinRequest(ws.id, user.id, 'become_admin')
        : null
    return {
      id: ws.id,
      name: ws.name,
      myRole: access.myRole,
      canRead: access.canRead,
      canWrite: access.canWrite,
      canManageMembers: access.canManageMembers,
      hasAdmin: access.hasAdmin,
      canApply: access.canApply,
      canApplyAdmin: access.canApplyAdmin,
      joinRequestPending: Boolean(pendingJoin),
      adminRequestPending: Boolean(pendingAdmin),
    }
  })
}

authRouter.get('/status', (req, res) => {
  const mode = resolveAuthMode()
  const sysAdmin = isSystemAdmin(req.user)
  const attention = req.user
    ? summarizeApplicantAttention(req.user.id)
    : { pending: 0, unresolvedOutcome: 0, total: 0 }
  const settingsAttention = sysAdmin
    ? summarizePlatformAttention()
    : { pendingBecomeAdmin: 0, total: 0 }
  const canManage = canManageAnyWorkspace(req.user)
  const adminAttention =
    mode === 'open' || canManage
      ? summarizeWorkspaceAdminAttention(mode === 'open' ? null : req.user?.id)
      : { pendingJoin: 0, total: 0, byWorkspace: {} }
  res.json({
    mode,
    authenticated: Boolean(req.user),
    user: req.user || null,
    bridgeConfigured: config.auth.bridgeConfigured,
    devLoginEnabled: isDevLoginEnabled(),
    isSystemAdmin: sysAdmin,
    canManageAnyWorkspace: canManage,
    devPersona: devPersonaForUser(req.user),
    meAttention: attention,
    settingsAttention,
    adminAttention,
    // Safe flags for workspace-admin add-member notify checkbox (no secrets).
    ...(mode === 'open' || canManage || sysAdmin
      ? { wecomMessage: getWecomMessagePublicStatus() }
      : {}),
  })
})

authRouter.get('/me', (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'AUTH_REQUIRED' })
    return
  }
  const requests = listJoinRequestsForUser(req.user.id).map((r) => {
    const ws = getWorkspace(r.workspaceId)
    return {
      ...r,
      workspaceName: ws?.name || r.workspaceId,
      workspaceArchived: Boolean(ws?.archivedAt),
      needsAttention: requestNeedsApplicantAttention(r),
    }
  })
  res.json({
    user: req.user,
    mode: resolveAuthMode(),
    devLoginEnabled: isDevLoginEnabled(),
    isSystemAdmin: isSystemAdmin(req.user),
    canManageAnyWorkspace: canManageAnyWorkspace(req.user),
    devPersona: devPersonaForUser(req.user),
    workspaces: workspacePermissionsFor(req.user),
    requests,
    meAttention: summarizeApplicantAttention(req.user.id),
  })
})

/** Applicant acknowledges resolved outcomes (approved / rejected). */
authRouter.post('/me/requests/seen', requireAuth, (req, res) => {
  const n = markApplicantRequestsSeen(req.user!.id)
  res.json({
    marked: n,
    meAttention: summarizeApplicantAttention(req.user!.id),
  })
})

authRouter.get('/login-url', (req, res) => {
  const mode = resolveAuthMode()
  if (mode === 'open') {
    res.status(400).json({ error: 'AUTH_MODE_OPEN' })
    return
  }
  if (!config.auth.bridgeConfigured) {
    res.status(503).json({ error: 'AUTH_BRIDGE_NOT_CONFIGURED' })
    return
  }
  const redirect = String(req.query.redirect || defaultRedirect(req))
  const consumePath = `${config.publicPathPrefix}/api/auth/wecom/consume`
  const consumeAbs = absoluteUrl(req, consumePath)
  const u = new URL(consumeAbs)
  u.searchParams.set('redirect', stripAuthQuery(absoluteUrl(req, redirect)))
  const loginUrl = buildGoLoginUrl(u.toString(), String(req.query.mode || 'auto'))
  if (!loginUrl) {
    res.status(503).json({ error: 'AUTH_BRIDGE_NOT_CONFIGURED' })
    return
  }
  res.json({ loginUrl })
})

authRouter.get('/wecom/consume', (req, res) => {
  const redirectRaw = String(req.query.redirect || defaultRedirect(req))
  const redirect = stripAuthQuery(absoluteUrl(req, redirectRaw))
  const authError = String(req.query.auth_error || '').trim()
  if (authError) {
    res.redirect(302, appendAuthError(redirect, authError))
    return
  }
  const token = String(req.query.token || '').trim()
  if (!token) {
    res.redirect(302, appendAuthError(redirect, 'missing_token'))
    return
  }
  try {
    const { token: sessionToken } = loginFromBridgeToken(token)
    res.append(
      'Set-Cookie',
      buildSessionCookie(sessionToken, { secure: cookieSecureFromRequest(req) }),
    )
    res.redirect(302, redirect)
  } catch (err) {
    const code = (err as Error).message || 'AUTH_TOKEN_INVALID'
    const safe =
      code === 'AUTH_BRIDGE_NOT_CONFIGURED' || code === 'AUTH_TOKEN_INVALID'
        ? code
        : 'AUTH_TOKEN_INVALID'
    console.error('[auth] consume failed:', safe)
    res.redirect(302, appendAuthError(redirect, safe))
  }
})

authRouter.post('/dev-login', (req, res) => {
  if (!isDevLoginEnabled()) {
    res.status(403).json({ error: 'AUTH_DEV_LOGIN_DISABLED' })
    return
  }
  try {
    const persona = normalizeDevPersona(req.body?.role || req.body?.persona || 'admin')
    const { token, user } = createDevSession(persona)
    res.append(
      'Set-Cookie',
      buildSessionCookie(token, { secure: cookieSecureFromRequest(req) }),
    )
    res.json({
      user,
      mode: resolveAuthMode(),
      persona,
      isSystemAdmin: isSystemAdmin(user),
      canManageAnyWorkspace: canManageAnyWorkspace(user),
    })
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'dev_login_failed' })
  }
})

authRouter.post('/logout', (req, res) => {
  logoutRequest(req)
  res.append(
    'Set-Cookie',
    buildClearSessionCookie({ secure: cookieSecureFromRequest(req) }),
  )
  res.json({ ok: true, mode: resolveAuthMode() })
})

/** Optional: clear cookie helper for GET logout links */
authRouter.get('/logout', (req, res) => {
  const cookies = parseCookies(req.headers.cookie)
  if (cookies[SESSION_COOKIE]) logoutRequest(req)
  res.append(
    'Set-Cookie',
    buildClearSessionCookie({ secure: cookieSecureFromRequest(req) }),
  )
  res.redirect(302, defaultRedirect(req))
})
