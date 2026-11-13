import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { config } from '../config.js'
import type { Role, SessionRecord } from './types.js'

export const SESSION_COOKIE = 'sfb_sid'

const sessions = new Map<string, SessionRecord>()
let persistTimer: ReturnType<typeof setTimeout> | null = null

function sessionsPath(): string {
  return config.auth.sessionsPath
}

function loadFromDisk(): void {
  if (!config.auth.sessionPersist) return
  const file = sessionsPath()
  try {
    if (!fs.existsSync(file)) return
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as {
      sessions?: Record<string, SessionRecord>
    }
    const entries = raw?.sessions
    if (!entries || typeof entries !== 'object') return
    const now = Date.now()
    for (const [id, session] of Object.entries(entries)) {
      if (!session || typeof session !== 'object') continue
      if (!Number.isFinite(session.expiresAt) || session.expiresAt <= now) continue
      sessions.set(id, session)
    }
  } catch (err) {
    console.error('[auth] failed to load sessions:', (err as Error).message)
  }
}

function persistNow(): void {
  if (!config.auth.sessionPersist) return
  pruneExpired({ persist: false })
  const file = sessionsPath()
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const payload: { sessions: Record<string, SessionRecord> } = { sessions: {} }
    for (const [id, session] of sessions) {
      payload.sessions[id] = session
    }
    const tmp = `${file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    fs.renameSync(tmp, file)
  } catch (err) {
    console.error('[auth] failed to persist sessions:', (err as Error).message)
  }
}

function schedulePersist(): void {
  if (!config.auth.sessionPersist) return
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    persistTimer = null
    persistNow()
  }, 200)
  if (typeof persistTimer.unref === 'function') persistTimer.unref()
}

function pruneExpired(opts: { persist: boolean }): void {
  const now = Date.now()
  let changed = false
  for (const [id, session] of sessions) {
    if (session.expiresAt <= now) {
      sessions.delete(id)
      changed = true
    }
  }
  if (changed && opts.persist) schedulePersist()
}

loadFromDisk()

function signSessionId(sessionId: string): string {
  const secret = config.auth.sessionSecret
  if (!secret) throw new Error('AUTH_SESSION_SECRET missing')
  const mac = crypto.createHmac('sha256', secret).update(sessionId).digest('base64url')
  return `${sessionId}.${mac}`
}

function parseSignedToken(token: string): string | null {
  const raw = String(token || '')
  const i = raw.lastIndexOf('.')
  if (i <= 0) return null
  const sessionId = raw.slice(0, i)
  const mac = raw.slice(i + 1)
  const secret = config.auth.sessionSecret
  if (!secret || !sessionId || !mac) return null
  const expected = crypto.createHmac('sha256', secret).update(sessionId).digest('base64url')
  const a = Buffer.from(mac)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  return sessionId
}

export function createSession(input: {
  userId: string
  displayName: string
  role: Role
}): { token: string; sessionId: string } {
  const now = Date.now()
  const sessionId = crypto.randomBytes(18).toString('base64url')
  sessions.set(sessionId, {
    userId: input.userId,
    displayName: input.displayName,
    role: input.role,
    createdAt: now,
    lastTouchedAt: now,
    expiresAt: now + config.auth.sessionTtlMs,
  })
  schedulePersist()
  return { token: signSessionId(sessionId), sessionId }
}

export function destroySession(token: string): void {
  const sessionId = parseSignedToken(token)
  if (!sessionId) return
  if (sessions.delete(sessionId)) schedulePersist()
}

export function resolveSession(
  token: string,
  opts: { touch?: boolean } = {},
): { session: SessionRecord; renewed: boolean } | null {
  const sessionId = parseSignedToken(token)
  if (!sessionId) return null
  const session = sessions.get(sessionId)
  if (!session) return null
  const now = Date.now()
  if (session.expiresAt <= now) {
    sessions.delete(sessionId)
    schedulePersist()
    return null
  }
  let renewed = false
  if (opts.touch !== false) {
    const sinceTouch = now - session.lastTouchedAt
    if (sinceTouch >= config.auth.sessionTouchIntervalMs) {
      session.lastTouchedAt = now
      session.expiresAt = now + config.auth.sessionTtlMs
      renewed = true
      schedulePersist()
    }
  }
  return { session, renewed }
}

function cookiePath(): string {
  return config.publicPathPrefix || '/'
}

export function buildSessionCookie(
  token: string,
  opts: { secure: boolean; maxAgeMs?: number } = { secure: false },
): string {
  const maxAge = Math.floor((opts.maxAgeMs ?? config.auth.sessionTtlMs) / 1000)
  const parts = [
    `${SESSION_COOKIE}=${token}`,
    `Path=${cookiePath()}`,
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ]
  if (opts.secure) parts.push('Secure')
  return parts.join('; ')
}

export function buildClearSessionCookie(opts: { secure: boolean }): string {
  const parts = [
    `${SESSION_COOKIE}=`,
    `Path=${cookiePath()}`,
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ]
  if (opts.secure) parts.push('Secure')
  return parts.join('; ')
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!header) return out
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    const k = part.slice(0, i).trim()
    const v = part.slice(i + 1).trim()
    if (k) out[k] = decodeURIComponent(v)
  }
  return out
}
