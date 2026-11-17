import type { Request } from 'express'
import { config } from '../config.js'
import { verifyBridgeToken } from './bridgeJwt.js'
import { effectiveGrants, normalizeRole } from './roles.js'
import {
  SESSION_COOKIE,
  buildClearSessionCookie,
  buildSessionCookie,
  createSession,
  destroySession,
  parseCookies,
  resolveSession,
} from './sessionStore.js'
import type { AuthMode, AuthUser, Role } from './types.js'
import { getUser, setUserRole, upsertUserOnLogin } from './userStore.js'

export type DevPersona = 'admin' | 'a' | 'b' | 'c'

export function normalizeDevPersona(raw: unknown): DevPersona {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
  // Legacy aliases: old ws_admin / member → A / B
  if (s === 'a' || s === 'user-a' || s === 'dev-a' || s === 'ws_admin') return 'a'
  if (s === 'b' || s === 'user-b' || s === 'dev-b' || s === 'member') return 'b'
  if (s === 'c' || s === 'user-c' || s === 'dev-c') return 'c'
  return 'admin'
}

export const OPEN_USER_ID = 'local-open'

export function resolveAuthMode(): AuthMode {
  const explicit = String(process.env.AUTH_MODE || '').trim().toLowerCase()
  if (explicit === 'open' || explicit === 'sso') return explicit
  return config.auth.bridgeConfigured ? 'sso' : 'open'
}

export function isDevLoginEnabled(): boolean {
  if (process.env.AUTH_DEV_LOGIN === '1') return true
  if (process.env.AUTH_DEV_LOGIN === '0') return false
  // With a real bridge configured, keep test login off unless explicitly enabled.
  if (config.auth.bridgeConfigured) return false
  return process.env.NODE_ENV !== 'production'
}

export function isSsoEnforced(): boolean {
  return resolveAuthMode() === 'sso'
}

export function cookieSecureFromRequest(req: Request): boolean {
  if (process.env.AUTH_COOKIE_SECURE === '1') return true
  if (process.env.AUTH_COOKIE_SECURE === '0') return false
  const proto = String(req.get('x-forwarded-proto') || req.protocol || '')
    .split(',')[0]
    .trim()
  return proto === 'https'
}

function toAuthUser(input: {
  id: string
  displayName: string
  role: Role
  grants?: string[]
}): AuthUser {
  const grants = Array.isArray(input.grants) ? input.grants : []
  return {
    id: input.id,
    displayName: input.displayName,
    role: input.role,
    grants,
    effectiveGrants: effectiveGrants(input.role, grants),
  }
}

export function openModeUser(): AuthUser {
  return toAuthUser({
    id: OPEN_USER_ID,
    displayName: '本地体验',
    role: 'admin',
  })
}

export function createSessionAndRecordUser(input: {
  userId: string
  displayName: string
  role?: Role
}): { token: string; user: AuthUser } {
  let role: Role = normalizeRole(config.auth.defaultRole)
  let grants: string[] = []
  try {
    const recorded = upsertUserOnLogin({
      id: input.userId,
      displayName: input.displayName,
    })
    role = recorded.role
    grants = recorded.grants || []
    if (input.role) {
      const updated = setUserRole(recorded.id, input.role)
      role = updated.role
      grants = updated.grants || []
    }
  } catch (err) {
    console.error('[auth] user upsert failed:', (err as Error).message)
    if (input.role) role = normalizeRole(input.role)
  }

  if (!config.auth.sessionSecret) {
    throw new Error('AUTH_SESSION_SECRET missing')
  }

  const { token } = createSession({
    userId: input.userId,
    displayName: input.displayName,
    role,
  })
  return {
    token,
    user: toAuthUser({
      id: input.userId,
      displayName: input.displayName,
      role,
      grants,
    }),
  }
}

export function loginFromBridgeToken(token: string): { token: string; user: AuthUser } {
  if (!config.auth.bridgeConfigured) throw new Error('AUTH_BRIDGE_NOT_CONFIGURED')
  const claims = verifyBridgeToken(token)
  return createSessionAndRecordUser({
    userId: claims.sub,
    displayName: claims.name || claims.sub,
  })
}

/**
 * Dev personas are bare identities only (no workspace lists auto-granted):
 * - admin → system admin
 * - a / b / c → ordinary users for granting workspace roles in UI
 */
export function createDevSession(personaRaw?: string): { token: string; user: AuthUser } {
  if (!isDevLoginEnabled()) throw new Error('AUTH_DEV_LOGIN_DISABLED')
  const persona = normalizeDevPersona(personaRaw)
  if (persona === 'admin') {
    return createSessionAndRecordUser({
      userId: 'dev-admin',
      displayName: '开发·系统管理员',
      role: 'admin',
    })
  }
  const label = persona.toUpperCase()
  return createSessionAndRecordUser({
    userId: `dev-${persona}`,
    displayName: `测试用户 ${label}`,
    role: 'user',
  })
}

export function buildGoLoginUrl(returnTo: string, mode = 'auto'): string | null {
  if (!config.auth.bridgeConfigured) return null
  const rt = String(returnTo || '').trim()
  if (!rt) return null
  const m = String(mode || 'auto').trim().toLowerCase()
  const params = new URLSearchParams({
    client_id: config.auth.clientId,
    return_to: rt,
    mode: m === 'in_app' || m === 'inapp' || m === 'qr' ? m : 'auto',
  })
  const goPath = config.auth.bridgeGoPath.startsWith('/')
    ? config.auth.bridgeGoPath
    : `/${config.auth.bridgeGoPath}`
  return `${config.auth.bridgeBaseUrl}${goPath}?${params.toString()}`
}

export function getUserFromRequest(req: Request): AuthUser | null {
  if (resolveAuthMode() === 'open') return openModeUser()

  const cookies = parseCookies(req.headers.cookie)
  const token = cookies[SESSION_COOKIE]
  if (!token) return null
  const resolved = resolveSession(token, { touch: true })
  if (!resolved) return null

  const stored = getUser(resolved.session.userId)
  if (stored?.disabled) return null

  const role = stored ? stored.role : resolved.session.role
  const grants = stored?.grants || []
  const displayName = stored?.displayName || resolved.session.displayName
  return toAuthUser({
    id: resolved.session.userId,
    displayName,
    role,
    grants,
  })
}

export function resolveAuthFromRequest(
  req: Request,
  opts: { touch?: boolean } = {},
): { user: AuthUser | null; token: string | null; renewed: boolean } {
  if (resolveAuthMode() === 'open') {
    return { user: openModeUser(), token: null, renewed: false }
  }
  const cookies = parseCookies(req.headers.cookie)
  const token = cookies[SESSION_COOKIE] || null
  if (!token) return { user: null, token: null, renewed: false }
  const resolved = resolveSession(token, { touch: opts.touch !== false })
  if (!resolved) return { user: null, token, renewed: false }
  const stored = getUser(resolved.session.userId)
  if (stored?.disabled) return { user: null, token, renewed: false }
  const user = toAuthUser({
    id: resolved.session.userId,
    displayName: stored?.displayName || resolved.session.displayName,
    role: stored ? stored.role : resolved.session.role,
    grants: stored?.grants || [],
  })
  return { user, token, renewed: resolved.renewed }
}

export function logoutRequest(req: Request): void {
  const cookies = parseCookies(req.headers.cookie)
  const token = cookies[SESSION_COOKIE]
  if (token) destroySession(token)
}

export {
  SESSION_COOKIE,
  buildSessionCookie,
  buildClearSessionCookie,
}
