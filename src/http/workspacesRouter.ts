import { Router } from 'express'
import { requireAuth } from '../auth/middleware.js'
import {
  denyUnlessWorkspaceAccess,
  getWorkspaceAccess,
  isSystemAdmin,
  requireSystemAdmin,
} from '../auth/workspaceAccess.js'
import {
  approveJoinRequest,
  createJoinRequest,
  findPendingJoinRequest,
  listJoinRequests,
  rejectJoinRequest,
  settleBecomeAdminRequestsAfterAppoint,
  type JoinRequestKind,
} from '../storage/membershipStore.js'
import {
  addWorkspace,
  getWorkspace,
  listWorkspaceMembers,
  listWorkspaces,
  removeWorkspaceMember,
  sanitizeWorkspaceName,
  scheduleWorkspaceAdminGrantedNotify,
  softDeleteWorkspace,
  updateWorkspace,
  upsertWorkspaceMember,
} from '../storage/workspaceStore.js'
import type { WorkspaceRole } from '../auth/types.js'
import { getUser } from '../auth/userStore.js'
import { getWecomMessagePublicStatus } from '../config.js'
import { scheduleMemberAddedNotify } from '../notify/memberAdded.js'

export const workspacesRouter = Router()

function parseNotifyFlag(raw: unknown): boolean {
  return raw === true || raw === 1 || raw === '1' || raw === 'true'
}

/** Optional WeCom notify after add-members UI; never blocks roster write. */
function scheduleOptionalMemberNotify(input: {
  notify: boolean
  isNew: boolean
  workspaceId: string
  userId: string
  role: WorkspaceRole
}): void {
  if (!input.notify || !input.isNew) return
  if (input.role === 'workspace_admin') {
    scheduleWorkspaceAdminGrantedNotify({
      workspaceId: input.workspaceId,
      userId: input.userId,
    })
    return
  }
  scheduleMemberAddedNotify({
    workspaceId: input.workspaceId,
    userId: input.userId,
    role: input.role,
  })
}

function annotateWorkspace(
  ws: ReturnType<typeof listWorkspaces>[number],
  user: Express.Request['user'],
) {
  const access = getWorkspaceAccess(user, ws.id)
  const pendingJoin =
    user && access.canApply ? findPendingJoinRequest(ws.id, user.id, 'join') : null
  const pendingAdmin =
    user && access.canApplyAdmin
      ? findPendingJoinRequest(ws.id, user.id, 'become_admin')
      : null
  // Never leak roster ids on list/detail — managers use GET /:id/members.
  const { adminIds: _adminIds, readerIds: _readerIds, ...publicWs } = ws
  return {
    ...publicWs,
    myRole: access.myRole,
    canRead: access.canRead,
    canWrite: access.canWrite,
    canManageMembers: access.canManageMembers,
    hasAdmin: access.hasAdmin,
    canApply: access.canApply,
    canApplyAdmin: access.canApplyAdmin,
    joinRequestPending: Boolean(pendingJoin),
    adminRequestPending: Boolean(pendingAdmin),
    adminCount: ws.adminIds.length,
    readerCount: ws.readerIds.length,
    /** Pending join count for managers — used by nav badge + workspace switcher path-finding. */
    joinPendingCount: access.canManageMembers
      ? listJoinRequests(ws.id, { status: 'pending', kind: 'join' }).length
      : 0,
  }
}

function parseWorkspaceRole(raw: unknown): WorkspaceRole | null {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
  if (s === 'workspace_admin' || s === 'admin' || s === 'ws_admin') return 'workspace_admin'
  if (s === 'reader' || s === 'member' || s === 'user') return 'reader'
  return null
}

function memberPayload(workspaceId: string, userId: string, role: WorkspaceRole) {
  const stored = getUser(userId)
  return {
    workspaceId,
    userId,
    role,
    displayName: stored?.displayName || userId,
    phone: stored?.phone || undefined,
  }
}

workspacesRouter.get('/', (req, res) => {
  const includeArchived =
    req.query.includeArchived === '1' || req.query.includeArchived === 'true'
  const workspaces = listWorkspaces({ includeArchived }).map((ws) =>
    annotateWorkspace(ws, req.user),
  )
  res.json({ workspaces })
})

workspacesRouter.get('/:id', (req, res) => {
  const workspace = getWorkspace(req.params.id)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  res.json({ workspace: annotateWorkspace(workspace, req.user) })
})

workspacesRouter.post('/', requireSystemAdmin, (req, res) => {
  const body = (req.body || {}) as { name?: unknown; sort?: unknown }
  if (typeof body.name !== 'string') {
    res.status(400).json({ error: 'invalid_name' })
    return
  }
  const name = sanitizeWorkspaceName(body.name)
  if (!name) {
    res.status(400).json({ error: 'invalid_name' })
    return
  }
  let sort: number | undefined
  if (body.sort !== undefined) {
    if (typeof body.sort !== 'number' || !Number.isFinite(body.sort)) {
      res.status(400).json({ error: 'invalid_sort' })
      return
    }
    sort = body.sort
  }
  try {
    const workspace = addWorkspace({ name, sort })
    res.status(201).json({ workspace: annotateWorkspace(workspace, req.user) })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'INVALID_NAME') {
      res.status(400).json({ error: 'invalid_name' })
      return
    }
    if (code === 'DUPLICATE_ID') {
      res.status(409).json({ error: 'duplicate_id' })
      return
    }
    console.error('[workspaces/create]', err)
    res.status(500).json({ error: 'create_failed' })
  }
})

workspacesRouter.patch('/:id', requireSystemAdmin, (req, res) => {
  const body = (req.body || {}) as {
    name?: unknown
    sort?: unknown
    archived?: unknown
  }
  const patch: { name?: string; sort?: number; archived?: boolean } = {}
  if (body.name !== undefined) {
    if (typeof body.name !== 'string') {
      res.status(400).json({ error: 'invalid_name' })
      return
    }
    patch.name = body.name
  }
  if (body.sort !== undefined) {
    if (typeof body.sort !== 'number' || !Number.isFinite(body.sort)) {
      res.status(400).json({ error: 'invalid_sort' })
      return
    }
    patch.sort = body.sort
  }
  if (body.archived !== undefined) {
    if (typeof body.archived !== 'boolean') {
      res.status(400).json({ error: 'invalid_archived' })
      return
    }
    patch.archived = body.archived
  }
  if (Object.keys(patch).length === 0) {
    res.status(400).json({ error: 'empty_patch' })
    return
  }
  try {
    const workspace = updateWorkspace(req.params.id, patch)
    if (!workspace) {
      res.status(404).json({ error: 'not_found' })
      return
    }
    res.json({ workspace: annotateWorkspace(workspace, req.user) })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'INVALID_NAME') {
      res.status(400).json({ error: 'invalid_name' })
      return
    }
    if (code === 'INVALID_SORT') {
      res.status(400).json({ error: 'invalid_sort' })
      return
    }
    if (code === 'DEFAULT_WORKSPACE') {
      res.status(400).json({ error: 'default_workspace' })
      return
    }
    console.error('[workspaces/patch]', err)
    res.status(500).json({ error: 'patch_failed' })
  }
})

/**
 * Platform: appoint or add a workspace admin by user id (reader → admin upsert).
 * Orphan recovery runs become_admin settlement only on the first admin.
 */
workspacesRouter.post('/:id/appoint-admin', requireSystemAdmin, (req, res) => {
  const workspace = getWorkspace(req.params.id)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  const wasOrphan = workspace.adminIds.length === 0
  const body = (req.body || {}) as { userId?: unknown }
  const userId = typeof body.userId === 'string' ? body.userId.trim() : ''
  if (!userId) {
    res.status(400).json({ error: 'invalid_user_id', message: '请填写用户 id。' })
    return
  }
  try {
    const membership = upsertWorkspaceMember({
      workspaceId: workspace.id,
      userId,
      role: 'workspace_admin',
    })
    const settled = wasOrphan
      ? settleBecomeAdminRequestsAfterAppoint({
          workspaceId: workspace.id,
          appointedUserId: userId,
          resolvedBy: req.user?.id || 'system',
        })
      : { approved: 0, rejected: 0 }
    const next = getWorkspace(workspace.id)
    res.status(201).json({
      membership: memberPayload(workspace.id, userId, membership.role),
      workspace: next ? annotateWorkspace(next, req.user) : null,
      settledRequests: settled,
    })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'INVALID_MEMBERSHIP' || code === 'WORKSPACE_NOT_FOUND') {
      res.status(400).json({ error: code.toLowerCase() })
      return
    }
    console.error('[workspaces/appoint-admin]', err)
    res.status(500).json({ error: 'appoint_failed' })
  }
})

/** Soft-delete only. */
workspacesRouter.delete('/:id', requireSystemAdmin, (req, res) => {
  try {
    const workspace = softDeleteWorkspace(req.params.id)
    if (!workspace) {
      res.status(404).json({ error: 'not_found' })
      return
    }
    res.json({ workspace: annotateWorkspace(workspace, req.user) })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'DEFAULT_WORKSPACE') {
      res.status(400).json({ error: 'default_workspace' })
      return
    }
    console.error('[workspaces/delete]', err)
    res.status(500).json({ error: 'delete_failed' })
  }
})

workspacesRouter.get('/:id/members', (req, res) => {
  const workspace = getWorkspace(req.params.id)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (!isSystemAdmin(req.user) && !denyUnlessWorkspaceAccess(req, res, workspace.id, 'manage')) {
    return
  }
  const members = listWorkspaceMembers(workspace.id).map((m) =>
    memberPayload(m.workspaceId, m.userId, m.role),
  )
  res.json({ members, workspaceId: workspace.id })
})

workspacesRouter.post('/:id/members', (req, res) => {
  const workspace = getWorkspace(req.params.id)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (!denyUnlessWorkspaceAccess(req, res, workspace.id, 'manage')) return

  const body = (req.body || {}) as { userId?: unknown; role?: unknown; notify?: unknown }
  const userId = typeof body.userId === 'string' ? body.userId.trim() : ''
  if (!userId) {
    res.status(400).json({ error: 'invalid_user_id' })
    return
  }
  const role = parseWorkspaceRole(body.role ?? 'reader')
  if (!role) {
    res.status(400).json({ error: 'invalid_role' })
    return
  }
  const notify = parseNotifyFlag(body.notify)
  const isNew = !listWorkspaceMembers(workspace.id).some((m) => m.userId === userId)

  try {
    const membership = upsertWorkspaceMember(
      {
        workspaceId: workspace.id,
        userId,
        role,
      },
      { suppressAdminGrantedNotify: true },
    )
    scheduleOptionalMemberNotify({
      notify,
      isNew,
      workspaceId: workspace.id,
      userId,
      role: membership.role,
    })
    res.status(201).json({
      membership: memberPayload(workspace.id, userId, membership.role),
      notifyRequested: notify,
      notifyScheduled: Boolean(notify && isNew),
      wecomMessage: getWecomMessagePublicStatus(),
    })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'INVALID_MEMBERSHIP' || code === 'WORKSPACE_NOT_FOUND') {
      res.status(400).json({ error: code.toLowerCase() })
      return
    }
    console.error('[workspaces/members/create]', err)
    res.status(500).json({ error: 'create_failed' })
  }
})

/** Batch add / upsert members. Max 200 ids per request. */
workspacesRouter.post('/:id/members/batch', (req, res) => {
  const workspace = getWorkspace(req.params.id)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (!denyUnlessWorkspaceAccess(req, res, workspace.id, 'manage')) return

  const body = (req.body || {}) as { userIds?: unknown; role?: unknown; notify?: unknown }
  if (!Array.isArray(body.userIds)) {
    res.status(400).json({ error: 'invalid_body', message: '请提交 userIds 数组。' })
    return
  }
  if (body.userIds.length > 200) {
    res.status(400).json({ error: 'too_many_rows', message: '单次最多添加 200 人。' })
    return
  }
  const role = parseWorkspaceRole(body.role ?? 'reader')
  if (!role) {
    res.status(400).json({ error: 'invalid_role' })
    return
  }
  const notify = parseNotifyFlag(body.notify)

  const before = new Set(listWorkspaceMembers(workspace.id).map((m) => m.userId))
  let added = 0
  let updated = 0
  let skipped = 0
  let notifyScheduled = 0
  const errors: Array<{ userId?: string; error: string }> = []
  const memberships: ReturnType<typeof memberPayload>[] = []
  const seen = new Set<string>()

  for (const raw of body.userIds) {
    const userId = typeof raw === 'string' ? raw.trim() : String(raw ?? '').trim()
    if (!userId) {
      skipped += 1
      errors.push({ error: 'invalid_user_id' })
      continue
    }
    if (seen.has(userId)) {
      skipped += 1
      errors.push({ userId, error: 'duplicate_in_batch' })
      continue
    }
    seen.add(userId)
    try {
      const isNew = !before.has(userId)
      const membership = upsertWorkspaceMember(
        {
          workspaceId: workspace.id,
          userId,
          role,
        },
        { suppressAdminGrantedNotify: true },
      )
      if (isNew) added += 1
      else updated += 1
      memberships.push(memberPayload(workspace.id, userId, membership.role))
      if (notify && isNew) {
        scheduleOptionalMemberNotify({
          notify: true,
          isNew: true,
          workspaceId: workspace.id,
          userId,
          role: membership.role,
        })
        notifyScheduled += 1
      }
    } catch (err) {
      const code = (err as { code?: string }).code || 'create_failed'
      skipped += 1
      errors.push({ userId, error: String(code).toLowerCase() })
    }
  }

  res.json({
    added,
    updated,
    skipped,
    errors,
    memberships,
    notifyRequested: notify,
    notifyScheduled,
    wecomMessage: getWecomMessagePublicStatus(),
  })
})
const LAST_ADMIN_HINT =
  '不能卸任或移除最后一名工作区管理员。请先指定其他管理员；若无人接任，需由他人申请「成为工作区管理员」并由系统管理员审批。'

workspacesRouter.patch('/:id/members/:userId', (req, res) => {
  const workspace = getWorkspace(req.params.id)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (!denyUnlessWorkspaceAccess(req, res, workspace.id, 'manage')) return

  const userId = String(req.params.userId || '').trim()
  const body = (req.body || {}) as { role?: unknown }
  const role = parseWorkspaceRole(body.role)
  if (!role) {
    res.status(400).json({ error: 'invalid_role' })
    return
  }
  const existing = listWorkspaceMembers(workspace.id).find((m) => m.userId === userId)
  if (!existing) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  try {
    const membership = upsertWorkspaceMember({ workspaceId: workspace.id, userId, role })
    res.json({ membership: memberPayload(workspace.id, userId, membership.role) })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'LAST_WORKSPACE_ADMIN') {
      res.status(400).json({ error: 'last_workspace_admin', message: LAST_ADMIN_HINT })
      return
    }
    if (code === 'INVALID_MEMBERSHIP' || code === 'WORKSPACE_NOT_FOUND') {
      res.status(400).json({ error: code.toLowerCase() })
      return
    }
    throw err
  }
})

workspacesRouter.delete('/:id/members/:userId', (req, res) => {
  const workspace = getWorkspace(req.params.id)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (!denyUnlessWorkspaceAccess(req, res, workspace.id, 'manage')) return

  const userId = String(req.params.userId || '').trim()
  const existing = listWorkspaceMembers(workspace.id).find((m) => m.userId === userId)
  if (!existing) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  try {
    removeWorkspaceMember(workspace.id, userId)
    res.status(204).end()
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'LAST_WORKSPACE_ADMIN') {
      res.status(400).json({ error: 'last_workspace_admin', message: LAST_ADMIN_HINT })
      return
    }
    console.error('[workspaces/members/delete]', err)
    res.status(500).json({ error: 'delete_failed' })
  }
})

/**
 * Self-service resign: workspace admin steps down as reader, or leaves the roster.
 * Last admin is blocked — orphan recovery stays on become_admin + system admin.
 */
workspacesRouter.post('/:id/resign', requireAuth, (req, res) => {
  const workspace = getWorkspace(req.params.id)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  const user = req.user
  if (!user) {
    res.status(400).json({
      error: 'resign_unavailable',
      message: '当前登录模式无法识别个人身份，不能卸任。',
    })
    return
  }

  const access = getWorkspaceAccess(user, workspace.id)
  if (access.myRole !== 'workspace_admin') {
    res.status(403).json({
      error: 'not_workspace_admin',
      message: '只有本区工作区管理员可以卸任。',
    })
    return
  }

  const body = (req.body || {}) as { keepAs?: unknown }
  const keepRaw = String(body.keepAs || 'reader')
    .trim()
    .toLowerCase()
  const keepAs = keepRaw === 'leave' || keepRaw === 'none' || keepRaw === 'exit' ? 'leave' : 'reader'

  try {
    // Self-service: no WeCom ping to yourself.
    if (keepAs === 'leave') {
      removeWorkspaceMember(workspace.id, user.id, { suppressAdminRevokedNotify: true })
      const next = getWorkspace(workspace.id)
      res.json({
        keepAs,
        removed: true,
        workspace: next ? annotateWorkspace(next, user) : null,
      })
      return
    }
    const membership = upsertWorkspaceMember(
      {
        workspaceId: workspace.id,
        userId: user.id,
        role: 'reader',
      },
      { suppressAdminRevokedNotify: true },
    )
    const next = getWorkspace(workspace.id)
    res.json({
      keepAs,
      membership: memberPayload(workspace.id, user.id, membership.role),
      workspace: next ? annotateWorkspace(next, user) : null,
    })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'LAST_WORKSPACE_ADMIN') {
      res.status(400).json({ error: 'last_workspace_admin', message: LAST_ADMIN_HINT })
      return
    }
    console.error('[workspaces/resign]', err)
    res.status(500).json({ error: 'resign_failed' })
  }
})

workspacesRouter.post('/:id/join-requests', requireAuth, (req, res) => {
  const workspace = getWorkspace(req.params.id)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  const body = (req.body || {}) as { kind?: unknown }
  const kindRaw = String(body.kind || '').trim().toLowerCase()
  const access = getWorkspaceAccess(req.user, workspace.id)

  let kind: JoinRequestKind
  if (kindRaw === 'become_admin' || kindRaw === 'admin') {
    kind = 'become_admin'
  } else if (kindRaw === 'join' || kindRaw === 'reader' || kindRaw === 'member' || !kindRaw) {
    kind = 'join'
  } else {
    res.status(400).json({ error: 'invalid_kind' })
    return
  }

  if (kind === 'become_admin') {
    if (!access.canApplyAdmin) {
      res.status(400).json({
        error: access.hasAdmin ? 'has_admin' : 'cannot_apply_admin',
      })
      return
    }
  } else if (!access.canApply) {
    res.status(400).json({
      error: access.myRole ? 'already_member' : 'no_admin',
    })
    return
  }

  try {
    const request = createJoinRequest({
      workspaceId: workspace.id,
      userId: req.user!.id,
      displayName: req.user!.displayName,
      kind,
    })
    res.status(201).json({ request })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (
      code === 'ALREADY_MEMBER' ||
      code === 'ALREADY_ADMIN' ||
      code === 'HAS_ADMIN' ||
      code === 'NO_ADMIN'
    ) {
      res.status(400).json({ error: code.toLowerCase() })
      return
    }
    console.error('[workspaces/join-requests/create]', err)
    res.status(500).json({ error: 'create_failed' })
  }
})

workspacesRouter.get('/:id/join-requests', (req, res) => {
  const workspace = getWorkspace(req.params.id)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  const access = getWorkspaceAccess(req.user, workspace.id)
  const statusRaw = typeof req.query.status === 'string' ? req.query.status : 'pending'
  const status =
    statusRaw === 'all' || statusRaw === 'approved' || statusRaw === 'rejected'
      ? statusRaw
      : 'pending'
  const kindRaw = typeof req.query.kind === 'string' ? req.query.kind : 'all'
  const kind =
    kindRaw === 'join' || kindRaw === 'become_admin' || kindRaw === 'all' ? kindRaw : 'all'

  // Workspace admin: members / join applications.
  if (access.canManageMembers) {
    res.json({
      requests: listJoinRequests(workspace.id, { status, kind }),
      workspaceId: workspace.id,
    })
    return
  }

  // System admin only reviews become_admin when the workspace has no admin yet.
  // They do not list or handle ordinary join requests.
  if (isSystemAdmin(req.user) && !access.hasAdmin) {
    if (kind === 'join') {
      res.json({ requests: [], workspaceId: workspace.id })
      return
    }
    res.json({
      requests: listJoinRequests(workspace.id, {
        status,
        kind: kind === 'all' ? 'become_admin' : kind,
      }),
      workspaceId: workspace.id,
    })
    return
  }

  res.status(403).json({ error: 'FORBIDDEN' })
})

workspacesRouter.post('/:id/join-requests/:rid/approve', (req, res) => {
  const workspace = getWorkspace(req.params.id)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  const pending = listJoinRequests(workspace.id, { status: 'pending' }).find(
    (r) => r.id === req.params.rid,
  )
  if (!pending) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (pending.kind === 'become_admin') {
    // Platform duty only — not a workspace-admin action.
    if (!isSystemAdmin(req.user)) {
      res.status(403).json({ error: 'FORBIDDEN' })
      return
    }
    if (workspace.adminIds.length > 0) {
      res.status(400).json({
        error: 'has_admin',
        message: '本区已有工作区管理员，不再审批「成为管理员」申请。',
      })
      return
    }
  } else if (!denyUnlessWorkspaceAccess(req, res, workspace.id, 'manage')) {
    // Join approvals: workspace admin only (system admin does not substitute).
    return
  }

  const body = (req.body || {}) as { role?: unknown }
  const role =
    pending.kind === 'become_admin'
      ? 'workspace_admin'
      : body.role !== undefined
        ? parseWorkspaceRole(body.role)
        : 'reader'
  if (!role) {
    res.status(400).json({ error: 'invalid_role' })
    return
  }
  try {
    const result = approveJoinRequest({
      workspaceId: workspace.id,
      requestId: req.params.rid,
      resolvedBy: req.user!.id,
      role,
    })
    // Same settle as appoint-admin: clear the rest of the orphan queue.
    const settled =
      pending.kind === 'become_admin'
        ? settleBecomeAdminRequestsAfterAppoint({
            workspaceId: workspace.id,
            appointedUserId: result.request.userId,
            resolvedBy: req.user?.id || 'system',
          })
        : undefined
    res.json({
      request: result.request,
      membership: memberPayload(workspace.id, result.request.userId, result.role),
      settledRequests: settled,
    })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'NOT_FOUND') {
      res.status(404).json({ error: 'not_found' })
      return
    }
    if (code === 'NOT_PENDING') {
      res.status(409).json({ error: 'not_pending' })
      return
    }
    console.error('[workspaces/join-requests/approve]', err)
    res.status(500).json({ error: 'approve_failed' })
  }
})

workspacesRouter.post('/:id/join-requests/:rid/reject', (req, res) => {
  const workspace = getWorkspace(req.params.id)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  const pending = listJoinRequests(workspace.id, { status: 'pending' }).find(
    (r) => r.id === req.params.rid,
  )
  if (!pending) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (pending.kind === 'become_admin') {
    if (!isSystemAdmin(req.user)) {
      res.status(403).json({ error: 'FORBIDDEN' })
      return
    }
  } else if (!denyUnlessWorkspaceAccess(req, res, workspace.id, 'manage')) {
    return
  }
  try {
    const request = rejectJoinRequest({
      workspaceId: workspace.id,
      requestId: req.params.rid,
      resolvedBy: req.user!.id,
    })
    res.json({ request })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'NOT_FOUND') {
      res.status(404).json({ error: 'not_found' })
      return
    }
    if (code === 'NOT_PENDING') {
      res.status(409).json({ error: 'not_pending' })
      return
    }
    console.error('[workspaces/join-requests/reject]', err)
    res.status(500).json({ error: 'reject_failed' })
  }
})
