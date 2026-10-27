import fs from 'node:fs'
import path from 'node:path'
import { config } from '../config.js'
import { decryptBuffer, encryptBuffer, sha256Hex } from '../crypto/fileCrypto.js'
import {
  addFile,
  getFile,
  listFiles,
  removeFile,
  updateFile,
  type FilePatch,
  type FileRecord,
  type ListFilesOptions,
} from './catalog.js'

function blobPath(id: string): string {
  return path.join(config.blobsDir, `${id}.sfb`)
}

export function listStoredFiles(opts?: ListFilesOptions): FileRecord[] {
  return listFiles(opts)
}

export function getStoredFile(id: string): FileRecord | undefined {
  return getFile(id)
}

export function storePdf(params: {
  id: string
  originalName: string
  plaintext: Buffer
  folderId?: string | null
}): FileRecord {
  const mimeType = 'application/pdf'
  const contentSha256 = sha256Hex(params.plaintext)
  const encrypted = encryptBuffer(params.plaintext, config.fileEncryptionKey)
  const target = blobPath(params.id)
  const tmp = `${target}.${process.pid}.tmp`
  fs.writeFileSync(tmp, encrypted)
  fs.renameSync(tmp, target)

  const now = new Date().toISOString()
  const record: FileRecord = {
    id: params.id,
    originalName: params.originalName,
    mimeType,
    size: params.plaintext.length,
    contentSha256,
    createdAt: now,
    updatedAt: now,
    visible: true,
    folderId: params.folderId ?? null,
  }
  try {
    addFile(record)
  } catch (err) {
    fs.rmSync(target, { force: true })
    throw err
  }
  return record
}

export function patchStoredFile(id: string, patch: FilePatch): FileRecord | undefined {
  return updateFile(id, patch)
}

export function readDecrypted(id: string): { record: FileRecord; data: Buffer } {
  const record = getFile(id)
  if (!record) {
    throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' })
  }
  const encrypted = fs.readFileSync(blobPath(id))
  const data = decryptBuffer(encrypted, config.fileEncryptionKey)
  const actual = sha256Hex(data)
  if (actual !== record.contentSha256) {
    throw new Error('content hash mismatch after decrypt')
  }
  return { record, data }
}

export function deleteStored(id: string): boolean {
  const ok = removeFile(id)
  fs.rmSync(blobPath(id), { force: true })
  return ok
}
