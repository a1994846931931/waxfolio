import fs from 'node:fs'
import path from 'node:path'
import { config } from '../config.js'
import { decryptBuffer, encryptBuffer, sha256Hex } from '../crypto/fileCrypto.js'
import {
  addFile,
  getFile,
  listFiles,
  purgeFile,
  purgeFolder,
  restoreFile,
  softDeleteFile,
  updateFile,
  type FilePatch,
  type FileRecord,
  type ListFilesOptions,
} from './catalog.js'

const BLOB_EXT = '.waxf'
const LEGACY_BLOB_EXT = '.sfb'

function blobPath(id: string): string {
  return path.join(config.blobsDir, `${id}${BLOB_EXT}`)
}

/** Prefer `.waxf`; fall back to legacy `.sfb` while local data migrates. */
function resolveBlobPath(id: string): string {
  const next = blobPath(id)
  if (fs.existsSync(next)) return next
  const legacy = path.join(config.blobsDir, `${id}${LEGACY_BLOB_EXT}`)
  if (fs.existsSync(legacy)) return legacy
  return next
}

export function listStoredFiles(opts?: ListFilesOptions): FileRecord[] {
  return listFiles(opts)
}

export function getStoredFile(id: string): FileRecord | undefined {
  return getFile(id)
}

export function storeEncryptedFile(params: {
  id: string
  originalName: string
  plaintext: Buffer
  mimeType: string
  folderId?: string | null
  workspaceId: string
}): FileRecord {
  const contentSha256 = sha256Hex(params.plaintext)
  const encrypted = encryptBuffer(params.plaintext, config.fileEncryptionKey)
  const target = blobPath(params.id)
  const tmp = `${target}.${process.pid}.tmp`
  fs.writeFileSync(tmp, encrypted)
  fs.renameSync(tmp, target)

  const now = new Date().toISOString()
  const record: FileRecord = {
    id: params.id,
    workspaceId: params.workspaceId,
    originalName: params.originalName,
    mimeType: params.mimeType,
    size: params.plaintext.length,
    contentSha256,
    createdAt: now,
    updatedAt: now,
    visible: true,
    folderId: params.folderId ?? null,
    deletedAt: null,
  }
  try {
    addFile(record)
  } catch (err) {
    fs.rmSync(target, { force: true })
    throw err
  }
  return record
}

/** @deprecated prefer storeEncryptedFile */
export function storePdf(params: {
  id: string
  originalName: string
  plaintext: Buffer
  folderId?: string | null
  workspaceId: string
}): FileRecord {
  return storeEncryptedFile({ ...params, mimeType: 'application/pdf' })
}

export function patchStoredFile(id: string, patch: FilePatch): FileRecord | undefined {
  return updateFile(id, patch)
}

export function readDecrypted(id: string): { record: FileRecord; data: Buffer } {
  const record = getFile(id)
  if (!record || record.deletedAt) {
    throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' })
  }
  const encrypted = fs.readFileSync(resolveBlobPath(id))
  const data = decryptBuffer(encrypted, config.fileEncryptionKey)
  const actual = sha256Hex(data)
  if (actual !== record.contentSha256) {
    throw new Error('content hash mismatch after decrypt')
  }
  return { record, data }
}

export function softDeleteStored(id: string): FileRecord | undefined {
  return softDeleteFile(id)
}

export function restoreStored(id: string): FileRecord | undefined {
  return restoreFile(id)
}

/** Permanently remove catalog row + blob. File must already be in trash. */
export function purgeStored(id: string): boolean {
  const ok = purgeFile(id)
  if (ok) {
    fs.rmSync(blobPath(id), { force: true })
    fs.rmSync(path.join(config.blobsDir, `${id}${LEGACY_BLOB_EXT}`), { force: true })
  }
  return ok
}

/** Cascade-purge a trashed folder subtree and remove related blobs. */
export function purgeStoredFolder(id: string): boolean {
  const { ok, purgedFileIds } = purgeFolder(id)
  if (!ok) return false
  for (const fid of purgedFileIds) {
    fs.rmSync(blobPath(fid), { force: true })
    fs.rmSync(path.join(config.blobsDir, `${fid}${LEGACY_BLOB_EXT}`), { force: true })
  }
  return true
}
