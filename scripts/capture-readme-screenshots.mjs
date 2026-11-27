#!/usr/bin/env node
/**
 * Rebuild demo DATA_DIR → start isolated server → capture README screenshots.
 * Never touches ./data. Viewport is fixed for stable output.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const runtimeDir = path.join(root, 'fixtures', 'readme-demo', 'runtime')
const outDir = path.join(root, 'docs', 'screenshots')

const PORT = 3099
const BASE = `http://127.0.0.1:${PORT}`
/** Demo-only key; never reuse for real deployments. */
const DEMO_KEY = 'a'.repeat(64)

const VIEWPORT = { width: 1440, height: 900 }
const DEVICE_SCALE = 2

const DEMO_ENV = {
  DATA_DIR: runtimeDir,
  PORT: String(PORT),
  BASE_URL: BASE,
  PUBLIC_PATH_PREFIX: '',
  AUTH_MODE: 'open',
  AUTH_DEV_LOGIN: '0',
  WATERMARK_LABEL: 'waxfolio demo',
  FILE_ENCRYPTION_KEY: DEMO_KEY,
  WECOM_MESSAGE_ENABLED: '0',
  WECOM_MESSAGE_DRY_RUN: '0',
}

function buildSamplePdf({ title, subtitle, bodyLines, pageCount = 2 }) {
  const objects = []
  const kids = []
  let nextId = 1

  const catalogId = nextId++
  const pagesId = nextId++
  const fontId = nextId++

  objects.push({ id: fontId, body: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>' })

  for (let p = 0; p < pageCount; p++) {
    const contentId = nextId++
    const pageId = nextId++
    kids.push(pageId)

    const lines =
      p === 0
        ? [
            `BT /F1 28 Tf 56 740 Td (${escapePdfText(title)}) Tj ET`,
            `BT /F1 14 Tf 56 700 Td (${escapePdfText(subtitle)}) Tj ET`,
            ...bodyLines.map(
              (line, i) =>
                `BT /F1 12 Tf 56 ${640 - i * 22} Td (${escapePdfText(line)}) Tj ET`,
            ),
            `BT /F1 10 Tf 56 48 Td (${escapePdfText(`Page ${p + 1} of ${pageCount} · waxfolio demo`)}) Tj ET`,
          ]
        : [
            `BT /F1 18 Tf 56 740 Td (${escapePdfText(`${title} — continued`)}) Tj ET`,
            `BT /F1 12 Tf 56 700 Td (${escapePdfText('Encrypted at rest. Watermarked in the browser canvas.')}) Tj ET`,
            `BT /F1 12 Tf 56 670 Td (${escapePdfText('Deep links (?ws=&d=) share location only — never grants.')}) Tj ET`,
            `BT /F1 12 Tf 56 640 Td (${escapePdfText('Workspaces isolate catalogs, members, and uploads.')}) Tj ET`,
            `BT /F1 10 Tf 56 48 Td (${escapePdfText(`Page ${p + 1} of ${pageCount} · waxfolio demo`)}) Tj ET`,
          ]

    const stream = lines.join('\n')
    objects.push({
      id: contentId,
      body: `<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream`,
    })
    objects.push({
      id: pageId,
      body:
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] ` +
        `/Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`,
    })
  }

  objects.push({
    id: pagesId,
    body: `<< /Type /Pages /Kids [${kids.map((id) => `${id} 0 R`).join(' ')}] /Count ${kids.length} >>`,
  })
  objects.push({
    id: catalogId,
    body: `<< /Type /Catalog /Pages ${pagesId} 0 R >>`,
  })

  objects.sort((a, b) => a.id - b.id)

  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  for (const obj of objects) {
    offsets[obj.id] = Buffer.byteLength(pdf, 'utf8')
    pdf += `${obj.id} 0 obj\n${obj.body}\nendobj\n`
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8')
  const maxId = objects[objects.length - 1].id
  pdf += `xref\n0 ${maxId + 1}\n`
  pdf += '0000000000 65535 f \n'
  for (let i = 1; i <= maxId; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${maxId + 1} /Root ${catalogId} 0 R >>\n`
  pdf += `startxref\n${xrefPos}\n%%EOF\n`
  return Buffer.from(pdf, 'utf8')
}

function escapePdfText(text) {
  return String(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

async function waitForHealth(timeoutMs = 30_000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/health`)
      if (res.ok) return
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(`server did not become healthy at ${BASE}/health`)
}

async function seedDemo() {
  const folderRes = await fetch(`${BASE}/api/folders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Guides', workspaceId: 'default' }),
  })
  if (!folderRes.ok) {
    throw new Error(`create folder failed: ${folderRes.status} ${await folderRes.text()}`)
  }
  const { folder } = await folderRes.json()

  const samples = [
    {
      name: 'Product Overview.pdf',
      buf: buildSamplePdf({
        title: 'Product Overview',
        subtitle: 'waxfolio — a sealed reader',
        bodyLines: [
          'Self-hosted controlled reading for PDF, DOCX, and XLSX.',
          'Blobs stay encrypted on disk; previews decrypt in session.',
          'Share a document link without granting access.',
          'Organize by workspace; switch from the sidebar.',
        ],
        pageCount: 2,
      }),
    },
    {
      name: 'Reading Tips.pdf',
      buf: buildSamplePdf({
        title: 'Reading Tips',
        subtitle: 'Zoom, pages, and watermarks',
        bodyLines: [
          'Fit-width keeps pages sharp at your device pixel ratio.',
          'Watermarks tile with the canvas — zoom out still marks gaps.',
          'Copy Link builds ?ws=&d= for colleagues who already have access.',
          'Office previews use a CSS watermark overlay (weaker than PDF).',
        ],
        pageCount: 2,
      }),
    },
  ]

  /** @type {{ id: string, originalName: string }[]} */
  const uploaded = []
  for (const sample of samples) {
    const fd = new FormData()
    fd.append('workspaceId', 'default')
    fd.append('folderId', folder.id)
    fd.append('files', new Blob([sample.buf], { type: 'application/pdf' }), sample.name)
    const res = await fetch(`${BASE}/api/files`, { method: 'POST', body: fd })
    if (!res.ok) {
      throw new Error(`upload ${sample.name} failed: ${res.status} ${await res.text()}`)
    }
    const json = await res.json()
    uploaded.push(json.file)
  }

  return { folder, files: uploaded }
}

function startServer() {
  const child = spawn(process.execPath, ['--import', 'tsx', path.join(root, 'src/index.ts')], {
    cwd: root,
    env: { ...process.env, ...DEMO_ENV },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  child.stdout.on('data', (chunk) => {
    log += chunk.toString()
  })
  child.stderr.on('data', (chunk) => {
    log += chunk.toString()
  })
  child.on('exit', (code, signal) => {
    if (code && code !== 0) {
      console.error('[screenshots] server exited', { code, signal })
      console.error(log)
    }
  })
  return {
    child,
    getLog: () => log,
    stop: () =>
      new Promise((resolve) => {
        if (child.killed || child.exitCode != null) {
          resolve()
          return
        }
        child.once('exit', () => resolve())
        child.kill('SIGTERM')
        setTimeout(() => {
          if (child.exitCode == null) child.kill('SIGKILL')
        }, 3000)
      }),
  }
}

async function loadPlaywright() {
  try {
    return await import('playwright')
  } catch {
    console.error(
      '[screenshots] playwright is missing. Run: npm install && npx playwright install chromium',
    )
    process.exit(1)
  }
}

async function launchBrowser(chromium) {
  // Prefer system Chrome to avoid a large Playwright browser download.
  const attempts = [
    { channel: 'chrome' },
    { channel: 'chromium' },
    {},
  ]
  let lastErr
  for (const opts of attempts) {
    try {
      return await chromium.launch({ headless: true, ...opts })
    } catch (err) {
      lastErr = err
    }
  }
  console.error(
    '[screenshots] Browser launch failed. Install Google Chrome, or run: npx playwright install chromium',
  )
  throw lastErr
}

async function capture(seed) {
  const { chromium } = await loadPlaywright()
  const browser = await launchBrowser(chromium)

  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: DEVICE_SCALE,
  })
  // Tree folders default to collapsed; open Guides for visible demo files.
  await context.addInitScript(
    ({ folderId }) => {
      try {
        const ids = JSON.stringify([folderId])
        localStorage.setItem('waxfolio.treeExpanded.reader.default', ids)
        localStorage.setItem('waxfolio.treeExpanded.admin.default', ids)
      } catch {
        /* ignore */
      }
    },
    { folderId: seed.folder.id },
  )
  // Clipboard API needs a secure context grant in headless Chrome.
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })

  const page = await context.newPage()
  fs.mkdirSync(outDir, { recursive: true })

  const pdfFile = seed.files.find((f) => f.originalName === 'Product Overview.pdf') || seed.files[0]

  // 1) Library with files, none open
  await page.goto(`${BASE}/?ws=default`, { waitUntil: 'networkidle' })
  await page.waitForSelector(`#treeRoot button[data-id="${pdfFile.id}"]`, { timeout: 20_000 })
  await page.waitForSelector('#desert:not([hidden])')
  await page.screenshot({ path: path.join(outDir, 'reader-library.png') })

  // 2) PDF reader + watermark
  await page.click(`#treeRoot button[data-id="${pdfFile.id}"]`)
  await page.waitForSelector('#pdfHost canvas.pdf-page', { timeout: 30_000 })
  await page.waitForSelector('#copyLinkBtn:not([hidden])')
  // Let virtualized paint settle
  await new Promise((r) => setTimeout(r, 600))
  await page.screenshot({ path: path.join(outDir, 'reader-pdf.png') })

  // 3) Deep link open (shareable short code in URL; Copy link in toolbar)
  await page.goto(`${BASE}/?ws=default&d=${encodeURIComponent(pdfFile.id)}`, {
    waitUntil: 'networkidle',
  })
  await page.waitForSelector('#pdfHost canvas.pdf-page', { timeout: 30_000 })
  await page.waitForSelector('#copyLinkBtn:not([hidden])')
  await page.click('#copyLinkBtn')
  await page.waitForFunction(() => {
    const btn = document.getElementById('copyLinkBtn')
    return btn && btn.textContent === '已复制'
  })
  await new Promise((r) => setTimeout(r, 200))
  await page.screenshot({ path: path.join(outDir, 'reader-deeplink.png') })

  // 4) Admin files
  await page.goto(`${BASE}/admin?ws=default`, { waitUntil: 'networkidle' })
  await page.waitForSelector('#uploadCard', { timeout: 20_000 })
  await page.waitForSelector(`#treeRoot button[data-id="${pdfFile.id}"]`, { timeout: 20_000 })
  await new Promise((r) => setTimeout(r, 400))
  await page.screenshot({ path: path.join(outDir, 'admin-files.png') })

  await browser.close()
  return [
    'reader-library.png',
    'reader-pdf.png',
    'reader-deeplink.png',
    'admin-files.png',
  ]
}

async function main() {
  console.log('[screenshots] resetting demo DATA_DIR…')
  fs.rmSync(runtimeDir, { recursive: true, force: true })
  fs.mkdirSync(runtimeDir, { recursive: true })

  console.log(`[screenshots] starting server on ${BASE} (DATA_DIR=${runtimeDir})…`)
  const server = startServer()
  try {
    await waitForHealth()
    console.log('[screenshots] seeding demo library…')
    const seed = await seedDemo()
    console.log(
      '[screenshots] files:',
      seed.files.map((f) => `${f.originalName} (${f.id})`).join(', '),
    )
    console.log('[screenshots] capturing…')
    const names = await capture(seed)
    console.log('[screenshots] wrote:')
    for (const name of names) {
      console.log(`  ${path.relative(root, path.join(outDir, name))}`)
    }
  } catch (err) {
    console.error('[screenshots] failed:', err)
    console.error(server.getLog())
    process.exitCode = 1
  } finally {
    await server.stop()
  }
}

await main()
