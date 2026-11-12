import crypto from 'node:crypto'
import { config } from '../config.js'

export type BridgeClaims = {
  sub: string
  name?: string
  iss: string
  aud?: string
  exp: number
  iat?: number
  jti?: string
}

const consumedJtis = new Map<string, number>()

function b64url(buf: Buffer): string {
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

function fromB64url(s: string): Buffer {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4))
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64')
}

function pruneJtis(now = Date.now()): void {
  for (const [jti, exp] of consumedJtis) {
    if (exp <= now) consumedJtis.delete(jti)
  }
}

function markJti(jti: string, expSec: number): void {
  pruneJtis()
  consumedJtis.set(jti, Math.max(Date.now(), expSec * 1000) + 60_000)
}

/**
 * Verify short-lived bridge JWT. Replaceable adapter seam for other IdPs.
 */
export function verifyBridgeToken(token: string): BridgeClaims {
  const secret = config.auth.bridgeSecret
  if (!secret) throw new Error('AUTH_BRIDGE_NOT_CONFIGURED')

  const parts = String(token || '').split('.')
  if (parts.length !== 3) throw new Error('AUTH_TOKEN_INVALID')
  const [header, body, sig] = parts
  const data = `${header}.${body}`
  const expected = b64url(crypto.createHmac('sha256', secret).update(data).digest())
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error('AUTH_TOKEN_INVALID')
  }

  let claims: BridgeClaims
  try {
    claims = JSON.parse(fromB64url(body).toString('utf8')) as BridgeClaims
  } catch {
    throw new Error('AUTH_TOKEN_INVALID')
  }

  const now = Math.floor(Date.now() / 1000)
  if (!claims.sub || !claims.exp || claims.exp < now) throw new Error('AUTH_TOKEN_INVALID')
  if (claims.iss !== config.auth.bridgeIss) throw new Error('AUTH_TOKEN_INVALID')
  const expectedAud = config.auth.bridgeAud || config.auth.clientId
  if (claims.aud && expectedAud && claims.aud !== expectedAud) {
    throw new Error('AUTH_TOKEN_INVALID')
  }
  if (claims.jti) {
    const prev = consumedJtis.get(claims.jti)
    if (prev && prev > Date.now()) throw new Error('AUTH_TOKEN_INVALID')
    markJti(claims.jti, claims.exp)
  }
  return claims
}
