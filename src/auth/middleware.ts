import type { NextFunction, Request, Response } from 'express'
import { config } from '../config.js'
import {
  buildSessionCookie,
  cookieSecureFromRequest,
  isSsoEnforced,
  resolveAuthFromRequest,
} from './authService.js'
import type { AuthUser } from './types.js'

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser | null
    }
  }
}

function withPrefix(path: string): string {
  const prefix = config.publicPathPrefix
  if (!prefix) return path.startsWith('/') ? path : `/${path}`
  const p = path.startsWith('/') ? path : `/${path}`
  return `${prefix}${p}`
}

export function attachUser(req: Request, res: Response, next: NextFunction): void {
  const { user, token, renewed } = resolveAuthFromRequest(req, { touch: true })
  req.user = user
  if (renewed && token) {
    const cookie = buildSessionCookie(token, { secure: cookieSecureFromRequest(req) })
    res.append('Set-Cookie', cookie)
  }
  next()
}

function isPublicPath(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/'
  if (p === '/health') return true
  if (p === '/login' || p === '/login.html') return true
  if (p === '/open-browser') return true
  if (p.startsWith('/api/auth')) return true
  if (p === '/api/config') return true
  if (p === '/api/settings/logo' || p.startsWith('/api/settings/logo')) return true
  if (p.startsWith('/vendor/')) return true
  if (p.startsWith('/assets/')) return true
  if (/\.(js|css|png|jpe?g|gif|ico|svg|webp|woff2?|ttf|eot|map)$/i.test(p)) return true
  return false
}

function wantsJson(req: Request): boolean {
  const p = req.path || ''
  if (p.startsWith('/api/')) return true
  const accept = String(req.headers.accept || '')
  if (accept.includes('application/json') && !accept.includes('text/html')) return true
  return String(req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest'
}

function buildLoginRedirectUrl(req: Request): string {
  const loginPath = withPrefix('/login')
  let redirectTarget = String(req.originalUrl || req.url || '/')
  const prefix = config.publicPathPrefix
  if (prefix && !redirectTarget.startsWith(prefix) && !redirectTarget.startsWith('http')) {
    redirectTarget = withPrefix(redirectTarget)
  }
  const sp = new URLSearchParams()
  sp.set('redirect', redirectTarget)
  return `${loginPath}?${sp.toString()}`
}

export function enforceLogin(req: Request, res: Response, next: NextFunction): void {
  if (!isSsoEnforced()) return next()
  if (isPublicPath(req.path || '')) return next()
  if (req.method === 'GET' && (req.query.token || req.query.auth_error)) return next()

  if (req.user) return next()

  if (wantsJson(req)) {
    res.status(401).json({ error: 'AUTH_REQUIRED' })
    return
  }
  res.redirect(302, buildLoginRedirectUrl(req))
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (req.user) return next()
  res.status(401).json({ error: 'AUTH_REQUIRED' })
}
