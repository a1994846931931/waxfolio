import { config, ensureDataDirs } from './config.js'
import { createApp } from './app.js'

ensureDataDirs()

const app = createApp()
const prefix = config.publicPathPrefix || '/'

const server = app.listen(config.port, () => {
  console.log(`[sfb] listening on http://127.0.0.1:${config.port}${prefix === '/' ? '' : prefix}`)
  console.log(`[sfb] dataDir=${config.dataDir}`)
})

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[sfb] port ${config.port} already in use — stop the other process or change PORT in .env`)
    process.exit(1)
  }
  throw err
})
