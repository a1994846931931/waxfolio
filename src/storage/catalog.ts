import fs from 'node:fs'
import { config } from '../config.js'

export type FileRecord = {
  id: string
  originalName: string
  mimeType: string
  size: number
  contentSha256: string
  createdAt: string
}

function readAll(): FileRecord[] {
  const raw = fs.readFileSync(config.catalogPath, 'utf8')
  const parsed = JSON.parse(raw) as FileRecord[]
  if (!Array.isArray(parsed)) throw new Error('catalog.json is not an array')
  return parsed
}

function writeAll(records: FileRecord[]): void {
  const tmp = `${config.catalogPath}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(records, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, config.catalogPath)
}

export function listFiles(): FileRecord[] {
  return readAll().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function getFile(id: string): FileRecord | undefined {
  return readAll().find((r) => r.id === id)
}

export function addFile(record: FileRecord): void {
  const all = readAll()
  if (all.some((r) => r.id === record.id)) {
    throw new Error('duplicate file id')
  }
  all.push(record)
  writeAll(all)
}

export function removeFile(id: string): boolean {
  const all = readAll()
  const next = all.filter((r) => r.id !== id)
  if (next.length === all.length) return false
  writeAll(next)
  return true
}
