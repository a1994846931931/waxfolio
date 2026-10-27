import fs from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config()

function requireHexKey(value: string | undefined): Buffer {
  if (!value || !/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(
      'FILE_ENCRYPTION_KEY must be 64 hex characters (32 bytes). See .env.example',
    )
  }
  return Buffer.from(value, 'hex')
}

function normalizePrefix(raw: string | undefined): string {
  if (!raw) return ''
  let p = raw.trim()
  if (!p.startsWith('/')) p = `/${p}`
  if (p.endsWith('/')) p = p.slice(0, -1)
  return p === '/' ? '' : p
}

const dataDir = path.resolve(process.env.DATA_DIR || './data')
const maxUploadMb = Number(process.env.MAX_UPLOAD_MB || '50')

export const config = {
  port: Number(process.env.PORT || '3080'),
  baseUrl: (process.env.BASE_URL || 'http://localhost:3080').replace(/\/$/, ''),
  publicPathPrefix: normalizePrefix(process.env.PUBLIC_PATH_PREFIX),
  dataDir,
  blobsDir: path.join(dataDir, 'blobs'),
  catalogPath: path.join(dataDir, 'catalog.json'),
  fileEncryptionKey: requireHexKey(process.env.FILE_ENCRYPTION_KEY),
  maxUploadBytes: Math.max(1, maxUploadMb) * 1024 * 1024,
  /** Preview overlay label; identity comes later with login. */
  watermarkLabel: (process.env.WATERMARK_LABEL || '内部预览').trim() || '内部预览',
}

export function ensureDataDirs(): void {
  fs.mkdirSync(config.blobsDir, { recursive: true })
  if (!fs.existsSync(config.catalogPath)) {
    fs.writeFileSync(
      config.catalogPath,
      `${JSON.stringify({ version: 1, folders: [], files: [] }, null, 2)}\n`,
      'utf8',
    )
  }
}
