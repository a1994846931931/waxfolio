import { Router } from 'express'
import { nanoid } from 'nanoid'
import { denyUnlessWorkspaceAccess } from '../auth/workspaceAccess.js'
import {
  addFolder,
  getFolder,
  listFolders,
  restoreFolder,
  sanitizeDisplayName,
  softDeleteFolder,
  updateFolder,
} from '../storage/catalog.js'
import { purgeStoredFolder } from '../storage/blobStore.js'
import { resolveActiveWorkspaceId } from '../storage/workspaceStore.js'

export const foldersRouter = Router()

function readWorkspaceId(req: { query: Record<string, unknown>; body?: unknown }): string {
  const q = req.query.workspaceId
  if (typeof q === 'string' && q.trim()) return resolveActiveWorkspaceId(q)
  const body = (req.body || {}) as { workspaceId?: unknown }
  if (typeof body.workspaceId === 'string' && body.workspaceId.trim()) {
    return resolveActiveWorkspaceId(body.workspaceId)
  }
  return resolveActiveWorkspaceId('')
}

foldersRouter.get('/', (req, res) => {
  try {
    const workspaceId = readWorkspaceId(req)
    if (!denyUnlessWorkspaceAccess(req, res, workspaceId, 'read')) return
    const trash =
      req.query.trash === '1' || req.query.trash === 'true'
        ? true
        : req.query.trash === 'all'
          ? ('all' as const)
          : false
    res.json({ folders: listFolders({ trash, workspaceId }), workspaceId })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'WORKSPACE_NOT_FOUND') {
      res.status(404).json({ error: 'workspace_not_found' })
      return
    }
    throw err
  }
})

foldersRouter.get('/:id', (req, res) => {
  const folder = getFolder(req.params.id)
  if (!folder) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (!denyUnlessWorkspaceAccess(req, res, folder.workspaceId, 'read')) return
  res.json({ folder })
})

foldersRouter.post('/', (req, res) => {
  const body = (req.body || {}) as {
    name?: unknown
    parentId?: unknown
    sort?: unknown
    workspaceId?: unknown
  }
  if (typeof body.name !== 'string') {
    res.status(400).json({ error: 'invalid_name' })
    return
  }
  const name = sanitizeDisplayName(body.name)
  if (!name) {
    res.status(400).json({ error: 'invalid_name' })
    return
  }

  let parentId: string | null = null
  if (body.parentId !== undefined && body.parentId !== null) {
    if (typeof body.parentId !== 'string') {
      res.status(400).json({ error: 'invalid_parent' })
      return
    }
    parentId = body.parentId
  }

  let sort = 0
  if (body.sort !== undefined) {
    if (typeof body.sort !== 'number' || !Number.isFinite(body.sort)) {
      res.status(400).json({ error: 'invalid_sort' })
      return
    }
    sort = body.sort
  }

  const now = new Date().toISOString()
  try {
    const workspaceId = resolveActiveWorkspaceId(body.workspaceId)
    if (!denyUnlessWorkspaceAccess(req, res, workspaceId, 'write')) return
    const folder = addFolder({
      id: nanoid(12),
      workspaceId,
      parentId,
      name,
      sort,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    })
    res.status(201).json({ folder })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'WORKSPACE_NOT_FOUND') {
      res.status(404).json({ error: 'workspace_not_found' })
      return
    }
    if (code === 'PARENT_NOT_FOUND') {
      res.status(400).json({ error: 'parent_not_found' })
      return
    }
    if (code === 'FOLDER_IN_TRASH') {
      res.status(409).json({ error: 'folder_in_trash' })
      return
    }
    if (code === 'WORKSPACE_MISMATCH') {
      res.status(400).json({ error: 'workspace_mismatch' })
      return
    }
    console.error('[folders/create]', err)
    res.status(500).json({ error: 'create_failed' })
  }
})

foldersRouter.post('/:id/restore', (req, res) => {
  const existed = getFolder(req.params.id)
  if (!existed) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (!denyUnlessWorkspaceAccess(req, res, existed.workspaceId, 'write')) return
  try {
    const folder = restoreFolder(req.params.id)
    if (!folder) {
      res.status(404).json({ error: 'not_found' })
      return
    }
    res.json({ folder })
  } catch (err) {
    console.error('[folders/restore]', err)
    res.status(500).json({ error: 'restore_failed' })
  }
})

foldersRouter.patch('/:id', (req, res) => {
  const body = (req.body || {}) as {
    name?: unknown
    parentId?: unknown
    sort?: unknown
  }
  const patch: { name?: string; parentId?: string | null; sort?: number } = {}

  if (body.name !== undefined) {
    if (typeof body.name !== 'string') {
      res.status(400).json({ error: 'invalid_name' })
      return
    }
    patch.name = body.name
  }
  if (body.parentId !== undefined) {
    if (body.parentId !== null && typeof body.parentId !== 'string') {
      res.status(400).json({ error: 'invalid_parent' })
      return
    }
    patch.parentId = body.parentId as string | null
  }
  if (body.sort !== undefined) {
    if (typeof body.sort !== 'number') {
      res.status(400).json({ error: 'invalid_sort' })
      return
    }
    patch.sort = body.sort
  }

  if (
    patch.name === undefined &&
    patch.parentId === undefined &&
    patch.sort === undefined
  ) {
    res.status(400).json({ error: 'empty_patch' })
    return
  }

  const existed = getFolder(req.params.id)
  if (!existed) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (!denyUnlessWorkspaceAccess(req, res, existed.workspaceId, 'write')) return

  try {
    const folder = updateFolder(req.params.id, patch)
    if (!folder) {
      res.status(404).json({ error: 'not_found' })
      return
    }
    res.json({ folder })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'INVALID_NAME') {
      res.status(400).json({ error: 'invalid_name' })
      return
    }
    if (code === 'INVALID_PARENT' || code === 'PARENT_NOT_FOUND') {
      res.status(400).json({ error: 'invalid_parent' })
      return
    }
    if (code === 'INVALID_SORT') {
      res.status(400).json({ error: 'invalid_sort' })
      return
    }
    if (code === 'FOLDER_IN_TRASH') {
      res.status(409).json({ error: 'folder_in_trash' })
      return
    }
    if (code === 'WORKSPACE_MISMATCH') {
      res.status(400).json({ error: 'workspace_mismatch' })
      return
    }
    console.error('[folders/patch]', err)
    res.status(500).json({ error: 'patch_failed' })
  }
})

foldersRouter.delete('/:id', (req, res) => {
  const purge = req.query.purge === '1' || req.query.purge === 'true'
  const existed = getFolder(req.params.id)
  if (!existed) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (!denyUnlessWorkspaceAccess(req, res, existed.workspaceId, 'write')) return
  try {
    if (purge) {
      const ok = purgeStoredFolder(req.params.id)
      if (!ok) {
        res.status(404).json({ error: 'not_found' })
        return
      }
    } else {
      const folder = softDeleteFolder(req.params.id)
      if (!folder) {
        res.status(404).json({ error: 'not_found' })
        return
      }
    }
    res.status(204).end()
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'NOT_IN_TRASH') {
      res.status(409).json({ error: 'not_in_trash' })
      return
    }
    if (code === 'FOLDER_NOT_EMPTY') {
      res.status(409).json({ error: 'folder_not_empty' })
      return
    }
    console.error('[folders/delete]', err)
    res.status(500).json({ error: 'delete_failed' })
  }
})
