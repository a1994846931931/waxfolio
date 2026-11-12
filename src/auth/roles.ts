import type { Role } from './types.js'

export const ROLES: Role[] = ['admin', 'doc_admin', 'reader', 'auditor']

const ROLE_PRESETS: Record<Role, string[]> = {
  admin: ['*'],
  doc_admin: ['files.read', 'files.write', 'folders.write'],
  reader: ['files.read'],
  auditor: ['files.read', 'audit.read'],
}

export function normalizeRole(raw: unknown): Role {
  const s = String(raw || '').trim()
  if (s === 'admin' || s === 'doc_admin' || s === 'reader' || s === 'auditor') return s
  return 'reader'
}

export function grantsForRole(role: Role): string[] {
  return ROLE_PRESETS[role].slice()
}

export function effectiveGrants(role: Role, extra: string[] = []): string[] {
  const set = new Set([...grantsForRole(role), ...extra.map((g) => String(g).trim()).filter(Boolean)])
  return [...set]
}

export function hasGrant(effective: string[], grant: string): boolean {
  if (effective.includes('*')) return true
  return effective.includes(grant)
}
