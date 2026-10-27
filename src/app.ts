import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import multer from 'multer'
import { config } from './config.js'
import { filesRouter } from './http/filesRouter.js'
import { foldersRouter } from './http/foldersRouter.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const publicDir = path.resolve(__dirname, '../public')
const pdfjsDir = path.resolve(__dirname, '../node_modules/pdfjs-dist/build')

export function createApp() {
  const app = express()
  const prefix = config.publicPathPrefix

  app.disable('x-powered-by')
  app.set('trust proxy', 1)

  const base = express.Router()

  base.use(express.json({ limit: '64kb' }))

  base.get('/health', (_req, res) => {
    res.json({ ok: true })
  })

  base.get('/api/config', (_req, res) => {
    res.json({
      watermarkLabel: config.watermarkLabel,
    })
  })

  base.use('/api/folders', foldersRouter)
  base.use('/api/files', filesRouter)
  base.use('/vendor/pdfjs', express.static(pdfjsDir, { maxAge: '7d', fallthrough: false }))
  base.use(express.static(publicDir))

  base.get('/', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'))
  })

  base.get(['/admin', '/admin.html'], (_req, res) => {
    res.sendFile(path.join(publicDir, 'admin.html'))
  })

  if (prefix) {
    app.use(prefix, base)
    app.get('/health', (_req, res) => {
      res.json({ ok: true, prefix })
    })
  } else {
    app.use(base)
  }

  app.use(
    (
      err: Error & { code?: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      if (err instanceof multer.MulterError || err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'file_too_large' })
        return
      }
      console.error('[http]', err)
      res.status(500).json({ error: 'internal' })
    },
  )

  return app
}
