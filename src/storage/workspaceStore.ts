import fs from 'node:fs'
import { nanoid } from 'nanoid'
import { config } from '../config.js'

export const DEFAULT_WORKSPACE_ID = 'default'

export type WorkspaceRecord = {
  id: string
  name: string
  sort: number
  createdAt: string
  updatedAt: string
  /** Soft-hide from switcher; data retained. */
  archivedAt: string | null
}

type WorkspacesDoc = {
  version: 1
  workspaces: WorkspaceRecord[]
}

export type WorkspacePatch = {
  name?: string
  sort?: number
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
      },
    ],
  }
}

function normalize(raw: Partial<WorkspaceRecord> & { id?: string; name?: string }): WorkspaceRecord | null {
  const id = String(raw.id || '').trim()
  const name = sanitizeWorkspaceName(raw.name || '')
  if (!id || !name) return null
  return {
    id,
    name,
    sort: typeof raw.sort === 'number' && Number.isFinite(raw.sort) ? raw.sort : 0,
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || raw.createdAt || new Date().toISOString(),
    archivedAt: raw.archivedAt || null,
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
    if (!workspaces.some((w) => w.id === DEFAULT_WORKSPACE_ID)) {
      const now = new Date().toISOString()
      workspaces.unshift({
        id: DEFAULT_WORKSPACE_ID,
        name: '默认工作区',
        sort: 0,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
      })
    }
    const doc: WorkspacesDoc = { version: 1, workspaces }
    if (list.length !== workspaces.length || !list.some((w) => w?.id === DEFAULT_WORKSPACE_ID)) {
      writeDoc(doc)
    }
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

/** Ensure file + default workspace exist (startup / first access). */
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

export function addWorkspace(input: { name: string; sort?: number; id?: string }): WorkspaceRecord {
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
