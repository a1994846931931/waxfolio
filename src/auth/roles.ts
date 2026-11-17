import type { Role } from './types.js'

export const ROLES: Role[] = ['admin', 'user']

const ROLE_PRESETS: Record<Role, string[]> = {
  admin: ['*'],
  user: ['files.read'],
}

/** Legacy roles from earlier builds → current global role. */
const LEGACY_ROLE_MAP: Record<string, Role> = {
  admin: 'admin',
  user: 'user',
  doc_admin: 'user',
  reader: 'user',
  auditor: 'user',
}

export function normalizeRole(raw: unknown): Role {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
  if (s === 'admin') return 'admin'
  if (LEGACY_ROLE_MAP[s]) return LEGACY_ROLE_MAP[s]
  return 'user'
}

/** Map a legacy stored role to a workspace list role (migration helpers). */
export function legacyToWorkspaceRole(raw: unknown): 'workspace_admin' | 'reader' | null {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
  if (s === 'admin') return null
  if (s === 'doc_admin' || s === 'workspace_admin') return 'workspace_admin'
  if (s === 'reader' || s === 'auditor' || s === 'user' || s === 'member') return 'reader'
  return 'reader'
}

export function grantsForRole(role: Role): string[] {
  return ROLE_PRESETS[role].slice()
}

export function effectiveGrants(role: Role, extra: string[] = []): string[] {
  const set = new Set([
    ...grantsForRole(role),
    ...extra.map((g) => String(g).trim()).filter(Boolean),
  ])
  return [...set]
}

export function hasGrant(effective: string[], grant: string): boolean {
  if (effective.includes('*')) return true
  return effective.includes(grant)
}
