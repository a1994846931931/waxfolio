import { Router } from 'express'
import {
  addWorkspace,
  getWorkspace,
  listWorkspaces,
  sanitizeWorkspaceName,
  updateWorkspace,
} from '../storage/workspaceStore.js'

export const workspacesRouter = Router()

workspacesRouter.get('/', (req, res) => {
  const includeArchived =
    req.query.includeArchived === '1' || req.query.includeArchived === 'true'
  res.json({ workspaces: listWorkspaces({ includeArchived }) })
})

workspacesRouter.get('/:id', (req, res) => {
  const workspace = getWorkspace(req.params.id)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  res.json({ workspace })
})

workspacesRouter.post('/', (req, res) => {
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
    res.status(201).json({ workspace })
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

workspacesRouter.patch('/:id', (req, res) => {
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
    res.json({ workspace })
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
