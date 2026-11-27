import { Router, type Request, type Response } from 'express'
import multer from 'multer'
import { nanoid } from 'nanoid'
import {
  denyUnlessWorkspaceAccess,
  type WorkspaceAccess,
} from '../auth/workspaceAccess.js'
import { config } from '../config.js'
import {
  getStoredFile,
  listStoredFiles,
  patchStoredFile,
  purgeStored,
  readDecrypted,
  restoreStored,
  softDeleteStored,
  storeEncryptedFile,
} from '../storage/blobStore.js'
import type { FileRecord } from '../storage/catalog.js'
import {
  convertOfficeToPdf,
  isConvertibleOfficeName,
  pdfNameFromOffice,
} from '../convert/officeToPdf.js'
import { decodeUploadFilename } from '../util/filenameEncoding.js'
import { resolveActiveWorkspaceId } from '../storage/workspaceStore.js'

const MAX_FILES_PER_UPLOAD = 20

/**
 * Readers may only open visible, non-trashed files by known id.
 * Writers keep managing hidden / trash. Failures look like not_found.
 */
function assertReaderMayOpen(
  req: Request,
  res: Response,
  record: FileRecord,
): WorkspaceAccess | null {
  const access = denyUnlessWorkspaceAccess(req, res, record.workspaceId, 'read')
  if (!access) return null
  if (!access.canWrite && (!record.visible || record.deletedAt)) {
    res.status(404).json({ error: 'not_found' })
    return null
  }
  return access
}

const MIME_BY_KIND = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const

type AllowedKind = keyof typeof MIME_BY_KIND

type UploadClassify =
  | { ok: true; kind: AllowedKind; mimeType: string }
  | { ok: false; error: 'legacy_format' | 'unsupported_type' }

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: MAX_FILES_PER_UPLOAD },
})

function uploadName(file: Express.Multer.File): string {
  return decodeUploadFilename(file.originalname || 'document.pdf')
}

function classifyUpload(file: Express.Multer.File): UploadClassify {
  const name = uploadName(file).toLowerCase()
  const mime = (file.mimetype || '').toLowerCase()

  // Extension wins: browsers sometimes mislabel Office mimes.
  if (name.endsWith('.pdf')) {
    return { ok: true, kind: 'pdf', mimeType: MIME_BY_KIND.pdf }
  }
  if (name.endsWith('.docx')) {
    return { ok: true, kind: 'docx', mimeType: MIME_BY_KIND.docx }
  }
  if (name.endsWith('.xlsx')) {
    return { ok: true, kind: 'xlsx', mimeType: MIME_BY_KIND.xlsx }
  }
  if (name.endsWith('.doc') || name.endsWith('.xls')) {
    return { ok: false, error: 'legacy_format' }
  }

  if (mime === 'application/pdf') {
    return { ok: true, kind: 'pdf', mimeType: MIME_BY_KIND.pdf }
  }
  if (mime === MIME_BY_KIND.docx) {
    return { ok: true, kind: 'docx', mimeType: MIME_BY_KIND.docx }
  }
  if (mime === MIME_BY_KIND.xlsx) {
    return { ok: true, kind: 'xlsx', mimeType: MIME_BY_KIND.xlsx }
  }
  if (mime === 'application/msword' || mime === 'application/vnd.ms-excel') {
    return { ok: false, error: 'legacy_format' }
  }

  return { ok: false, error: 'unsupported_type' }
}

function collectUploadFiles(req: Express.Request): Express.Multer.File[] {
  if (Array.isArray(req.files)) return req.files
  if (req.files && typeof req.files === 'object') {
    const bag = req.files as Record<string, Express.Multer.File[]>
    return [...(bag.files || []), ...(bag.file || [])]
  }
  if (req.file) return [req.file]
  return []
}

export const filesRouter = Router()

const convertUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 1 },
})

/**
 * Convert DOC/DOCX/XLS/XLSX to PDF and store the PDF only (write access required).
 * Must be registered before `/:id` routes. Alias: /convert-docx (compat).
 */
async function handleConvertToPdf(req: Request, res: Response) {
  const file = req.file
  if (!file) {
    res.status(400).json({ error: 'file_required' })
    return
  }

  const name = uploadName(file)
  if (!isConvertibleOfficeName(name)) {
    res.status(400).json({
      error: 'unsupported_type',
      message: '仅支持将 .doc / .docx / .xls / .xlsx 转为 PDF。',
    })
    return
  }

  let folderId: string | null = null
  const rawFolder = typeof req.body?.folderId === 'string' ? req.body.folderId.trim() : ''
  if (rawFolder && rawFolder !== 'null') folderId = rawFolder

  let workspaceId: string
  try {
    workspaceId = resolveActiveWorkspaceId(
      typeof req.body?.workspaceId === 'string' ? req.body.workspaceId : '',
    )
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'WORKSPACE_NOT_FOUND') {
      res.status(404).json({ error: 'workspace_not_found' })
      return
    }
    throw err
  }
  if (!denyUnlessWorkspaceAccess(req, res, workspaceId, 'write')) return

  try {
    const pdfBuf = await convertOfficeToPdf(file.buffer)
    const record = storeEncryptedFile({
      id: nanoid(16),
      originalName: pdfNameFromOffice(name),
      plaintext: pdfBuf,
      mimeType: MIME_BY_KIND.pdf,
      folderId,
      workspaceId,
    })
    res.status(201).json({ file: record })
  } catch (err) {
    const code = (err as { code?: string }).code
    const message = String((err as Error)?.message || '')
    console.error('[files/convert-to-pdf]', err)
    if (
      code === 'NOT_CONVERTIBLE' ||
      code === 'NOT_DOCX' ||
      code === 'LEGACY_PARSE_FAILED' ||
      code === 'PARSE_FAILED'
    ) {
      res.status(400).json({
        error: code === 'LEGACY_PARSE_FAILED' ? 'legacy_parse_failed' : 'not_convertible',
        message:
          message ||
          '无法转换该文件，请用 Word / Excel 另存为 .docx / .xlsx 后再上传。',
      })
      return
    }
    if (code === 'FOLDER_NOT_FOUND') {
      res.status(400).json({ error: 'folder_not_found' })
      return
    }
    if (code === 'FOLDER_IN_TRASH') {
      res.status(400).json({ error: 'folder_in_trash' })
      return
    }
    if (code === 'WORKSPACE_MISMATCH') {
      res.status(400).json({ error: 'workspace_mismatch' })
      return
    }
    res.status(500).json({
      error: 'convert_failed',
      message:
        message ||
        '转为 PDF 失败。旧版 .doc / .xls 请另存为 .docx / .xlsx 后上传原件；.docx / .xlsx 可改选「上传」。',
    })
  }
}

filesRouter.post('/convert-to-pdf', convertUpload.single('file'), (req, res) => {
  void handleConvertToPdf(req, res)
})
filesRouter.post('/convert-docx', convertUpload.single('file'), (req, res) => {
  void handleConvertToPdf(req, res)
})

filesRouter.get('/', (req, res) => {
  try {
    const workspaceId = resolveActiveWorkspaceId(
      typeof req.query.workspaceId === 'string' ? req.query.workspaceId : '',
    )
    const includeHidden =
      req.query.includeHidden === '1' ||
      req.query.includeHidden === 'true' ||
      req.query.scope === 'admin'
    const trash =
      req.query.trash === '1' || req.query.trash === 'true'
        ? true
        : req.query.trash === 'all'
          ? ('all' as const)
          : false
    // Hidden / trash listings are admin surfaces — readers only get visible current files.
    const need = includeHidden || trash ? 'write' : 'read'
    if (!denyUnlessWorkspaceAccess(req, res, workspaceId, need)) return
    const q = typeof req.query.q === 'string' ? req.query.q : undefined
    let folderId: string | null | undefined
    if (req.query.folderId === '' || req.query.folderId === 'null') {
      folderId = null
    } else if (typeof req.query.folderId === 'string') {
      folderId = req.query.folderId
    }
    res.json({
      files: listStoredFiles({ includeHidden, q, folderId, trash, workspaceId }),
      workspaceId,
    })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'WORKSPACE_NOT_FOUND') {
      res.status(404).json({ error: 'workspace_not_found' })
      return
    }
    throw err
  }
})

filesRouter.get('/:id', (req, res) => {
  const record = getStoredFile(req.params.id)
  if (!record) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (!assertReaderMayOpen(req, res, record)) return
  res.json({ file: record })
})

filesRouter.post('/:id/restore', (req, res) => {
  const existed = getStoredFile(req.params.id)
  if (!existed) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (!denyUnlessWorkspaceAccess(req, res, existed.workspaceId, 'write')) return
  try {
    const file = restoreStored(req.params.id)
    if (!file) {
      res.status(404).json({ error: 'not_found' })
      return
    }
    res.json({ file })
  } catch (err) {
    console.error('[files/restore]', err)
    res.status(500).json({ error: 'restore_failed' })
  }
})

filesRouter.get('/:id/content', (req, res) => {
  try {
    const meta = getStoredFile(req.params.id)
    if (!meta) {
      res.status(404).json({ error: 'not_found' })
      return
    }
    if (!assertReaderMayOpen(req, res, meta)) return
    const { record, data } = readDecrypted(req.params.id)
    res.setHeader('Content-Type', record.mimeType)
    res.setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(record.originalName)}`,
    )
    res.setHeader('Content-Length', String(data.length))
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(data)
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'NOT_FOUND') {
      res.status(404).json({ error: 'not_found' })
      return
    }
    console.error('[files/content]', err)
    res.status(500).json({ error: 'read_failed' })
  }
})

filesRouter.post(
  '/',
  upload.fields([
    { name: 'files', maxCount: MAX_FILES_PER_UPLOAD },
    { name: 'file', maxCount: MAX_FILES_PER_UPLOAD },
  ]),
  (req, res) => {
    const incoming = collectUploadFiles(req)
    if (incoming.length === 0) {
      res.status(400).json({ error: 'file_required' })
      return
    }

    let folderId: string | null = null
    const rawFolder = typeof req.body?.folderId === 'string' ? req.body.folderId.trim() : ''
    if (rawFolder && rawFolder !== 'null') folderId = rawFolder

    let workspaceId: string
    try {
      workspaceId = resolveActiveWorkspaceId(
        typeof req.body?.workspaceId === 'string' ? req.body.workspaceId : '',
      )
    } catch (err) {
      const code = (err as { code?: string }).code
      if (code === 'WORKSPACE_NOT_FOUND') {
        res.status(404).json({ error: 'workspace_not_found' })
        return
      }
      throw err
    }
    if (!denyUnlessWorkspaceAccess(req, res, workspaceId, 'write')) return

    const saved = []
    const errors: { name: string; error: string }[] = []

    for (const file of incoming) {
      const name = uploadName(file)
      const classified = classifyUpload(file)
      if (!classified.ok) {
        errors.push({ name, error: classified.error })
        continue
      }
      try {
        saved.push(
          storeEncryptedFile({
            id: nanoid(16),
            originalName: name,
            plaintext: file.buffer,
            mimeType: classified.mimeType,
            folderId,
            workspaceId,
          }),
        )
      } catch (err) {
        const code = (err as { code?: string }).code
        console.error('[files/upload]', err)
        errors.push({
          name,
          error:
            code === 'FOLDER_NOT_FOUND'
              ? 'folder_not_found'
              : code === 'FOLDER_IN_TRASH'
                ? 'folder_in_trash'
                : code === 'WORKSPACE_MISMATCH'
                  ? 'workspace_mismatch'
                  : 'store_failed',
        })
      }
    }

    if (saved.length === 0) {
      res.status(400).json({ error: errors[0]?.error || 'upload_failed', errors })
      return
    }

    res.status(201).json({
      files: saved,
      // Keep single-file shape for older clients.
      file: saved[0],
      errors: errors.length ? errors : undefined,
    })
  },
)

filesRouter.patch('/:id', (req, res) => {
  const body = (req.body || {}) as {
    originalName?: unknown
    visible?: unknown
    folderId?: unknown
  }
  const patch: {
    originalName?: string
    visible?: boolean
    folderId?: string | null
  } = {}

  if (body.originalName !== undefined) {
    if (typeof body.originalName !== 'string') {
      res.status(400).json({ error: 'invalid_name' })
      return
    }
    patch.originalName = body.originalName
  }
  if (body.visible !== undefined) {
    if (typeof body.visible !== 'boolean') {
      res.status(400).json({ error: 'invalid_visible' })
      return
    }
    patch.visible = body.visible
  }
  if (body.folderId !== undefined) {
    if (body.folderId !== null && typeof body.folderId !== 'string') {
      res.status(400).json({ error: 'invalid_folder' })
      return
    }
    patch.folderId = body.folderId as string | null
  }

  if (
    patch.originalName === undefined &&
    patch.visible === undefined &&
    patch.folderId === undefined
  ) {
    res.status(400).json({ error: 'empty_patch' })
    return
  }

  const existed = getStoredFile(req.params.id)
  if (!existed) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (!denyUnlessWorkspaceAccess(req, res, existed.workspaceId, 'write')) return

  try {
    const updated = patchStoredFile(req.params.id, patch)
    if (!updated) {
      res.status(404).json({ error: 'not_found' })
      return
    }
    res.json({ file: updated })
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'INVALID_NAME') {
      res.status(400).json({ error: 'invalid_name' })
      return
    }
    if (code === 'FOLDER_NOT_FOUND') {
      res.status(400).json({ error: 'folder_not_found' })
      return
    }
    if (code === 'FOLDER_IN_TRASH' || code === 'FILE_IN_TRASH') {
      res.status(409).json({ error: 'in_trash' })
      return
    }
    console.error('[files/patch]', err)
    res.status(500).json({ error: 'patch_failed' })
  }
})

filesRouter.delete('/:id', (req, res) => {
  const purge =
    req.query.purge === '1' || req.query.purge === 'true'
  const existed = getStoredFile(req.params.id)
  if (!existed) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  if (!denyUnlessWorkspaceAccess(req, res, existed.workspaceId, 'write')) return
  try {
    if (purge) {
      purgeStored(req.params.id)
    } else {
      softDeleteStored(req.params.id)
    }
    res.status(204).end()
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'NOT_IN_TRASH') {
      res.status(409).json({ error: 'not_in_trash' })
      return
    }
    console.error('[files/delete]', err)
    res.status(500).json({ error: 'delete_failed' })
  }
})
