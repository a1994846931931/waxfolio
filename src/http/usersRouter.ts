import { Router } from 'express'
import {
  canManageAnyWorkspace,
  isSystemAdmin,
  requireSystemAdmin,
} from '../auth/workspaceAccess.js'
import { importUsers, listUsers, searchUsers } from '../auth/userStore.js'
import type { UserImportRow } from '../auth/types.js'
import { resolveAuthMode } from '../auth/authService.js'

export const usersRouter = Router()

function requireDirectoryAccess(
  req: import('express').Request,
  res: import('express').Response,
  next: import('express').NextFunction,
): void {
  if (!req.user && resolveAuthMode() === 'sso') {
    res.status(401).json({ error: 'AUTH_REQUIRED' })
    return
  }
  if (isSystemAdmin(req.user) || canManageAnyWorkspace(req.user)) {
    next()
    return
  }
  res.status(403).json({ error: 'FORBIDDEN' })
}

/** Workspace managers + system admins: pick users by name/phone (no role). */
usersRouter.get('/directory', requireDirectoryAccess, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : ''
  const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 30
  const users = searchUsers(q, { limit: Number.isFinite(limitRaw) ? limitRaw : 30 })
  res.json({ users, q })
})

usersRouter.get('/', requireSystemAdmin, (_req, res) => {
  res.json({ users: listUsers() })
})

usersRouter.post('/import', requireSystemAdmin, (req, res) => {
  const body = (req.body || {}) as { users?: unknown }
  if (!Array.isArray(body.users)) {
    res.status(400).json({ error: 'invalid_body', message: '请提交 users 数组。' })
    return
  }
  if (body.users.length > 5000) {
    res.status(400).json({ error: 'too_many_rows', message: '单次最多导入 5000 行。' })
    return
  }

  const rows: UserImportRow[] = []
  for (const raw of body.users) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      rows.push({ id: '', displayName: '' })
      continue
    }
    const row = raw as Record<string, unknown>
    rows.push({
      id: typeof row.id === 'string' ? row.id : String(row.id ?? ''),
      displayName:
        typeof row.displayName === 'string' ? row.displayName : String(row.displayName ?? ''),
      phone:
        row.phone === undefined || row.phone === null
          ? undefined
          : typeof row.phone === 'string'
            ? row.phone
            : String(row.phone),
    })
  }

  const result = importUsers(rows)
  res.json(result)
})
