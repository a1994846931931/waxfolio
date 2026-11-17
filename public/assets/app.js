/** Shared helpers for reader + admin pages. */

/** Product identity (About / copyright). Site display name is separate in settings.brand.title. */
export const PRODUCT_NAME = 'waxfolio'
export const PRODUCT_TAGLINE = 'a sealed reader'
/** Shown in About; keep in sync with package.json when bumping. */
export const APP_VERSION = '0.1.0'

export function publicPrefix() {
  const path = location.pathname.replace(/\/+$/, '')
  if (!path || path === '/') return ''
  const tails = [
    '/index.html',
    '/admin.html',
    '/admin',
    '/settings.html',
    '/settings',
    '/login.html',
    '/login',
  ]
  for (const tail of tails) {
    if (path.endsWith(tail)) return path.slice(0, -tail.length)
  }
  return path
}

export function apiUrl(suffix = '') {
  const p = publicPrefix()
  return `${p}/api/files${suffix}`
}

export function foldersApiUrl(suffix = '') {
  const p = publicPrefix()
  return `${p}/api/folders${suffix}`
}

export function settingsApiUrl(suffix = '') {
  const p = publicPrefix()
  return `${p}/api/settings${suffix}`
}

export function authApiUrl(suffix = '') {
  const p = publicPrefix()
  const s = suffix.startsWith('/') ? suffix : `/${suffix}`
  return `${p}/api/auth${s === '/' ? '' : s}`
}

export function workspacesApiUrl(suffix = '') {
  const p = publicPrefix()
  const s = suffix.startsWith('/') ? suffix : `/${suffix}`
  return `${p}/api/workspaces${s === '/' ? '' : s}`
}

const WS_STORAGE_KEY = 'waxfolio.workspaceId'
export const DEFAULT_WORKSPACE_ID = 'default'

/** @returns {string} */
export function getCurrentWorkspaceId() {
  try {
    const fromUrl = new URLSearchParams(location.search).get('ws')
    if (fromUrl) return fromUrl
    return localStorage.getItem(WS_STORAGE_KEY) || DEFAULT_WORKSPACE_ID
  } catch {
    return DEFAULT_WORKSPACE_ID
  }
}

/** Persist selection and sync `?ws=` without reloading. */
export function setCurrentWorkspaceId(id) {
  const next = String(id || '').trim() || DEFAULT_WORKSPACE_ID
  try {
    localStorage.setItem(WS_STORAGE_KEY, next)
  } catch {
    /* ignore */
  }
  try {
    const u = new URL(location.href)
    u.searchParams.set('ws', next)
    history.replaceState(null, '', `${u.pathname}${u.search}${u.hash}`)
  } catch {
    /* ignore */
  }
  return next
}

export async function listWorkspaces(opts = {}) {
  const params = new URLSearchParams()
  if (opts.includeArchived) params.set('includeArchived', '1')
  const qs = params.toString()
  const res = await fetch(workspacesApiUrl(qs ? `?${qs}` : ''))
  if (!res.ok) throw new Error('workspaces_list_failed')
  const data = await res.json()
  return data.workspaces || []
}

export async function createWorkspace({ name, sort }) {
  const res = await fetch(workspacesApiUrl(''), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, sort }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'workspace_create_failed')
  return data.workspace
}

export async function patchWorkspace(id, patch) {
  const res = await fetch(workspacesApiUrl(`/${id}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'workspace_patch_failed')
  return data.workspace
}

/**
 * Topbar workspace switcher (single context).
 * @param {{ onChange?: (workspaceId: string) => void }} [opts]
 */
export function mountWorkspaceSwitcher(opts = {}) {
  const topbar = document.querySelector('.topbar')
  if (!topbar) return Promise.resolve(getCurrentWorkspaceId())

  let host = topbar.querySelector('[data-workspace-switcher]')
  if (!host) {
    host = document.createElement('div')
    host.className = 'workspace-switcher'
    host.dataset.workspaceSwitcher = '1'
    host.innerHTML = `
    <label class="workspace-switcher-label">
      <span class="visually-hidden">工作区</span>
      <select class="workspace-select" aria-label="工作区"></select>
    </label>`
    const nav = topbar.querySelector('.nav')
    if (nav) nav.after(host)
    else {
      const spacer = topbar.querySelector('.topbar-spacer')
      if (spacer) topbar.insertBefore(host, spacer)
      else topbar.appendChild(host)
    }
  }

  const select = host.querySelector('.workspace-select')
  if (!select.dataset.bound) {
    select.dataset.bound = '1'
    select.addEventListener('change', () => {
      const id = setCurrentWorkspaceId(select.value)
      const handler = host._onWorkspaceChange
      if (typeof handler === 'function') handler(id)
    })
  }
  if (typeof opts.onChange === 'function') host._onWorkspaceChange = opts.onChange

  async function reloadOptions() {
    let workspaces = []
    try {
      workspaces = await listWorkspaces()
    } catch {
      workspaces = [{ id: DEFAULT_WORKSPACE_ID, name: '默认工作区' }]
    }
    if (!workspaces.length) {
      workspaces = [{ id: DEFAULT_WORKSPACE_ID, name: '默认工作区' }]
    }
    let current = getCurrentWorkspaceId()
    if (!workspaces.some((w) => w.id === current)) {
      current = workspaces[0].id
      setCurrentWorkspaceId(current)
    } else {
      setCurrentWorkspaceId(current)
    }
    select.replaceChildren()
    for (const ws of workspaces) {
      const opt = document.createElement('option')
      opt.value = ws.id
      opt.textContent = ws.name
      if (ws.id === current) opt.selected = true
      select.appendChild(opt)
    }
    // Hide chrome when only one workspace (still keeps context wired).
    host.hidden = workspaces.length <= 1
    return current
  }

  return reloadOptions()
}

/**
 * @returns {Promise<{ mode: string, authenticated: boolean, user?: object|null, bridgeConfigured?: boolean, devLoginEnabled?: boolean }>}
 */
export async function fetchAuthStatus() {
  const res = await fetch(authApiUrl('/status'), { credentials: 'same-origin' })
  if (!res.ok) throw new Error('auth_status_failed')
  return res.json()
}

/** Dev-only personas when AUTH_DEV_LOGIN=1. */
export const DEV_LOGIN_ROLES = [
  { id: 'admin', label: '管理员' },
  { id: 'doc_admin', label: '文控' },
  { id: 'reader', label: '读者' },
  { id: 'auditor', label: '审计' },
]

/** Switch / create a test session. Requires AUTH_DEV_LOGIN. */
export async function devLogin(role = 'admin') {
  const res = await fetch(authApiUrl('/dev-login'), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'dev_login_failed')
  return data
}

/** Redirect to login on AUTH_REQUIRED; no-op in open mode. */
export async function ensureAuthenticated() {
  const status = await fetchAuthStatus()
  if (status.mode === 'open' || status.authenticated) return status
  const redirect = encodeURIComponent(location.pathname + location.search)
  location.replace(href(`/login?redirect=${redirect}`))
  return status
}

export function href(path) {
  const p = publicPrefix()
  if (!path.startsWith('/')) path = `/${path}`
  return `${p}${path}` || '/'
}

export function formatSize(n) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/**
 * @param {{ includeHidden?: boolean, q?: string, folderId?: string|null, trash?: boolean|'all', workspaceId?: string }} [opts]
 */
export async function listFiles(opts = {}) {
  const params = new URLSearchParams()
  const workspaceId = opts.workspaceId || getCurrentWorkspaceId()
  if (workspaceId) params.set('workspaceId', workspaceId)
  if (opts.includeHidden) params.set('includeHidden', '1')
  if (opts.q) params.set('q', opts.q)
  if (opts.folderId === null) params.set('folderId', 'null')
  else if (opts.folderId !== undefined) params.set('folderId', opts.folderId)
  if (opts.trash === true) params.set('trash', '1')
  else if (opts.trash === 'all') params.set('trash', 'all')
  const qs = params.toString()
  const res = await fetch(apiUrl(qs ? `?${qs}` : ''))
  if (!res.ok) throw new Error('list_failed')
  const data = await res.json()
  return data.files || []
}

/** @param {{ trash?: boolean|'all', workspaceId?: string }} [opts] */
export async function listFolders(opts = {}) {
  const params = new URLSearchParams()
  const workspaceId = opts.workspaceId || getCurrentWorkspaceId()
  if (workspaceId) params.set('workspaceId', workspaceId)
  if (opts.trash === true) params.set('trash', '1')
  else if (opts.trash === 'all') params.set('trash', 'all')
  const qs = params.toString()
  const res = await fetch(foldersApiUrl(qs ? `?${qs}` : ''))
  if (!res.ok) throw new Error('folders_list_failed')
  const data = await res.json()
  return data.folders || []
}

export async function createFolder({ name, parentId = null, sort = 0, workspaceId }) {
  const res = await fetch(foldersApiUrl(''), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      parentId,
      sort,
      workspaceId: workspaceId || getCurrentWorkspaceId(),
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'folder_create_failed')
  return data.folder
}

export async function patchFolder(id, patch) {
  const res = await fetch(foldersApiUrl(`/${id}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'folder_patch_failed')
  return data.folder
}

/** Soft-delete folder (cascade into trash). */
export async function deleteFolder(id) {
  const res = await fetch(foldersApiUrl(`/${id}`), { method: 'DELETE' })
  if (!res.ok && res.status !== 204) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || 'folder_delete_failed')
  }
}

export async function restoreFolder(id) {
  const res = await fetch(foldersApiUrl(`/${id}/restore`), { method: 'POST' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'folder_restore_failed')
  return data.folder
}

/** Permanently remove a trashed folder (+ cascade). */
export async function purgeFolder(id) {
  const res = await fetch(foldersApiUrl(`/${id}?purge=1`), { method: 'DELETE' })
  if (!res.ok && res.status !== 204) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || 'folder_purge_failed')
  }
}

export async function getFile(id) {
  const res = await fetch(apiUrl(`/${id}`))
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'get_failed')
  return data.file
}

/** Upload one or many PDFs. Returns saved records. */
export async function uploadPdfs(files, opts = {}) {
  const list = Array.from(files || [])
  if (list.length === 0) throw new Error('file_required')
  const body = new FormData()
  for (const file of list) body.append('files', file)
  if (opts.folderId) body.append('folderId', opts.folderId)
  body.append('workspaceId', opts.workspaceId || getCurrentWorkspaceId())
  const res = await fetch(apiUrl(''), { method: 'POST', body })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'upload_failed')
  return data.files || (data.file ? [data.file] : [])
}

/** @deprecated prefer uploadPdfs */
export async function uploadPdf(file) {
  const saved = await uploadPdfs([file])
  return saved[0]
}

export async function patchFile(id, patch) {
  const res = await fetch(apiUrl(`/${id}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'patch_failed')
  return data.file
}

export async function renameFile(id, originalName) {
  return patchFile(id, { originalName })
}

export async function setFileVisible(id, visible) {
  return patchFile(id, { visible })
}

export async function moveFile(id, folderId) {
  return patchFile(id, { folderId })
}

/** Folder path labels: id → "A / B / C" */
export function folderPathMap(folders) {
  const byId = new Map(folders.map((f) => [f.id, f]))
  const cache = new Map()
  function pathOf(id) {
    if (cache.has(id)) return cache.get(id)
    const parts = []
    let cur = id
    const seen = new Set()
    while (cur && byId.has(cur) && !seen.has(cur)) {
      seen.add(cur)
      const f = byId.get(cur)
      parts.unshift(f.name)
      cur = f.parentId
    }
    const label = parts.join(' / ')
    cache.set(id, label)
    return label
  }
  const map = new Map()
  for (const f of folders) map.set(f.id, pathOf(f.id))
  return map
}

/**
 * Build nested nodes for sidebar rendering.
 * @returns {{ folders: object[], unfiled: object[] }}
 */
export function buildFolderTree(folders, files) {
  const byParent = new Map()
  for (const f of folders) {
    const key = f.parentId || ''
    if (!byParent.has(key)) byParent.set(key, [])
    byParent.get(key).push(f)
  }
  for (const list of byParent.values()) {
    list.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'zh'))
  }

  const filesByFolder = new Map()
  const unfiled = []
  for (const file of files) {
    if (!file.folderId) {
      unfiled.push(file)
      continue
    }
    if (!filesByFolder.has(file.folderId)) filesByFolder.set(file.folderId, [])
    filesByFolder.get(file.folderId).push(file)
  }
  for (const list of filesByFolder.values()) {
    list.sort((a, b) => a.originalName.localeCompare(b.originalName, 'zh'))
  }
  unfiled.sort((a, b) => a.originalName.localeCompare(b.originalName, 'zh'))

  function walk(parentId) {
    const kids = byParent.get(parentId || '') || []
    return kids.map((folder) => ({
      folder,
      files: filesByFolder.get(folder.id) || [],
      children: walk(folder.id),
    }))
  }

  return { folders: walk(null), unfiled }
}

export const FOLDER_ICO = `<svg class="folder-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M1.5 3A1.5 1.5 0 0 1 3 1.5h3.379a1.5 1.5 0 0 1 1.06.44l.622.62H13A1.5 1.5 0 0 1 14.5 4v8A1.5 1.5 0 0 1 13 13.5H3A1.5 1.5 0 0 1 1.5 12V3z"/></svg>`

export const FILE_ICO = `<svg class="file-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3 1.5A1.5 1.5 0 0 1 4.5 0h5.086a1.5 1.5 0 0 1 1.06.44l2.914 2.914A1.5 1.5 0 0 1 14 4.414V14.5A1.5 1.5 0 0 1 12.5 16h-8A1.5 1.5 0 0 1 3 14.5v-13zM4.5 1.5v13h8V5H9.5A1.5 1.5 0 0 1 8 3.5V1.5H4.5z"/></svg>`

/** Soft-delete file into trash. */
export async function deleteFile(id) {
  const res = await fetch(apiUrl(`/${id}`), { method: 'DELETE' })
  if (!res.ok && res.status !== 204) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || 'delete_failed')
  }
}

export async function restoreFile(id) {
  const res = await fetch(apiUrl(`/${id}/restore`), { method: 'POST' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'restore_failed')
  return data.file
}

/** Permanently remove a trashed file (+ blob). */
export async function purgeFile(id) {
  const res = await fetch(apiUrl(`/${id}?purge=1`), { method: 'DELETE' })
  if (!res.ok && res.status !== 204) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || 'purge_failed')
  }
}

export function contentUrl(id) {
  return apiUrl(`/${id}/content`)
}

export async function fetchPublicConfig() {
  const p = publicPrefix()
  const res = await fetch(`${p}/api/config`)
  if (!res.ok) return { watermarkLabel: '内部预览', title: PRODUCT_NAME, logoUrl: '' }
  return res.json()
}

/** Resolve brand logo src (API path, absolute URL, or data: preview). */
export function resolveLogoSrc(logo) {
  if (!logo || typeof logo !== 'string') return ''
  if (logo.startsWith('data:') || /^https?:\/\//i.test(logo)) return logo
  return href(logo)
}

export async function fetchSettings() {
  const res = await fetch(settingsApiUrl(''))
  if (!res.ok) throw new Error('settings_fetch_failed')
  return res.json()
}

/** @param {{ brand?: object, reader?: object }} patch */
export async function patchSettings(patch) {
  const res = await fetch(settingsApiUrl(''), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'settings_patch_failed')
  return data
}

/** Final square logo edge length (px) after crop. */
export const LOGO_EXPORT_SIZE = 128

/** Max source image bytes before crop (original can be large; output is tiny). */
export const LOGO_SOURCE_MAX_BYTES = 8 * 1024 * 1024

let cropperLibPromise = null

function ensureCropperStyles() {
  if (document.getElementById('cropperjs-css')) return
  const link = document.createElement('link')
  link.id = 'cropperjs-css'
  link.rel = 'stylesheet'
  link.href = `${publicPrefix()}/vendor/cropperjs/cropper.min.css`
  document.head.appendChild(link)
}

/** Lazy-load Cropper.js (MIT). UI chrome stays in our dialog; we only use crop math/canvas. */
export async function loadCropper() {
  if (!cropperLibPromise) {
    ensureCropperStyles()
    cropperLibPromise = import(`${publicPrefix()}/vendor/cropperjs/cropper.esm.js`).then(
      (mod) => mod.default,
    )
  }
  return cropperLibPromise
}

/**
 * Read a File into an image for Cropper. Caller must revoke `objectUrl` when done.
 * @param {File} file
 * @returns {Promise<{ img: HTMLImageElement, objectUrl: string }>}
 */
export function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => resolve({ img, objectUrl })
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('invalid_image'))
    }
    img.src = objectUrl
  })
}

/**
 * Export cropped square PNG data URL from a Cropper instance.
 * @param {import('cropperjs').default} cropper
 * @param {number} [size]
 */
export function exportLogoDataUrl(cropper, size = LOGO_EXPORT_SIZE) {
  const canvas = cropper.getCroppedCanvas({
    width: size,
    height: size,
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
    fillColor: '#ffffff',
  })
  if (!canvas) throw new Error('crop_failed')
  return canvas.toDataURL('image/png')
}

/**
 * Apply brand title / logo to the topbar and document title.
 * @param {{ brand?: { title?: string, logoUrl?: string } } | { title?: string, logoUrl?: string }} settingsOrCfg
 * @param {'阅读'|'管理'|string} [pageLabel]
 */
export function applyBrand(settingsOrCfg, pageLabel) {
  const brand = settingsOrCfg?.brand || settingsOrCfg || {}
  const title =
    (brand.title || settingsOrCfg?.title || PRODUCT_NAME).trim() || PRODUCT_NAME
  const logo = resolveLogoSrc(brand.logoUrl || settingsOrCfg?.logoUrl || '')

  const brandEl = document.querySelector('.brand')
  if (brandEl) {
    let img = brandEl.querySelector('.brand-logo')
    let text = brandEl.querySelector('.brand-text')
    if (!text) {
      text = document.createElement('span')
      text.className = 'brand-text'
      text.textContent = brandEl.textContent.trim() || title
      brandEl.textContent = ''
      brandEl.appendChild(text)
    }
    if (!img) {
      img = document.createElement('img')
      img.className = 'brand-logo'
      img.alt = ''
      brandEl.prepend(img)
    }
    text.textContent = title
    if (logo) {
      img.src = logo
      img.hidden = false
    } else {
      img.removeAttribute('src')
      img.hidden = true
    }
  }

  document.title = pageLabel ? `${pageLabel} · ${title}` : title
}

/**
 * Top-right system menu: settings, about, future items.
 * Replaces `.topbar-note` when present. Not primary nav — keep it quiet.
 * @param {{ pageLabel?: string }} [opts]
 */
export function mountSystemMenu(opts = {}) {
  const topbar = document.querySelector('.topbar')
  if (!topbar || topbar.querySelector('[data-system-menu]')) return

  const host = document.createElement('div')
  host.className = 'system-menu'
  host.dataset.systemMenu = '1'
  host.innerHTML = `
    <button type="button" class="system-menu-btn" aria-haspopup="menu" aria-expanded="false" title="系统" aria-label="系统">⋯</button>
    <div class="system-menu-panel" role="menu" hidden>
      <a class="system-menu-item" role="menuitem" data-nav="settings" href="#">设置</a>
      <button type="button" class="system-menu-item" role="menuitem" data-action="about">关于</button>
    </div>`

  const note = topbar.querySelector('.topbar-note')
  if (note) note.replaceWith(host)
  else topbar.appendChild(host)

  const btn = host.querySelector('.system-menu-btn')
  const panel = host.querySelector('.system-menu-panel')
  const settingsLink = host.querySelector('[data-nav="settings"]')
  settingsLink.href = href('/settings')

  function closeMenu() {
    panel.hidden = true
    btn.setAttribute('aria-expanded', 'false')
  }

  function toggleMenu() {
    const open = panel.hidden
    panel.hidden = !open
    btn.setAttribute('aria-expanded', open ? 'true' : 'false')
  }

  btn.addEventListener('click', (e) => {
    e.stopPropagation()
    toggleMenu()
  })
  document.addEventListener('click', (e) => {
    if (!host.contains(e.target)) closeMenu()
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu()
  })

  let aboutSheet = document.getElementById('aboutSheet')
  if (!aboutSheet) {
    aboutSheet = document.createElement('dialog')
    aboutSheet.id = 'aboutSheet'
    aboutSheet.className = 'sheet'
    aboutSheet.innerHTML = `
      <form method="dialog" class="sheet-inner">
        <header class="sheet-head">
          <h2>关于</h2>
          <button type="submit" class="btn btn-ghost" value="close">关闭</button>
        </header>
        <div class="about-body">
          <div class="about-site" id="aboutSite" hidden>
            <img class="about-site-logo" id="aboutSiteLogo" alt="" hidden />
            <p class="about-site-name" id="aboutSiteName"></p>
          </div>
          <div class="about-product" id="aboutProduct">
            <p class="about-title">${PRODUCT_NAME}</p>
            <p class="about-tagline">${PRODUCT_TAGLINE}</p>
            <p class="about-meta">${APP_VERSION}</p>
          </div>
          <p class="about-copy">© 2026 ${PRODUCT_NAME} contributors</p>
          <p class="about-license">MIT License</p>
        </div>
      </form>`
    document.body.appendChild(aboutSheet)
  }

  host.querySelector('[data-action="about"]').addEventListener('click', () => {
    closeMenu()
    const siteName =
      document.querySelector('.brand-text')?.textContent?.trim() || ''
    const siteLogo = document.querySelector('.brand-logo')
    const logoSrc =
      siteLogo && !siteLogo.hidden && siteLogo.getAttribute('src')
        ? siteLogo.getAttribute('src')
        : ''
    const siteBlock = aboutSheet.querySelector('#aboutSite')
    const siteNameEl = aboutSheet.querySelector('#aboutSiteName')
    const siteLogoEl = aboutSheet.querySelector('#aboutSiteLogo')
    const productBlock = aboutSheet.querySelector('#aboutProduct')
    const showSite =
      Boolean(logoSrc) ||
      (Boolean(siteName) && siteName.toLowerCase() !== PRODUCT_NAME)

    if (siteBlock && siteNameEl && siteLogoEl) {
      siteBlock.hidden = !showSite
      siteNameEl.textContent = showSite ? siteName || PRODUCT_NAME : ''
      if (logoSrc) {
        siteLogoEl.src = logoSrc
        siteLogoEl.hidden = false
      } else {
        siteLogoEl.removeAttribute('src')
        siteLogoEl.hidden = true
      }
    }
    if (productBlock) {
      productBlock.classList.toggle('is-secondary', showSite)
    }
    aboutSheet.showModal()
  })

  // Soft brand refresh for any page that mounts the menu.
  fetchSettings()
    .then(({ settings }) => applyBrand(settings, opts.pageLabel || ''))
    .catch(() => {})

  fetchAuthStatus()
    .then((status) => {
      const note = document.createElement('div')
      note.className = 'topbar-auth'
      if (status.mode === 'open') {
        note.textContent = '开放访问'
      } else if (status.user) {
        note.textContent = status.user.displayName || status.user.id || '已登录'
        if (status.devLoginEnabled) {
          const label = document.createElement('div')
          label.className = 'system-menu-label'
          label.textContent = '切换测试账号'
          panel.appendChild(label)
          const currentRole = status.user.role || ''
          for (const role of DEV_LOGIN_ROLES) {
            const item = document.createElement('button')
            item.type = 'button'
            item.className = 'system-menu-item'
            item.setAttribute('role', 'menuitem')
            item.dataset.action = 'dev-switch'
            item.dataset.role = role.id
            item.textContent =
              role.id === currentRole ? `${role.label} · 当前` : role.label
            if (role.id === currentRole) item.disabled = true
            item.addEventListener('click', async () => {
              closeMenu()
              try {
                await devLogin(role.id)
                location.reload()
              } catch (e) {
                alert(e.message || '切换失败')
              }
            })
            panel.appendChild(item)
          }
        }
        const logoutItem = document.createElement('button')
        logoutItem.type = 'button'
        logoutItem.className = 'system-menu-item'
        logoutItem.setAttribute('role', 'menuitem')
        logoutItem.dataset.action = 'logout'
        logoutItem.textContent = '退出登录'
        panel.appendChild(logoutItem)
        logoutItem.addEventListener('click', async () => {
          closeMenu()
          try {
            await fetch(authApiUrl('/logout'), {
              method: 'POST',
              credentials: 'same-origin',
            })
          } catch {
            /* still leave */
          }
          location.replace(href('/login'))
        })
      } else {
        note.innerHTML = `<a href="${href('/login')}">登录</a>`
        if (status.devLoginEnabled) {
          note.innerHTML += ` · <a href="${href('/login')}">测试账号</a>`
        }
      }
      host.before(note)
    })
    .catch(() => {})
}

/**
 * Paint tiled watermark into the page bitmap (so “Save image” keeps the mark).
 * Spacing is derived from measured text size so long labels don’t overlap,
 * and alternate rows are offset (brick layout) for even coverage.
 */
export function stampWatermark(canvas, label) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const text = `${label} · ${new Date().toLocaleString()}`
  // ~2.2% of page width, clamped — readable, not shouting over the page.
  const fontSize = Math.min(18, Math.max(15, Math.round(canvas.width * 0.022)))
  const angle = (-24 * Math.PI) / 180

  ctx.save()
  ctx.font = `500 ${fontSize}px "DM Sans", "Noto Sans SC", sans-serif`
  const textW = ctx.measureText(text).width
  // Gap ≈ half a label horizontally; vertically ≈ 3.2× font after tilt.
  const stepX = textW + fontSize * 6
  const stepY = fontSize * 5.5

  ctx.globalAlpha = 0.14
  ctx.fillStyle = '#37352f'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate(angle)

  const pad = Math.hypot(canvas.width, canvas.height)
  let row = 0
  for (let y = -pad; y <= pad; y += stepY) {
    const xShift = row % 2 === 0 ? 0 : stepX / 2
    for (let x = -pad + xShift; x <= pad; x += stepX) {
      ctx.fillText(text, x, y)
    }
    row += 1
  }
  ctx.restore()
}

let pdfjsLibPromise = null

async function loadPdfjs() {
  if (!pdfjsLibPromise) {
    const base = `${publicPrefix()}/vendor/pdfjs`
    pdfjsLibPromise = import(`${base}/pdf.min.mjs`).then((mod) => {
      mod.GlobalWorkerOptions.workerSrc = `${base}/pdf.worker.min.mjs`
      return mod
    })
  }
  return pdfjsLibPromise
}

/** Render PDF pages to canvas, then stamp watermark into each bitmap. */
export async function renderPdfPages(host, url, watermarkLabel = '内部预览') {
  host.replaceChildren()
  const status = document.createElement('div')
  status.className = 'pdf-status'
  status.textContent = '加载中…'
  host.appendChild(status)

  const pdfjs = await loadPdfjs()
  const task = pdfjs.getDocument({ url, withCredentials: false })
  const pdf = await task.promise
  host.replaceChildren()

  const maxWidth = Math.max(320, host.clientWidth - 24)
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n)
    const unscaled = page.getViewport({ scale: 1 })
    const scale = maxWidth / unscaled.width
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.className = 'pdf-page'
    canvas.width = viewport.width
    canvas.height = viewport.height
    host.appendChild(canvas)
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
    stampWatermark(canvas, watermarkLabel)
  }
  return pdf.numPages
}

export function clearPdfPages(host) {
  host.replaceChildren()
}

/** Inline SVG: simple desert dunes */
export const DESERT_SVG = `
<svg viewBox="0 0 160 110" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M8 78c18-22 36-28 54-18 12 7 22 8 34 2 14-7 28-6 46 10v18H8V78z" stroke="currentColor" stroke-width="1.5" fill="currentColor" fill-opacity="0.06"/>
  <path d="M20 92c22-16 40-14 58-4 16 9 30 6 52-8v20H20V92z" stroke="currentColor" stroke-width="1.5" fill="currentColor" fill-opacity="0.1"/>
  <circle cx="118" cy="28" r="10" stroke="currentColor" stroke-width="1.5" fill="currentColor" fill-opacity="0.08"/>
  <path d="M72 70c2-10 6-16 12-18" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
  <circle cx="86" cy="48" r="3" fill="currentColor" fill-opacity="0.35"/>
</svg>`
