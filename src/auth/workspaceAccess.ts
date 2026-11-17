import type { NextFunction, Request, Response } from 'express'
import {
  getWorkspace,
  getWorkspaceRole,
  hasWorkspaceAdmin,
  listWorkspaceAdminshipsForUser,
} from '../storage/workspaceStore.js'
import type { AuthUser, WorkspaceRole } from './types.js'
import { resolveAuthMode } from './authService.js'

export type WorkspaceAccessNeed = 'read' | 'write' | 'manage'

export type WorkspaceAccess = {
  myRole: 'system_admin' | WorkspaceRole | null
  canRead: boolean
  canWrite: boolean
  canManageMembers: boolean
  /** Workspace already has ≥1 admin. */
  hasAdmin: boolean
  /** Apply to join as reader (only when workspace has an admin). */
  canApply: boolean
  /** Apply to become the first workspace admin (only when none). */
  canApplyAdmin: boolean
}

export function isSystemAdmin(user: AuthUser | null | undefined): boolean {
  if (!user) return false
  if (resolveAuthMode() === 'open') return true
  return user.role === 'admin'
}

/**
 * Workspace capabilities come from the workspace roster only.
 * System admin is a platform role (settings / create workspace / approve become_admin)
 * and must NOT inherit workspace-admin powers.
 */
export function getWorkspaceAccess(
  user: AuthUser | null | undefined,
  workspaceId: string,
): WorkspaceAccess {
  const empty: WorkspaceAccess = {
    myRole: null,
    canRead: false,
    canWrite: false,
    canManageMembers: false,
    hasAdmin: false,
    canApply: false,
    canApplyAdmin: false,
  }

  const wsId = String(workspaceId || '').trim()
  const ws = wsId ? getWorkspace(wsId) : undefined
  const hasAdmin = Boolean(ws && !ws.archivedAt && hasWorkspaceAdmin(ws))

  // Trusted local demo: no multi-tenant boundary.
  if (resolveAuthMode() === 'open') {
    return {
      myRole: 'system_admin',
      canRead: true,
      canWrite: true,
      canManageMembers: true,
      hasAdmin,
      canApply: false,
      canApplyAdmin: false,
    }
  }

  if (!user) return { ...empty, hasAdmin }

  const platformAdmin = user.role === 'admin'

  if (!ws || ws.archivedAt) {
    return {
      ...empty,
      hasAdmin,
      myRole: platformAdmin ? 'system_admin' : null,
    }
  }

  const role = getWorkspaceRole(ws, user.id)
  if (role === 'workspace_admin') {
    return {
      myRole: 'workspace_admin',
      canRead: true,
      canWrite: true,
      canManageMembers: true,
      hasAdmin: true,
      canApply: false,
      canApplyAdmin: false,
    }
  }
  if (role === 'reader') {
    return {
      myRole: 'reader',
      canRead: true,
      canWrite: false,
      canManageMembers: false,
      hasAdmin,
      canApply: false,
      // Orphan workspace: readers may still apply to become admin.
      canApplyAdmin: !hasAdmin && !platformAdmin,
    }
  }

  return {
    myRole: platformAdmin ? 'system_admin' : null,
    canRead: false,
    canWrite: false,
    canManageMembers: false,
    hasAdmin,
    // Platform admins do not apply; they review become_admin in settings.
    canApply: hasAdmin && !platformAdmin,
    canApplyAdmin: !hasAdmin && !platformAdmin,
  }
}

export function assertWorkspaceAccess(
  user: AuthUser | null | undefined,
  workspaceId: string,
  need: WorkspaceAccessNeed,
): WorkspaceAccess {
  const access = getWorkspaceAccess(user, workspaceId)
  const ok =
    need === 'read'
      ? access.canRead
      : need === 'write'
        ? access.canWrite
        : access.canManageMembers
  if (!ok) {
    throw Object.assign(new Error('forbidden'), { code: 'FORBIDDEN', access })
  }
  return access
}

export function denyUnlessWorkspaceAccess(
  req: Request,
  res: Response,
  workspaceId: string,
  need: WorkspaceAccessNeed,
): WorkspaceAccess | null {
  if (!req.user && resolveAuthMode() === 'sso') {
    res.status(401).json({ error: 'AUTH_REQUIRED' })
    return null
  }
  try {
    return assertWorkspaceAccess(req.user, workspaceId, need)
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'FORBIDDEN') {
      res.status(403).json({ error: 'FORBIDDEN', need, workspaceId })
      return null
    }
    throw err
  }
}

export function requireSystemAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user && resolveAuthMode() === 'sso') {
    res.status(401).json({ error: 'AUTH_REQUIRED' })
    return
  }
  if (!isSystemAdmin(req.user)) {
    res.status(403).json({ error: 'FORBIDDEN' })
    return
  }
  next()
}

/** True if the user is a workspace admin of at least one workspace (open mode: always). */
export function canManageAnyWorkspace(user: AuthUser | null | undefined): boolean {
  if (!user) return false
  if (resolveAuthMode() === 'open') return true
  return listWorkspaceAdminshipsForUser(user.id).length > 0
}
