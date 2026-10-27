import fs from 'node:fs'
import { config } from '../config.js'
import { decodeUploadFilename } from '../util/filenameEncoding.js'

export type FolderRecord = {
  id: string
  /** null = top-level */
  parentId: string | null
  name: string
  sort: number
  createdAt: string
  updatedAt: string
}

export type FileRecord = {
  id: string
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
  /** Include hidden files (admin). Default false. */
  includeHidden?: boolean
  /** Case-insensitive substring match on originalName. */
  q?: string
  /** Exact folder filter. Use null for unfiled only. Omit for all. */
  folderId?: string | null
}

type CatalogDoc = {
  version: 1
  folders: FolderRecord[]
  files: FileRecord[]
}

type RawFile = Omit<FileRecord, 'updatedAt' | 'visible' | 'folderId'> & {
  updatedAt?: string
  visible?: boolean
  folderId?: string | null
}

type RawFolder = Omit<FolderRecord, 'updatedAt' | 'parentId' | 'sort'> & {
  updatedAt?: string
  parentId?: string | null
  sort?: number
}

function normalizeFile(raw: RawFile): FileRecord {
  return {
    id: raw.id,
    originalName: decodeUploadFilename(raw.originalName),
    mimeType: raw.mimeType,
    size: raw.size,
    contentSha256: raw.contentSha256,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt || raw.createdAt,
    visible: raw.visible !== false,
    folderId: raw.folderId ?? null,
  }
}

function normalizeFolder(raw: RawFolder): FolderRecord {
  return {
    id: raw.id,
    parentId: raw.parentId ?? null,
    name: raw.name,
    sort: typeof raw.sort === 'number' ? raw.sort : 0,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt || raw.createdAt,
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

  const dirty =
    Array.isArray(parsed) ||
    doc.files.some((f, i) => {
      const src = files[i]
      return (
        f.originalName !== src.originalName ||
        src.visible === undefined ||
        !src.updatedAt ||
        src.folderId === undefined
      )
    }) ||
    doc.folders.some((f, i) => {
      const src = folders[i]
      return !src.updatedAt || src.parentId === undefined || src.sort === undefined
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

export function listFolders(): FolderRecord[] {
  return withDoc((doc) =>
    [...doc.folders].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'zh')),
  )
}

export function getFolder(id: string): FolderRecord | undefined {
  return withDoc((doc) => doc.folders.find((f) => f.id === id))
}

export function addFolder(record: FolderRecord): FolderRecord {
  return withDoc((doc) => {
    if (doc.folders.some((f) => f.id === record.id)) {
      throw new Error('duplicate folder id')
    }
    if (record.parentId) {
      const parent = doc.folders.find((f) => f.id === record.parentId)
      if (!parent) {
        throw Object.assign(new Error('parent not found'), { code: 'PARENT_NOT_FOUND' })
      }
    }
    const next = normalizeFolder(record)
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
 * Delete folder. Child folders are rejected.
 * Files inside are moved to the deleted folder's parent (or unfiled).
 */
export function removeFolder(id: string): boolean {
  return withDoc((doc) => {
    const folder = doc.folders.find((f) => f.id === id)
    if (!folder) return false
    if (doc.folders.some((f) => f.parentId === id)) {
      throw Object.assign(new Error('folder not empty'), { code: 'FOLDER_HAS_CHILDREN' })
    }
    const dest = folder.parentId
    for (const file of doc.files) {
      if (file.folderId === id) {
        file.folderId = dest
        file.updatedAt = new Date().toISOString()
      }
    }
    doc.folders = doc.folders.filter((f) => f.id !== id)
    writeDoc(doc)
    return true
  })
}

export function listFiles(opts: ListFilesOptions = {}): FileRecord[] {
  return withDoc((doc) => {
    let rows = [...doc.files]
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
    const next = normalizeFile(record)
    if (next.folderId && !doc.folders.some((f) => f.id === next.folderId)) {
      throw Object.assign(new Error('folder not found'), { code: 'FOLDER_NOT_FOUND' })
    }
    doc.files.push(next)
    writeDoc(doc)
  })
}

export function updateFile(id: string, patch: FilePatch): FileRecord | undefined {
  return withDoc((doc) => {
    const idx = doc.files.findIndex((r) => r.id === id)
    if (idx < 0) return undefined

    const current = doc.files[idx]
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
      if (patch.folderId !== null && !doc.folders.some((f) => f.id === patch.folderId)) {
        throw Object.assign(new Error('folder not found'), { code: 'FOLDER_NOT_FOUND' })
      }
      next.folderId = patch.folderId
    }

    doc.files[idx] = next
    writeDoc(doc)
    return next
  })
}

export function removeFile(id: string): boolean {
  return withDoc((doc) => {
    const next = doc.files.filter((r) => r.id !== id)
    if (next.length === doc.files.length) return false
    doc.files = next
    writeDoc(doc)
    return true
  })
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
