import { Router } from 'express'
import { config } from '../config.js'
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
  resolveAuthMode,
} from '../auth/authService.js'
import { parseCookies } from '../auth/sessionStore.js'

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

authRouter.get('/status', (req, res) => {
  const mode = resolveAuthMode()
  res.json({
    mode,
    authenticated: Boolean(req.user),
    user: req.user || null,
    bridgeConfigured: config.auth.bridgeConfigured,
    devLoginEnabled: isDevLoginEnabled(),
  })
})

authRouter.get('/me', (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'AUTH_REQUIRED' })
    return
  }
  res.json({
    user: req.user,
    mode: resolveAuthMode(),
    devLoginEnabled: isDevLoginEnabled(),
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
    const role = String(req.body?.role || 'admin')
    const { token, user } = createDevSession(role)
    res.append(
      'Set-Cookie',
      buildSessionCookie(token, { secure: cookieSecureFromRequest(req) }),
    )
    res.json({ user, mode: resolveAuthMode() })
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
