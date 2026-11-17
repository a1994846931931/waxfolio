import fs from 'node:fs'
import path from 'node:path'
import { nanoid } from 'nanoid'
import { config } from '../config.js'
import { normalizeRole } from '../auth/roles.js'
import type { WorkspaceRole } from '../auth/types.js'
import {
  getWorkspace,
  hasWorkspaceAdmin,
  getWorkspaceRole,
  listWorkspaceAdminshipsForUser,
  listWorkspaces,
  upsertWorkspaceMember,
} from './workspaceStore.js'

export type JoinRequestStatus = 'pending' | 'approved' | 'rejected'
export type JoinRequestKind = 'join' | 'become_admin'

export type JoinRequest = {
  id: string
  workspaceId: string
  userId: string
  displayName: string
  kind: JoinRequestKind
  status: JoinRequestStatus
  createdAt: string
  resolvedAt?: string
  resolvedBy?: string
  /** When the applicant last viewed resolved outcome on「我的」. */
  applicantSeenAt?: string
}

export type ApplicantAttention = {
  pending: number
  unresolvedOutcome: number
  total: number
}

/** Platform (system admin) attention for「系统设置」. */
export type PlatformAttention = {
  pendingBecomeAdmin: number
  total: number
}

/** Workspace-admin attention for「工作区管理」(all managed workspaces). */
export type WorkspaceAdminAttention = {
  pendingJoin: number
  total: number
  byWorkspace: Record<string, number>
}

type MembershipsDoc = {
  version: 1
  /** @deprecated people live on workspaces.json; kept empty after migration. */
  memberships: []
  joinRequests: JoinRequest[]
  migratedFromUsersAt?: string
  peopleMovedToWorkspacesAt?: string
}

function membershipsPath(): string {
  return path.join(config.dataDir, 'memberships.json')
}

function emptyDoc(): MembershipsDoc {
  return { version: 1, memberships: [], joinRequests: [] }
}

function normalizeKind(raw: unknown): JoinRequestKind {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
  if (s === 'become_admin' || s === 'admin') return 'become_admin'
  return 'join'
}

function normalizeJoinRequest(raw: Partial<JoinRequest>): JoinRequest | null {
  const id = String(raw.id || '').trim()
  const workspaceId = String(raw.workspaceId || '').trim()
  const userId = String(raw.userId || '').trim()
  if (!id || !workspaceId || !userId) return null
  const status = String(raw.status || 'pending').toLowerCase()
  const safeStatus: JoinRequestStatus =
    status === 'approved' || status === 'rejected' ? status : 'pending'
  const seen = raw.applicantSeenAt ? String(raw.applicantSeenAt) : ''
  return {
    id,
    workspaceId,
    userId,
    displayName: String(raw.displayName || userId).trim() || userId,
    kind: normalizeKind(raw.kind),
    status: safeStatus,
    createdAt: raw.createdAt || new Date().toISOString(),
    resolvedAt: raw.resolvedAt,
    resolvedBy: raw.resolvedBy,
    applicantSeenAt: seen || undefined,
  }
}

/** Pending, or resolved outcome not yet acknowledged by the applicant. */
export function requestNeedsApplicantAttention(r: JoinRequest): boolean {
  if (r.status === 'pending') return true
  if (r.status !== 'approved' && r.status !== 'rejected') return false
  const resolvedAt = r.resolvedAt || ''
  if (!resolvedAt) return true
  const seen = r.applicantSeenAt || ''
  return !seen || seen < resolvedAt
}

export function summarizeApplicantAttention(userId: string): ApplicantAttention {
  const rows = listJoinRequestsForUser(userId)
  let pending = 0
  let unresolvedOutcome = 0
  for (const r of rows) {
    if (r.status === 'pending') pending += 1
    else if (requestNeedsApplicantAttention(r)) unresolvedOutcome += 1
  }
  return { pending, unresolvedOutcome, total: pending + unresolvedOutcome }
}

/** Pending become_admin on orphan workspaces — bubbles to「系统设置」. */
export function summarizePlatformAttention(): PlatformAttention {
  const orphanIds = new Set(
    listWorkspaces()
      .filter((ws) => !ws.archivedAt && !hasWorkspaceAdmin(ws))
      .map((ws) => ws.id),
  )
  if (!orphanIds.size) return { pendingBecomeAdmin: 0, total: 0 }
  let pendingBecomeAdmin = 0
  for (const r of readDoc().joinRequests) {
    if (r.status !== 'pending' || r.kind !== 'become_admin') continue
    if (!orphanIds.has(r.workspaceId)) continue
    pendingBecomeAdmin += 1
  }
  return { pendingBecomeAdmin, total: pendingBecomeAdmin }
}

/**
 * Pending join requests across workspaces this user administers.
 * @param userId omit / empty → all active workspaces (open mode)
 */
export function summarizeWorkspaceAdminAttention(userId?: string | null): WorkspaceAdminAttention {
  const uid = String(userId || '').trim()
  const managedIds = new Set(
    uid
      ? listWorkspaceAdminshipsForUser(uid)
          .map((m) => m.workspaceId)
          .filter((id) => {
            const ws = getWorkspace(id)
            return Boolean(ws && !ws.archivedAt)
          })
      : listWorkspaces().map((ws) => ws.id),
  )
  const byWorkspace: Record<string, number> = {}
  if (!managedIds.size) return { pendingJoin: 0, total: 0, byWorkspace }
  for (const r of readDoc().joinRequests) {
    if (r.status !== 'pending' || r.kind !== 'join') continue
    if (!managedIds.has(r.workspaceId)) continue
    byWorkspace[r.workspaceId] = (byWorkspace[r.workspaceId] || 0) + 1
  }
  const pendingJoin = Object.values(byWorkspace).reduce((n, c) => n + c, 0)
  return { pendingJoin, total: pendingJoin, byWorkspace }
}

/** Mark all of the user's resolved requests as seen (clears outcome badges). */
export function markApplicantRequestsSeen(userId: string): number {
  const uid = String(userId || '').trim()
  if (!uid) return 0
  const doc = readDoc()
  const now = new Date().toISOString()
  let n = 0
  for (let i = 0; i < doc.joinRequests.length; i += 1) {
    const r = doc.joinRequests[i]
    if (r.userId !== uid) continue
    if (r.status !== 'approved' && r.status !== 'rejected') continue
    if (!requestNeedsApplicantAttention(r)) continue
    doc.joinRequests[i] = { ...r, applicantSeenAt: now }
    n += 1
  }
  if (n) writeDoc(doc)
  return n
}

function readDoc(): MembershipsDoc {
  const p = membershipsPath()
  if (!fs.existsSync(p)) return emptyDoc()
  try {
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8')) as Partial<MembershipsDoc>
    const joinRequests = Array.isArray(parsed.joinRequests)
      ? (parsed.joinRequests.map((r) => normalizeJoinRequest(r)).filter(Boolean) as JoinRequest[])
      : []
    return {
      version: 1,
      memberships: [],
      joinRequests,
      migratedFromUsersAt: parsed.migratedFromUsersAt,
      peopleMovedToWorkspacesAt: parsed.peopleMovedToWorkspacesAt,
    }
  } catch {
    return emptyDoc()
  }
}

function writeDoc(doc: MembershipsDoc): void {
  const p = membershipsPath()
  fs.mkdirSync(path.dirname(p), { recursive: true })
  const tmp = `${p}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(doc, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, p)
}

export function listJoinRequests(
  workspaceId: string,
  opts: { status?: JoinRequestStatus | 'all'; kind?: JoinRequestKind | 'all' } = {},
): JoinRequest[] {
  const id = String(workspaceId || '').trim()
  let rows = readDoc().joinRequests.filter((r) => r.workspaceId === id)
  if (opts.status && opts.status !== 'all') {
    rows = rows.filter((r) => r.status === opts.status)
  }
  if (opts.kind && opts.kind !== 'all') {
    rows = rows.filter((r) => r.kind === opts.kind)
  }
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** All join / become_admin requests filed by a user (newest first). */
export function listJoinRequestsForUser(
  userId: string,
  opts: { status?: JoinRequestStatus | 'all'; kind?: JoinRequestKind | 'all' } = {},
): JoinRequest[] {
  const uid = String(userId || '').trim()
  if (!uid) return []
  let rows = readDoc().joinRequests.filter((r) => r.userId === uid)
  if (opts.status && opts.status !== 'all') {
    rows = rows.filter((r) => r.status === opts.status)
  }
  if (opts.kind && opts.kind !== 'all') {
    rows = rows.filter((r) => r.kind === opts.kind)
  }
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function findPendingJoinRequest(
  workspaceId: string,
  userId: string,
  kind?: JoinRequestKind,
): JoinRequest | null {
  const ws = String(workspaceId || '').trim()
  const uid = String(userId || '').trim()
  return (
    readDoc().joinRequests.find(
      (r) =>
        r.workspaceId === ws &&
        r.userId === uid &&
        r.status === 'pending' &&
        (kind ? r.kind === kind : true),
    ) || null
  )
}

export function createJoinRequest(input: {
  workspaceId: string
  userId: string
  displayName: string
  kind: JoinRequestKind
}): JoinRequest {
  const workspaceId = String(input.workspaceId || '').trim()
  const userId = String(input.userId || '').trim()
  const kind = input.kind
  if (!workspaceId || !userId) {
    throw Object.assign(new Error('invalid join request'), { code: 'INVALID_JOIN_REQUEST' })
  }
  const ws = getWorkspace(workspaceId)
  if (!ws || ws.archivedAt) {
    throw Object.assign(new Error('workspace not found'), { code: 'WORKSPACE_NOT_FOUND' })
  }

  const role = getWorkspaceRole(ws, userId)
  if (kind === 'become_admin') {
    if (hasWorkspaceAdmin(ws)) {
      throw Object.assign(new Error('workspace already has admin'), { code: 'HAS_ADMIN' })
    }
    if (role === 'workspace_admin') {
      throw Object.assign(new Error('already admin'), { code: 'ALREADY_ADMIN' })
    }
  } else {
    if (!hasWorkspaceAdmin(ws)) {
      throw Object.assign(new Error('no workspace admin'), { code: 'NO_ADMIN' })
    }
    if (role) {
      throw Object.assign(new Error('already a member'), { code: 'ALREADY_MEMBER' })
    }
  }

  const existing = findPendingJoinRequest(workspaceId, userId, kind)
  if (existing) return existing
  // One pending of either kind per user/workspace.
  const anyPending = findPendingJoinRequest(workspaceId, userId)
  if (anyPending) return anyPending

  const doc = readDoc()
  const now = new Date().toISOString()
  const created: JoinRequest = {
    id: nanoid(12),
    workspaceId,
    userId,
    displayName: String(input.displayName || userId).trim() || userId,
    kind,
    status: 'pending',
    createdAt: now,
  }
  doc.joinRequests.push(created)
  writeDoc(doc)
  return created
}

export function approveJoinRequest(input: {
  workspaceId: string
  requestId: string
  resolvedBy: string
  role?: WorkspaceRole
}): { request: JoinRequest; role: WorkspaceRole } {
  const doc = readDoc()
  const idx = doc.joinRequests.findIndex(
    (r) => r.workspaceId === input.workspaceId && r.id === input.requestId,
  )
  if (idx < 0) {
    throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' })
  }
  const current = doc.joinRequests[idx]
  if (current.status !== 'pending') {
    throw Object.assign(new Error('not pending'), { code: 'NOT_PENDING' })
  }

  const role: WorkspaceRole =
    current.kind === 'become_admin'
      ? 'workspace_admin'
      : input.role === 'workspace_admin'
        ? 'workspace_admin'
        : 'reader'

  upsertWorkspaceMember({
    workspaceId: current.workspaceId,
    userId: current.userId,
    role,
  })

  const now = new Date().toISOString()
  const request: JoinRequest = {
    ...current,
    status: 'approved',
    resolvedAt: now,
    resolvedBy: input.resolvedBy,
  }
  doc.joinRequests[idx] = request
  writeDoc(doc)
  return { request, role }
}

export function rejectJoinRequest(input: {
  workspaceId: string
  requestId: string
  resolvedBy: string
}): JoinRequest {
  const doc = readDoc()
  const idx = doc.joinRequests.findIndex(
    (r) => r.workspaceId === input.workspaceId && r.id === input.requestId,
  )
  if (idx < 0) {
    throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' })
  }
  const current = doc.joinRequests[idx]
  if (current.status !== 'pending') {
    throw Object.assign(new Error('not pending'), { code: 'NOT_PENDING' })
  }
  const now = new Date().toISOString()
  const next: JoinRequest = {
    ...current,
    status: 'rejected',
    resolvedAt: now,
    resolvedBy: input.resolvedBy,
  }
  doc.joinRequests[idx] = next
  writeDoc(doc)
  return next
}

/**
 * After platform appoints an admin on an orphan workspace: approve that user's
 * pending become_admin (if any), reject everyone else's so the queue is settled.
 */
export function settleBecomeAdminRequestsAfterAppoint(input: {
  workspaceId: string
  appointedUserId: string
  resolvedBy: string
}): { approved: number; rejected: number } {
  const workspaceId = String(input.workspaceId || '').trim()
  const appointedUserId = String(input.appointedUserId || '').trim()
  const resolvedBy = String(input.resolvedBy || '').trim() || 'system'
  if (!workspaceId || !appointedUserId) return { approved: 0, rejected: 0 }

  const doc = readDoc()
  const now = new Date().toISOString()
  let approved = 0
  let rejected = 0
  let changed = false
  for (let i = 0; i < doc.joinRequests.length; i++) {
    const r = doc.joinRequests[i]
    if (r.workspaceId !== workspaceId || r.kind !== 'become_admin' || r.status !== 'pending') {
      continue
    }
    const ok = r.userId === appointedUserId
    doc.joinRequests[i] = {
      ...r,
      status: ok ? 'approved' : 'rejected',
      resolvedAt: now,
      resolvedBy,
    }
    if (ok) approved += 1
    else rejected += 1
    changed = true
  }
  if (changed) writeDoc(doc)
  return { approved, rejected }
}

/** Normalize legacy global roles in users.json (no workspace seeding). */
export function migrateUserRolesOnly(): void {
  const doc = readDoc()
  if (doc.migratedFromUsersAt) return

  const usersPath = config.auth.usersPath
  if (!fs.existsSync(usersPath)) {
    doc.migratedFromUsersAt = new Date().toISOString()
    writeDoc(doc)
    return
  }

  type UsersFile = {
    version: 1
    users: Record<string, { role: string; updatedAt: string; [k: string]: unknown }>
  }

  let usersFile: UsersFile
  try {
    usersFile = JSON.parse(fs.readFileSync(usersPath, 'utf8')) as UsersFile
  } catch {
    doc.migratedFromUsersAt = new Date().toISOString()
    writeDoc(doc)
    return
  }

  const now = new Date().toISOString()
  let usersChanged = false
  for (const user of Object.values(usersFile.users || {})) {
    const nextRole = normalizeRole(user.role)
    if (user.role !== nextRole) {
      user.role = nextRole
      user.updatedAt = now
      usersChanged = true
    }
  }
  if (usersChanged) {
    const tmp = `${usersPath}.${process.pid}.tmp`
    fs.writeFileSync(tmp, `${JSON.stringify({ version: 1, users: usersFile.users }, null, 2)}\n`, 'utf8')
    fs.renameSync(tmp, usersPath)
  }
  doc.migratedFromUsersAt = now
  writeDoc(doc)
}
