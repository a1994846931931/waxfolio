import fs from 'node:fs'
import { config } from '../config.js'
import { decodeUploadFilename } from '../util/filenameEncoding.js'
import { DEFAULT_WORKSPACE_ID } from './workspaceStore.js'

export type FolderRecord = {
  id: string
  /** Isolation boundary; folders never cross workspaces. */
  workspaceId: string
  /** null = top-level */
  parentId: string | null
  name: string
  sort: number
  createdAt: string
  updatedAt: string
  /** ISO timestamp when moved to trash; null = active */
  deletedAt: string | null
}

export type FileRecord = {
  id: string
  workspaceId: string
  originalName: string
  mimeType: string
  size: number
  contentSha256: string
  createdAt: string
  updatedAt: string
  /** When false, hidden from the reader list. Admin still sees it. */
  visible: boolean
  /** null = unfiled (root) */
  folderId: string | null
  /** ISO timestamp when moved to trash; null = active */
  deletedAt: string | null
}

export type FilePatch = {
  originalName?: string
  visible?: boolean
  /** Pass null to move to unfiled. */
  folderId?: string | null
}

export type FolderPatch = {
  name?: string
  parentId?: string | null
  sort?: number
}

export type ListFilesOptions = {
  /** Required for listing; scopes results to one workspace. */
  workspaceId?: string
  /** Include hidden files (admin). Default false. */
  includeHidden?: boolean
  /** Case-insensitive substring match on originalName. */
  q?: string
  /** Exact folder filter. Use null for unfiled only. Omit for all. */
  folderId?: string | null
  /**
   * `false` (default): active only.
   * `true`: trash only.
   * `'all'`: both.
   */
  trash?: boolean | 'all'
}

export type ListFoldersOptions = {
  workspaceId?: string
  trash?: boolean | 'all'
}

type CatalogDoc = {
  version: 1
  folders: FolderRecord[]
  files: FileRecord[]
}

type RawFile = Omit<
  FileRecord,
  'updatedAt' | 'visible' | 'folderId' | 'deletedAt' | 'workspaceId'
> & {
  updatedAt?: string
  visible?: boolean
  folderId?: string | null
  deletedAt?: string | null
  workspaceId?: string
}

type RawFolder = Omit<
  FolderRecord,
  'updatedAt' | 'parentId' | 'sort' | 'deletedAt' | 'workspaceId'
> & {
  updatedAt?: string
  parentId?: string | null
  sort?: number
  deletedAt?: string | null
  workspaceId?: string
}

function isTrashed(row: { deletedAt: string | null }): boolean {
  return Boolean(row.deletedAt)
}

function normalizeFile(raw: RawFile): FileRecord {
  return {
    id: raw.id,
    workspaceId: String(raw.workspaceId || '').trim() || DEFAULT_WORKSPACE_ID,
    originalName: decodeUploadFilename(raw.originalName),
    mimeType: raw.mimeType,
    size: raw.size,
    contentSha256: raw.contentSha256,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt || raw.createdAt,
    visible: raw.visible !== false,
    folderId: raw.folderId ?? null,
    deletedAt: raw.deletedAt || null,
  }
}

function normalizeFolder(raw: RawFolder): FolderRecord {
  return {
    id: raw.id,
    workspaceId: String(raw.workspaceId || '').trim() || DEFAULT_WORKSPACE_ID,
    parentId: raw.parentId ?? null,
    name: raw.name,
    sort: typeof raw.sort === 'number' ? raw.sort : 0,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt || raw.createdAt,
    deletedAt: raw.deletedAt || null,
  }
}

function readDoc(): CatalogDoc {
  const raw = fs.readFileSync(config.catalogPath, 'utf8')
  const parsed = JSON.parse(raw) as unknown

  let folders: RawFolder[] = []
  let files: RawFile[] = []

  if (Array.isArray(parsed)) {
    files = parsed as RawFile[]
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as { folders?: RawFolder[]; files?: RawFile[] }
    folders = Array.isArray(obj.folders) ? obj.folders : []
    files = Array.isArray(obj.files) ? obj.files : []
  } else {
    throw new Error('catalog.json is invalid')
  }

  const doc: CatalogDoc = {
    version: 1,
    folders: folders.map(normalizeFolder),
    files: files.map(normalizeFile),
  }

  // Drop file→folder links that point nowhere.
  const folderIds = new Set(doc.folders.map((f) => f.id))
  for (const file of doc.files) {
    if (file.folderId && !folderIds.has(file.folderId)) file.folderId = null
  }
  // Orphan parent links → root.
  for (const folder of doc.folders) {
    if (folder.parentId && !folderIds.has(folder.parentId)) folder.parentId = null
  }

  // Folder links must stay inside the same workspace.
  const folderById = new Map(doc.folders.map((f) => [f.id, f]))
  for (const file of doc.files) {
    if (!file.folderId) continue
    const folder = folderById.get(file.folderId)
    if (!folder) {
      file.folderId = null
      continue
    }
    if (folder.workspaceId !== file.workspaceId) {
      file.workspaceId = folder.workspaceId
    }
  }
  for (const folder of doc.folders) {
    if (!folder.parentId) continue
    const parent = folderById.get(folder.parentId)
    if (!parent || parent.workspaceId !== folder.workspaceId) {
      folder.parentId = null
    }
  }

  const dirty =
    Array.isArray(parsed) ||
    doc.files.some((f, i) => {
      const src = files[i]
      return (
        f.originalName !== src.originalName ||
        src.visible === undefined ||
        !src.updatedAt ||
        src.folderId === undefined ||
        src.deletedAt === undefined ||
        !src.workspaceId
      )
    }) ||
    doc.folders.some((f, i) => {
      const src = folders[i]
      return (
        !src.updatedAt ||
        src.parentId === undefined ||
        src.sort === undefined ||
        src.deletedAt === undefined ||
        !src.workspaceId
      )
    })

  if (dirty) writeDoc(doc)
  return doc
}

function writeDoc(doc: CatalogDoc): void {
  const payload: CatalogDoc = {
    version: 1,
    folders: doc.folders,
    files: doc.files,
  }
  const tmp = `${config.catalogPath}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, config.catalogPath)
}

function withDoc<T>(fn: (doc: CatalogDoc) => T): T {
  const doc = readDoc()
  return fn(doc)
}

function matchTrash<T extends { deletedAt: string | null }>(
  rows: T[],
  trash: boolean | 'all' | undefined,
): T[] {
  if (trash === 'all') return rows
  if (trash === true) return rows.filter(isTrashed)
  return rows.filter((r) => !isTrashed(r))
}

/** Collect folder id + all descendant folder ids (any trash state). */
function collectSubtreeIds(folders: FolderRecord[], rootId: string): Set<string> {
  const ids = new Set<string>([rootId])
  let grew = true
  while (grew) {
    grew = false
    for (const f of folders) {
      if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
        ids.add(f.id)
        grew = true
      }
    }
  }
  return ids
}

function requireActiveFolder(
  doc: CatalogDoc,
  folderId: string | null | undefined,
  workspaceId?: string,
): void {
  if (!folderId) return
  const folder = doc.folders.find((f) => f.id === folderId)
  if (!folder) {
    throw Object.assign(new Error('folder not found'), { code: 'FOLDER_NOT_FOUND' })
  }
  if (isTrashed(folder)) {
    throw Object.assign(new Error('folder in trash'), { code: 'FOLDER_IN_TRASH' })
  }
  if (workspaceId && folder.workspaceId !== workspaceId) {
    throw Object.assign(new Error('workspace mismatch'), { code: 'WORKSPACE_MISMATCH' })
  }
}

export function listFolders(opts: ListFoldersOptions = {}): FolderRecord[] {
  return withDoc((doc) => {
    let rows = matchTrash(doc.folders, opts.trash)
    if (opts.workspaceId) {
      rows = rows.filter((r) => r.workspaceId === opts.workspaceId)
    }
    return [...rows].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'zh'))
  })
}

export function getFolder(id: string): FolderRecord | undefined {
  return withDoc((doc) => doc.folders.find((f) => f.id === id))
}

export function addFolder(record: FolderRecord): FolderRecord {
  return withDoc((doc) => {
    if (doc.folders.some((f) => f.id === record.id)) {
      throw new Error('duplicate folder id')
    }
    const workspaceId = String(record.workspaceId || '').trim() || DEFAULT_WORKSPACE_ID
    if (record.parentId) {
      const parent = doc.folders.find((f) => f.id === record.parentId)
      if (!parent) {
        throw Object.assign(new Error('parent not found'), { code: 'PARENT_NOT_FOUND' })
      }
      if (isTrashed(parent)) {
        throw Object.assign(new Error('parent in trash'), { code: 'FOLDER_IN_TRASH' })
      }
      if (parent.workspaceId !== workspaceId) {
        throw Object.assign(new Error('workspace mismatch'), { code: 'WORKSPACE_MISMATCH' })
      }
    }
    const next = normalizeFolder({
      ...record,
      workspaceId,
      deletedAt: record.deletedAt ?? null,
    })
    doc.folders.push(next)
    writeDoc(doc)
    return next
  })
}

export function updateFolder(id: string, patch: FolderPatch): FolderRecord | undefined {
  return withDoc((doc) => {
    const idx = doc.folders.findIndex((f) => f.id === id)
    if (idx < 0) return undefined
    const current = doc.folders[idx]
    if (isTrashed(current)) {
      throw Object.assign(new Error('folder in trash'), { code: 'FOLDER_IN_TRASH' })
    }
    const next: FolderRecord = {
      ...current,
      updatedAt: new Date().toISOString(),
    }

    if (patch.name !== undefined) {
      const name = sanitizeDisplayName(patch.name)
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
    if (patch.parentId !== undefined) {
      if (patch.parentId === id) {
        throw Object.assign(new Error('invalid parent'), { code: 'INVALID_PARENT' })
      }
      if (patch.parentId) {
        const parent = doc.folders.find((f) => f.id === patch.parentId)
        if (!parent) {
          throw Object.assign(new Error('parent not found'), { code: 'PARENT_NOT_FOUND' })
        }
        if (isTrashed(parent)) {
          throw Object.assign(new Error('parent in trash'), { code: 'FOLDER_IN_TRASH' })
        }
        if (parent.workspaceId !== current.workspaceId) {
          throw Object.assign(new Error('workspace mismatch'), { code: 'WORKSPACE_MISMATCH' })
        }
        if (isDescendant(doc.folders, id, patch.parentId)) {
          throw Object.assign(new Error('cycle'), { code: 'INVALID_PARENT' })
        }
      }
      next.parentId = patch.parentId
    }

    doc.folders[idx] = next
    writeDoc(doc)
    return next
  })
}

/** True if `maybeChild` is under `ancestorId` (including deep). */
function isDescendant(
  folders: FolderRecord[],
  ancestorId: string,
  maybeChild: string,
): boolean {
  let cur: string | null = maybeChild
  const byId = new Map(folders.map((f) => [f.id, f]))
  const seen = new Set<string>()
  while (cur) {
    if (cur === ancestorId) return true
    if (seen.has(cur)) break
    seen.add(cur)
    cur = byId.get(cur)?.parentId ?? null
  }
  return false
}

/**
 * Soft-delete a folder and cascade to descendant folders + files inside the subtree.
 */
export function softDeleteFolder(id: string): FolderRecord | undefined {
  return withDoc((doc) => {
    const folder = doc.folders.find((f) => f.id === id)
    if (!folder) return undefined
    if (isTrashed(folder)) return folder

    const now = new Date().toISOString()
    const subtree = collectSubtreeIds(doc.folders, id)
    for (const f of doc.folders) {
      if (subtree.has(f.id) && !isTrashed(f)) {
        f.deletedAt = now
        f.updatedAt = now
      }
    }
    for (const file of doc.files) {
      if (file.folderId && subtree.has(file.folderId) && !isTrashed(file)) {
        file.deletedAt = now
        file.updatedAt = now
      }
    }
    writeDoc(doc)
    return doc.folders.find((f) => f.id === id)
  })
}

/**
 * Restore a folder and cascade-restore trashed descendants + files still under the subtree.
 * If the parent is still trashed, reparent to root.
 */
export function restoreFolder(id: string): FolderRecord | undefined {
  return withDoc((doc) => {
    const folder = doc.folders.find((f) => f.id === id)
    if (!folder) return undefined
    if (!isTrashed(folder)) return folder

    const now = new Date().toISOString()
    const subtree = collectSubtreeIds(doc.folders, id)

    if (folder.parentId) {
      const parent = doc.folders.find((f) => f.id === folder.parentId)
      if (!parent || isTrashed(parent)) folder.parentId = null
    }

    for (const f of doc.folders) {
      if (subtree.has(f.id) && isTrashed(f)) {
        f.deletedAt = null
        f.updatedAt = now
      }
    }
    for (const file of doc.files) {
      if (file.folderId && subtree.has(file.folderId) && isTrashed(file)) {
        file.deletedAt = null
        file.updatedAt = now
      }
    }
    writeDoc(doc)
    return doc.folders.find((f) => f.id === id)
  })
}

/**
 * Permanently remove a trashed folder and its trashed subtree (folders + files).
 * Returns purged file ids so callers can remove blobs.
 */
export function purgeFolder(id: string): { ok: boolean; purgedFileIds: string[] } {
  return withDoc((doc) => {
    const folder = doc.folders.find((f) => f.id === id)
    if (!folder) return { ok: false, purgedFileIds: [] }
    if (!isTrashed(folder)) {
      throw Object.assign(new Error('not in trash'), { code: 'NOT_IN_TRASH' })
    }

    const subtree = collectSubtreeIds(doc.folders, id)
    const purgedFileIds: string[] = []
    for (const file of doc.files) {
      if (file.folderId && subtree.has(file.folderId)) {
        if (!isTrashed(file)) {
          throw Object.assign(new Error('active file in subtree'), { code: 'FOLDER_NOT_EMPTY' })
        }
        purgedFileIds.push(file.id)
      }
    }
    for (const fid of subtree) {
      const child = doc.folders.find((f) => f.id === fid)
      if (child && !isTrashed(child)) {
        throw Object.assign(new Error('active folder in subtree'), { code: 'FOLDER_NOT_EMPTY' })
      }
    }

    doc.files = doc.files.filter((f) => !purgedFileIds.includes(f.id))
    doc.folders = doc.folders.filter((f) => !subtree.has(f.id))
    writeDoc(doc)
    return { ok: true, purgedFileIds }
  })
}

/** @deprecated use softDeleteFolder — kept name for older call sites during migration */
export function removeFolder(id: string): boolean {
  return Boolean(softDeleteFolder(id))
}

export function listFiles(opts: ListFilesOptions = {}): FileRecord[] {
  return withDoc((doc) => {
    let rows = matchTrash(doc.files, opts.trash)
    if (opts.workspaceId) {
      rows = rows.filter((r) => r.workspaceId === opts.workspaceId)
    }
    if (!opts.includeHidden) {
      rows = rows.filter((r) => r.visible)
    }
    if (opts.folderId !== undefined) {
      rows = rows.filter((r) => r.folderId === opts.folderId)
    }
    const q = opts.q?.trim().toLowerCase()
    if (q) {
      rows = rows.filter((r) => r.originalName.toLowerCase().includes(q))
    }
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  })
}

export function getFile(id: string): FileRecord | undefined {
  return withDoc((doc) => doc.files.find((r) => r.id === id))
}

export function addFile(record: FileRecord): void {
  withDoc((doc) => {
    if (doc.files.some((r) => r.id === record.id)) {
      throw new Error('duplicate file id')
    }
    const next = normalizeFile({
      ...record,
      workspaceId: String(record.workspaceId || '').trim() || DEFAULT_WORKSPACE_ID,
      deletedAt: record.deletedAt ?? null,
    })
    requireActiveFolder(doc, next.folderId, next.workspaceId)
    doc.files.push(next)
    writeDoc(doc)
  })
}

export function updateFile(id: string, patch: FilePatch): FileRecord | undefined {
  return withDoc((doc) => {
    const idx = doc.files.findIndex((r) => r.id === id)
    if (idx < 0) return undefined

    const current = doc.files[idx]
    if (isTrashed(current)) {
      throw Object.assign(new Error('file in trash'), { code: 'FILE_IN_TRASH' })
    }
    const next: FileRecord = {
      ...current,
      updatedAt: new Date().toISOString(),
    }

    if (patch.originalName !== undefined) {
      const name = sanitizeDisplayName(patch.originalName)
      if (!name) {
        throw Object.assign(new Error('invalid name'), { code: 'INVALID_NAME' })
      }
      next.originalName = name
    }
    if (patch.visible !== undefined) {
      next.visible = Boolean(patch.visible)
    }
    if (patch.folderId !== undefined) {
      requireActiveFolder(doc, patch.folderId, current.workspaceId)
      next.folderId = patch.folderId
    }

    doc.files[idx] = next
    writeDoc(doc)
    return next
  })
}

export function softDeleteFile(id: string): FileRecord | undefined {
  return withDoc((doc) => {
    const idx = doc.files.findIndex((r) => r.id === id)
    if (idx < 0) return undefined
    const current = doc.files[idx]
    if (isTrashed(current)) return current
    const now = new Date().toISOString()
    const next: FileRecord = { ...current, deletedAt: now, updatedAt: now }
    doc.files[idx] = next
    writeDoc(doc)
    return next
  })
}

export function restoreFile(id: string): FileRecord | undefined {
  return withDoc((doc) => {
    const idx = doc.files.findIndex((r) => r.id === id)
    if (idx < 0) return undefined
    const current = doc.files[idx]
    if (!isTrashed(current)) return current

    const now = new Date().toISOString()
    let folderId = current.folderId
    if (folderId) {
      const folder = doc.folders.find((f) => f.id === folderId)
      if (!folder || isTrashed(folder)) folderId = null
    }
    const next: FileRecord = {
      ...current,
      folderId,
      deletedAt: null,
      updatedAt: now,
    }
    doc.files[idx] = next
    writeDoc(doc)
    return next
  })
}

/** Hard-remove a trashed file from the catalog. */
export function purgeFile(id: string): boolean {
  return withDoc((doc) => {
    const file = doc.files.find((r) => r.id === id)
    if (!file) return false
    if (!isTrashed(file)) {
      throw Object.assign(new Error('not in trash'), { code: 'NOT_IN_TRASH' })
    }
    doc.files = doc.files.filter((r) => r.id !== id)
    writeDoc(doc)
    return true
  })
}

/** @deprecated use softDeleteFile / purgeFile */
export function removeFile(id: string): boolean {
  return Boolean(softDeleteFile(id))
}

/** Keep basename-like display names; strip path separators and control chars. */
export function sanitizeDisplayName(input: string): string {
  let name = String(input || '')
    .replace(/[/\\]/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
  if (name === '.' || name === '..') name = ''
  if (name.length > 200) name = name.slice(0, 200).trim()
  return name
}
