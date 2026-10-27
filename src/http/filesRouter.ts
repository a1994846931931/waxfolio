import { Router } from 'express'
import multer from 'multer'
import { nanoid } from 'nanoid'
import { config } from '../config.js'
import {
  deleteStored,
  getStoredFile,
  listStoredFiles,
  readDecrypted,
  storePdf,
} from '../storage/blobStore.js'

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 1 },
})

function isPdf(file: Express.Multer.File): boolean {
  const name = (file.originalname || '').toLowerCase()
  if (name.endsWith('.pdf')) return true
  return file.mimetype === 'application/pdf'
}

export const filesRouter = Router()

filesRouter.get('/', (_req, res) => {
  res.json({ files: listStoredFiles() })
})

filesRouter.get('/:id', (req, res) => {
  const record = getStoredFile(req.params.id)
  if (!record) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  res.json({ file: record })
})

filesRouter.get('/:id/content', (req, res) => {
  try {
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

filesRouter.post('/', upload.single('file'), (req, res) => {
  const file = req.file
  if (!file) {
    res.status(400).json({ error: 'file_required' })
    return
  }
  if (!isPdf(file)) {
    res.status(400).json({ error: 'pdf_only' })
    return
  }
  try {
    const record = storePdf({
      id: nanoid(16),
      originalName: file.originalname || 'document.pdf',
      plaintext: file.buffer,
    })
    res.status(201).json({ file: record })
  } catch (err) {
    console.error('[files/upload]', err)
    res.status(500).json({ error: 'store_failed' })
  }
})

filesRouter.delete('/:id', (req, res) => {
  const existed = getStoredFile(req.params.id)
  if (!existed) {
    res.status(404).json({ error: 'not_found' })
    return
  }
  deleteStored(req.params.id)
  res.status(204).end()
})
