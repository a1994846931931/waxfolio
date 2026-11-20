import fs from 'node:fs'
import path from 'node:path'
import { nanoid } from 'nanoid'
import { config } from '../config.js'
import type { WorkspaceRole } from '../auth/types.js'

export const DEFAULT_WORKSPACE_ID = 'default'

export type WorkspaceRecord = {
  id: string
  name: string
  sort: number
  createdAt: string
  updatedAt: string
  /** Soft-hide from switcher; data retained. Hard delete is not supported. */
  archivedAt: string | null
  /** Workspace admins (user ids). Not stored in users.json. */
  adminIds: string[]
  /** Workspace readers (user ids). Not stored in users.json. */
  readerIds: string[]
}

export type WorkspaceMember = {
  workspaceId: string
  userId: string
  role: WorkspaceRole
}

type WorkspacesDoc = {
  version: 1
  workspaces: WorkspaceRecord[]
  /** One-time: memberships.json → adminIds/readerIds. */
  migratedPeopleFromMembershipsAt?: string
}

export type WorkspacePatch = {
  name?: string
  sort?: number
  /** Soft delete / restore only. */
  archived?: boolean
}

function emptyDoc(): WorkspacesDoc {
  const now = new Date().toISOString()
  return {
    version: 1,
    workspaces: [
      {
        id: DEFAULT_WORKSPACE_ID,
        name: '默认工作区',
        sort: 0,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
        adminIds: [],
        readerIds: [],
      },
    ],
  }
}

function uniqIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    const id = String(item || '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

function normalize(raw: Partial<WorkspaceRecord> & { id?: string; name?: string }): WorkspaceRecord | null {
  const id = String(raw.id || '').trim()
  const name = sanitizeWorkspaceName(raw.name || '')
  if (!id || !name) return null
  let adminIds = uniqIds(raw.adminIds)
  let readerIds = uniqIds(raw.readerIds)
  // Admin wins if listed in both.
  const adminSet = new Set(adminIds)
  readerIds = readerIds.filter((uid) => !adminSet.has(uid))
  return {
    id,
    name,
    sort: typeof raw.sort === 'number' && Number.isFinite(raw.sort) ? raw.sort : 0,
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || raw.createdAt || new Date().toISOString(),
    archivedAt: raw.archivedAt || null,
    adminIds,
    readerIds,
  }
}

function readDoc(): WorkspacesDoc {
  if (!fs.existsSync(config.workspacesPath)) {
    const doc = emptyDoc()
    writeDoc(doc)
    return doc
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(config.workspacesPath, 'utf8')) as Partial<WorkspacesDoc>
    const list = Array.isArray(parsed.workspaces) ? parsed.workspaces : []
    const workspaces = list.map((w) => normalize(w)).filter(Boolean) as WorkspaceRecord[]
    let dirty = list.length !== workspaces.length
    if (!workspaces.some((w) => w.id === DEFAULT_WORKSPACE_ID)) {
      const now = new Date().toISOString()
      workspaces.unshift({
        id: DEFAULT_WORKSPACE_ID,
        name: '默认工作区',
        sort: 0,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
        adminIds: [],
        readerIds: [],
      })
      dirty = true
    }
    // Persist when older files lacked adminIds/readerIds.
    for (let i = 0; i < list.length; i++) {
      const raw = list[i] as Partial<WorkspaceRecord> | undefined
      if (!raw || !Array.isArray(raw.adminIds) || !Array.isArray(raw.readerIds)) {
        dirty = true
        break
      }
    }
    const doc: WorkspacesDoc = {
      version: 1,
      workspaces,
      migratedPeopleFromMembershipsAt: parsed.migratedPeopleFromMembershipsAt,
    }
    if (dirty) writeDoc(doc)
    return doc
  } catch (err) {
    console.error('[workspaces] failed to read; recreating default:', (err as Error).message)
    const doc = emptyDoc()
    writeDoc(doc)
    return doc
  }
}

function writeDoc(doc: WorkspacesDoc): void {
  fs.mkdirSync(config.dataDir, { recursive: true })
  const tmp = `${config.workspacesPath}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(doc, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, config.workspacesPath)
}

export function sanitizeWorkspaceName(input: string): string {
  let name = String(input || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
  if (name.length > 80) name = name.slice(0, 80).trim()
  return name
}

export function ensureWorkspaces(): WorkspaceRecord {
  const doc = readDoc()
  const def = doc.workspaces.find((w) => w.id === DEFAULT_WORKSPACE_ID)
  if (!def) throw new Error('default workspace missing')
  return def
}

export function listWorkspaces(opts: { includeArchived?: boolean } = {}): WorkspaceRecord[] {
  const rows = readDoc().workspaces
  const filtered = opts.includeArchived ? rows : rows.filter((w) => !w.archivedAt)
  return [...filtered].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'zh'))
}

export function getWorkspace(id: string): WorkspaceRecord | undefined {
  const key = String(id || '').trim()
  if (!key) return undefined
  return readDoc().workspaces.find((w) => w.id === key)
}

export function requireWorkspace(id: string): WorkspaceRecord {
  const ws = getWorkspace(id)
  if (!ws || ws.archivedAt) {
    throw Object.assign(new Error('workspace not found'), { code: 'WORKSPACE_NOT_FOUND' })
  }
  return ws
}

export function hasWorkspaceAdmin(ws: WorkspaceRecord): boolean {
  return ws.adminIds.length > 0
}

export function getWorkspaceRole(ws: WorkspaceRecord, userId: string): WorkspaceRole | null {
  const uid = String(userId || '').trim()
  if (!uid) return null
  if (ws.adminIds.includes(uid)) return 'workspace_admin'
  if (ws.readerIds.includes(uid)) return 'reader'
  return null
}

export function listWorkspaceMembers(workspaceId: string): WorkspaceMember[] {
  const ws = getWorkspace(workspaceId)
  if (!ws) return []
  const admins = ws.adminIds.map((userId) => ({
    workspaceId: ws.id,
    userId,
    role: 'workspace_admin' as const,
  }))
  const readers = ws.readerIds.map((userId) => ({
    workspaceId: ws.id,
    userId,
    role: 'reader' as const,
  }))
  return [...admins, ...readers].sort((a, b) => a.userId.localeCompare(b.userId))
}

export function listWorkspaceAdminshipsForUser(userId: string): WorkspaceMember[] {
  const uid = String(userId || '').trim()
  if (!uid) return []
  return listWorkspaces({ includeArchived: true })
    .filter((ws) => ws.adminIds.includes(uid))
    .map((ws) => ({ workspaceId: ws.id, userId: uid, role: 'workspace_admin' as const }))
}

export function addWorkspace(input: {
  name: string
  sort?: number
  id?: string
  /** Optional seed admin (e.g. creator). */
  adminIds?: string[]
}): WorkspaceRecord {
  const name = sanitizeWorkspaceName(input.name)
  if (!name) {
    throw Object.assign(new Error('invalid name'), { code: 'INVALID_NAME' })
  }
  const doc = readDoc()
  const id = String(input.id || '').trim() || nanoid(12)
  if (doc.workspaces.some((w) => w.id === id)) {
    throw Object.assign(new Error('duplicate id'), { code: 'DUPLICATE_ID' })
  }
  const now = new Date().toISOString()
  const next: WorkspaceRecord = {
    id,
    name,
    sort: typeof input.sort === 'number' && Number.isFinite(input.sort) ? input.sort : doc.workspaces.length,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    adminIds: uniqIds(input.adminIds),
    readerIds: [],
  }
  doc.workspaces.push(next)
  writeDoc(doc)
  return next
}

export function updateWorkspace(id: string, patch: WorkspacePatch): WorkspaceRecord | undefined {
  const doc = readDoc()
  const idx = doc.workspaces.findIndex((w) => w.id === id)
  if (idx < 0) return undefined
  const current = doc.workspaces[idx]
  const next: WorkspaceRecord = { ...current, updatedAt: new Date().toISOString() }

  if (patch.name !== undefined) {
    const name = sanitizeWorkspaceName(patch.name)
    if (!name) {
      throw Object.assign(new Error('invalid name'), { code: 'INVALID_NAME' })
    }
    next.name = name
  }
  if (patch.sort !== undefined) {
    if (typeof patch.sort !== 'number' || !Number.isFinite(patch.sort)) {
      throw Object.assign(new Error('invalid sort'), { code: 'INVALID_SORT' })
    }
    next.sort = patch.sort
  }
  if (patch.archived !== undefined) {
    if (id === DEFAULT_WORKSPACE_ID && patch.archived) {
      throw Object.assign(new Error('cannot archive default'), { code: 'DEFAULT_WORKSPACE' })
    }
    next.archivedAt = patch.archived ? new Date().toISOString() : null
  }

  doc.workspaces[idx] = next
  writeDoc(doc)
  return next
}

/** Soft-delete only (sets archivedAt). */
export function softDeleteWorkspace(id: string): WorkspaceRecord | undefined {
  return updateWorkspace(id, { archived: true })
}

/** True when a membership write newly grants workspace_admin (not a no-op re-appoint). */
export function isNewWorkspaceAdminGrant(wasAdmin: boolean, role: WorkspaceRole): boolean {
  return !wasAdmin && role === 'workspace_admin'
}

/** True when an existing workspace_admin loses that role (demote or remove). */
export function isWorkspaceAdminRevoke(wasAdmin: boolean, stillAdmin: boolean): boolean {
  return wasAdmin && !stillAdmin
}

type AdminGrantedNotifier = (input: { workspaceId: string; userId: string }) => void
type AdminRevokedNotifier = (input: {
  workspaceId: string
  userId: string
  remainingRole: 'reader' | null
}) => void

const defaultAdminGrantedNotifier: AdminGrantedNotifier = (input) => {
  void import('../notify/workspaceAdminGranted.js')
    .then((m) => m.notifyWorkspaceAdminGranted(input))
    .catch((err) => {
      console.error('[wecom/message] notify schedule failed', err)
    })
}

const defaultAdminRevokedNotifier: AdminRevokedNotifier = (input) => {
  void import('../notify/workspaceAdminRevoked.js')
    .then((m) => m.notifyWorkspaceAdminRevoked(input))
    .catch((err) => {
      console.error('[wecom/message] revoke notify schedule failed', err)
    })
}

let adminGrantedNotifier: AdminGrantedNotifier = defaultAdminGrantedNotifier
let adminRevokedNotifier: AdminRevokedNotifier = defaultAdminRevokedNotifier

/** Test hook: replace or restore the fire-and-forget notifier. */
export function setAdminGrantedNotifierForTests(fn: AdminGrantedNotifier | null): void {
  adminGrantedNotifier = fn || defaultAdminGrantedNotifier
}

/** Test hook: replace or restore the admin-revoked fire-and-forget notifier. */
export function setAdminRevokedNotifierForTests(fn: AdminRevokedNotifier | null): void {
  adminRevokedNotifier = fn || defaultAdminRevokedNotifier
}

/** Invokes the current admin-granted notifier (upsert uses this after a new grant). */
export function scheduleWorkspaceAdminGrantedNotify(input: {
  workspaceId: string
  userId: string
}): void {
  adminGrantedNotifier(input)
}

/** Invokes the current admin-revoked notifier. */
export function scheduleWorkspaceAdminRevokedNotify(input: {
  workspaceId: string
  userId: string
  remainingRole: 'reader' | null
}): void {
  adminRevokedNotifier(input)
}

export function upsertWorkspaceMember(
  input: {
    workspaceId: string
    userId: string
    role: WorkspaceRole
  },
  opts?: {
    suppressAdminGrantedNotify?: boolean
    suppressAdminRevokedNotify?: boolean
  },
): WorkspaceMember {
  const workspaceId = String(input.workspaceId || '').trim()
  const userId = String(input.userId || '').trim()
  if (!workspaceId || !userId) {
    throw Object.assign(new Error('invalid membership'), { code: 'INVALID_MEMBERSHIP' })
  }
  const doc = readDoc()
  const idx = doc.workspaces.findIndex((w) => w.id === workspaceId)
  if (idx < 0) {
    throw Object.assign(new Error('workspace not found'), { code: 'WORKSPACE_NOT_FOUND' })
  }
  const current = doc.workspaces[idx]
  const wasAdmin = current.adminIds.includes(userId)
  // Guard inside the write path so concurrent demotions cannot orphan the workspace.
  if (wasAdmin && input.role !== 'workspace_admin' && current.adminIds.length <= 1) {
    throw Object.assign(new Error('last workspace admin'), { code: 'LAST_WORKSPACE_ADMIN' })
  }
  let adminIds = current.adminIds.filter((id) => id !== userId)
  let readerIds = current.readerIds.filter((id) => id !== userId)
  if (input.role === 'workspace_admin') adminIds.push(userId)
  else readerIds.push(userId)
  const next: WorkspaceRecord = {
    ...current,
    adminIds: uniqIds(adminIds),
    readerIds: uniqIds(readerIds),
    updatedAt: new Date().toISOString(),
  }
  doc.workspaces[idx] = next
  writeDoc(doc)
  if (
    !opts?.suppressAdminGrantedNotify &&
    isNewWorkspaceAdminGrant(wasAdmin, input.role)
  ) {
    scheduleWorkspaceAdminGrantedNotify({ workspaceId, userId })
  }
  if (
    !opts?.suppressAdminRevokedNotify &&
    isWorkspaceAdminRevoke(wasAdmin, input.role === 'workspace_admin')
  ) {
    scheduleWorkspaceAdminRevokedNotify({
      workspaceId,
      userId,
      remainingRole: input.role === 'reader' ? 'reader' : null,
    })
  }
  return { workspaceId, userId, role: input.role }
}

export function removeWorkspaceMember(
  workspaceId: string,
  userId: string,
  opts: {
    allowRemoveLastAdmin?: boolean
    suppressAdminRevokedNotify?: boolean
  } = {},
): boolean {
  const wsId = String(workspaceId || '').trim()
  const uid = String(userId || '').trim()
  const doc = readDoc()
  const idx = doc.workspaces.findIndex((w) => w.id === wsId)
  if (idx < 0) return false
  const current = doc.workspaces[idx]
  const wasAdmin = current.adminIds.includes(uid)
  const wasReader = current.readerIds.includes(uid)
  if (!wasAdmin && !wasReader) return false
  if (wasAdmin && current.adminIds.length <= 1 && !opts.allowRemoveLastAdmin) {
    throw Object.assign(new Error('last workspace admin'), { code: 'LAST_WORKSPACE_ADMIN' })
  }
  const next: WorkspaceRecord = {
    ...current,
    adminIds: current.adminIds.filter((id) => id !== uid),
    readerIds: current.readerIds.filter((id) => id !== uid),
    updatedAt: new Date().toISOString(),
  }
  doc.workspaces[idx] = next
  writeDoc(doc)
  // Reader-only removals stay silent; admin loss notifies unless suppressed (e.g. self-resign).
  if (
    !opts.suppressAdminRevokedNotify &&
    isWorkspaceAdminRevoke(wasAdmin, false)
  ) {
    scheduleWorkspaceAdminRevokedNotify({
      workspaceId: wsId,
      userId: uid,
      remainingRole: null,
    })
  }
  return true
}

/**
 * Resolve workspace id from request input.
 * Missing/blank → default workspace (compat). Unknown/archived → throw.
 */
export function resolveActiveWorkspaceId(raw: unknown): string {
  const id = typeof raw === 'string' ? raw.trim() : ''
  if (!id) return ensureWorkspaces().id
  requireWorkspace(id)
  return id
}

/**
 * Move legacy memberships.json people into workspaces.json lists (once).
 */
export function migratePeopleFromMembershipsFile(): void {
  const doc = readDoc()
  if (doc.migratedPeopleFromMembershipsAt) return

  const membershipsPath = path.join(config.dataDir, 'memberships.json')
  if (!fs.existsSync(membershipsPath)) {
    doc.migratedPeopleFromMembershipsAt = new Date().toISOString()
    writeDoc(doc)
    return
  }

  type Legacy = {
    memberships?: Array<{ workspaceId?: string; userId?: string; role?: string }>
    joinRequests?: unknown[]
    migratedFromUsersAt?: string
  }

  let legacy: Legacy
  try {
    legacy = JSON.parse(fs.readFileSync(membershipsPath, 'utf8')) as Legacy
  } catch {
    doc.migratedPeopleFromMembershipsAt = new Date().toISOString()
    writeDoc(doc)
    return
  }

  const byWs = new Map<string, { admins: Set<string>; readers: Set<string> }>()
  for (const m of legacy.memberships || []) {
    const workspaceId = String(m.workspaceId || '').trim()
    const userId = String(m.userId || '').trim()
    if (!workspaceId || !userId) continue
    let bag = byWs.get(workspaceId)
    if (!bag) {
      bag = { admins: new Set(), readers: new Set() }
      byWs.set(workspaceId, bag)
    }
    const role = String(m.role || '').toLowerCase()
    if (role === 'workspace_admin' || role === 'admin' || role === 'ws_admin') {
      bag.admins.add(userId)
    } else {
      bag.readers.add(userId)
    }
  }

  let changed = false
  for (let i = 0; i < doc.workspaces.length; i++) {
    const ws = doc.workspaces[i]
    const bag = byWs.get(ws.id)
    if (!bag) continue
    const adminIds = uniqIds([...ws.adminIds, ...bag.admins])
    const adminSet = new Set(adminIds)
    const readerIds = uniqIds([...ws.readerIds, ...bag.readers]).filter((id) => !adminSet.has(id))
    if (
      adminIds.join(',') !== ws.adminIds.join(',') ||
      readerIds.join(',') !== ws.readerIds.join(',')
    ) {
      doc.workspaces[i] = {
        ...ws,
        adminIds,
        readerIds,
        updatedAt: new Date().toISOString(),
      }
      changed = true
    }
  }

  // Keep join requests only in memberships.json; clear memberships array.
  try {
    const nextLegacy = {
      version: 1,
      memberships: [],
      joinRequests: Array.isArray(legacy.joinRequests) ? legacy.joinRequests : [],
      migratedFromUsersAt: legacy.migratedFromUsersAt,
      peopleMovedToWorkspacesAt: new Date().toISOString(),
    }
    const tmp = `${membershipsPath}.${process.pid}.tmp`
    fs.writeFileSync(tmp, `${JSON.stringify(nextLegacy, null, 2)}\n`, 'utf8')
    fs.renameSync(tmp, membershipsPath)
  } catch (err) {
    console.error('[workspaces] failed to strip legacy memberships:', (err as Error).message)
  }

  doc.migratedPeopleFromMembershipsAt = new Date().toISOString()
  if (changed || true) writeDoc(doc)
}
