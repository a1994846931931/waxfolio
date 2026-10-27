import fs from 'node:fs'
import { config } from '../config.js'
import { decodeUploadFilename } from '../util/filenameEncoding.js'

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
}

export type FilePatch = {
  originalName?: string
  visible?: boolean
}

export type ListFilesOptions = {
  /** Include hidden files (admin). Default false. */
  includeHidden?: boolean
  /** Case-insensitive substring match on originalName. */
  q?: string
}

type RawRecord = Omit<FileRecord, 'updatedAt' | 'visible'> & {
  updatedAt?: string
  visible?: boolean
}

function normalize(raw: RawRecord): FileRecord {
  return {
    id: raw.id,
    originalName: decodeUploadFilename(raw.originalName),
    mimeType: raw.mimeType,
    size: raw.size,
    contentSha256: raw.contentSha256,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt || raw.createdAt,
    visible: raw.visible !== false,
  }
}

function readAll(): FileRecord[] {
  const raw = fs.readFileSync(config.catalogPath, 'utf8')
  const parsed = JSON.parse(raw) as RawRecord[]
  if (!Array.isArray(parsed)) throw new Error('catalog.json is not an array')
  const records = parsed.map(normalize)
  // Persist filename encoding fixes / missing fields so the catalog heals once.
  const dirty = records.some((r, i) => {
    const src = parsed[i]
    return (
      r.originalName !== src.originalName ||
      src.visible === undefined ||
      !src.updatedAt
    )
  })
  if (dirty) writeAll(records)
  return records
}

function writeAll(records: FileRecord[]): void {
  const tmp = `${config.catalogPath}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(records, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, config.catalogPath)
}

export function listFiles(opts: ListFilesOptions = {}): FileRecord[] {
  let rows = readAll()
  if (!opts.includeHidden) {
    rows = rows.filter((r) => r.visible)
  }
  const q = opts.q?.trim().toLowerCase()
  if (q) {
    rows = rows.filter((r) => r.originalName.toLowerCase().includes(q))
  }
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function getFile(id: string): FileRecord | undefined {
  return readAll().find((r) => r.id === id)
}

export function addFile(record: FileRecord): void {
  const all = readAll()
  if (all.some((r) => r.id === record.id)) {
    throw new Error('duplicate file id')
  }
  all.push(normalize(record))
  writeAll(all)
}

export function updateFile(id: string, patch: FilePatch): FileRecord | undefined {
  const all = readAll()
  const idx = all.findIndex((r) => r.id === id)
  if (idx < 0) return undefined

  const current = all[idx]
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

  all[idx] = next
  writeAll(all)
  return next
}

export function removeFile(id: string): boolean {
  const all = readAll()
  const next = all.filter((r) => r.id !== id)
  if (next.length === all.length) return false
  writeAll(next)
  return true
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
