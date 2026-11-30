/** Shared helpers for reader + admin pages. */

/** Product identity (About / copyright). Site display name is separate in settings.brand.title. */
export const PRODUCT_NAME = 'waxfolio'
export const PRODUCT_TAGLINE = 'a sealed reader'
/** Default mark (folio + seal); superseded by settings brand logo when set. */
export const PRODUCT_LOGO_PATH = './assets/favicon.svg'
/** Shown in About; keep in sync with package.json when bumping. */
export const APP_VERSION = '0.9.0'

export function publicPrefix() {
  const path = location.pathname.replace(/\/+$/, '')
  if (!path || path === '/') return ''
  const tails = [
    '/index.html',
    '/admin.html',
    '/admin',
    '/settings.html',
    '/settings',
    '/me.html',
    '/me',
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

export function usersApiUrl(suffix = '') {
  const p = publicPrefix()
  const s = suffix.startsWith('/') ? suffix : `/${suffix}`
  return `${p}/api/users${s === '/' ? '' : s}`
}

export function systemApiUrl(suffix = '') {
  const p = publicPrefix()
  const s = suffix.startsWith('/') ? suffix : `/${suffix}`
  return `${p}/api/system${s === '/' ? '' : s}`
}

/** @returns {Promise<{ enabled: boolean, ready: boolean, dryRun: boolean }>} */
export async function fetchWecomMessageStatus() {
  const res = await fetch(systemApiUrl('/wecom/status'), { credentials: 'same-origin' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || data.error || 'wecom_status_failed')
  return data.wecomMessage || { enabled: false, ready: false, dryRun: false }
}

/**
 * System-admin welcome notification (WeCom pathway probe).
 * @param {string[]} userIds
 */
export async function sendWecomWelcome(userIds) {
  const res = await fetch(systemApiUrl('/wecom/welcome'), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userIds }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || data.error || 'welcome_failed')
  return data
}

/**
 * System-admin: send workspace-admin-granted template (does not change membership).
 * @param {string} workspaceId
 * @param {string[]} userIds
 */
export async function sendWecomAdminGranted(workspaceId, userIds) {
  const res = await fetch(systemApiUrl('/wecom/admin-granted'), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspaceId, userIds }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || data.error || 'admin_granted_failed')
  return data
}

/** @returns {Promise<object[]>} */
export async function listUsers() {
  const res = await fetch(usersApiUrl('/'), { credentials: 'same-origin' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || data.error || 'list_users_failed')
  return Array.isArray(data.users) ? data.users : []
}

/**
 * Confirm import after client-side preview/edit.
 * @param {Array<{ id: string, displayName: string, phone?: string }>} users
 */
export async function importUsers(users) {
  const res = await fetch(usersApiUrl('/import'), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ users }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || data.error || 'import_users_failed')
  return data
}

/** Sample rows for import templates (Chinese headers, easier to fill). */
export const USER_IMPORT_TEMPLATE_HEADERS = ['id', '姓名', '手机']
export const USER_IMPORT_TEMPLATE_ROWS = [
  ['zhangsan', '张三', '13800000000'],
  ['lisi', '李四', ''],
]

export const USER_IMPORT_CSV_TEMPLATE = `${USER_IMPORT_TEMPLATE_HEADERS.join(',')}
${USER_IMPORT_TEMPLATE_ROWS.map((r) => r.join(',')).join('\n')}
`

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * Download user-import template.
 * @param {'csv' | 'xlsx'} [format='xlsx']
 */
export async function downloadUserImportTemplate(format = 'xlsx') {
  const kind = String(format || 'xlsx').toLowerCase() === 'csv' ? 'csv' : 'xlsx'
  if (kind === 'csv') {
    const bom = '\uFEFF'
    const blob = new Blob([bom + USER_IMPORT_CSV_TEMPLATE], {
      type: 'text/csv;charset=utf-8',
    })
    triggerBlobDownload(blob, 'users-import-template.csv')
    return
  }
  const XLSX = await loadXlsx()
  const aoa = [USER_IMPORT_TEMPLATE_HEADERS, ...USER_IMPORT_TEMPLATE_ROWS]
  const sheet = XLSX.utils.aoa_to_sheet(aoa)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, sheet, '用户导入')
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  triggerBlobDownload(
    new Blob([out], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    'users-import-template.xlsx',
  )
}

const ID_HEADERS = new Set(['id', 'userid', 'user_id', '工号', '账号', '用户id', '用户编号'])
const NAME_HEADERS = new Set([
  'displayname',
  'display_name',
  'name',
  '姓名',
  '名字',
  '显示名',
  '用户名',
])
const PHONE_HEADERS = new Set([
  'phone',
  'phonenumber',
  'phone_number',
  'mobile',
  'tel',
  '手机',
  '手机号',
  '电话',
])

function normalizeHeaderKey(raw) {
  return String(raw || '')
    .trim()
    .replace(/^\uFEFF/, '')
    .toLowerCase()
}

/**
 * Map a header row to { id, displayName, phone } column indexes.
 * @param {string[]} headers
 */
export function mapUserImportHeaders(headers) {
  /** @type {{ id: number, displayName: number, phone: number }} */
  const map = { id: -1, displayName: -1, phone: -1 }
  headers.forEach((h, i) => {
    const key = normalizeHeaderKey(h)
    if (map.id < 0 && ID_HEADERS.has(key)) map.id = i
    else if (map.displayName < 0 && NAME_HEADERS.has(key)) map.displayName = i
    else if (map.phone < 0 && PHONE_HEADERS.has(key)) map.phone = i
  })
  return map
}

/**
 * @param {string[][]} matrix first row = headers
 * @returns {{ rows: Array<{ id: string, displayName: string, phone: string }>, headerMap: object }}
 */
export function rowsFromUserImportMatrix(matrix) {
  if (!matrix || !matrix.length) {
    throw new Error('empty_sheet')
  }
  const headers = matrix[0].map((c) => String(c ?? ''))
  const headerMap = mapUserImportHeaders(headers)
  if (headerMap.id < 0 || headerMap.displayName < 0) {
    throw new Error('missing_required_columns')
  }
  const rows = []
  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r] || []
    const id = String(line[headerMap.id] ?? '').trim()
    const displayName = String(line[headerMap.displayName] ?? '').trim()
    const phone =
      headerMap.phone >= 0 ? String(line[headerMap.phone] ?? '').trim() : ''
    if (!id && !displayName && !phone) continue
    rows.push({ id, displayName, phone })
  }
  return { rows, headerMap }
}

/** Minimal CSV parser: supports quotes and commas. */
export function parseCsvText(text) {
  const src = String(text || '').replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let cell = ''
  let inQuotes = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
      continue
    }
    if (ch === '"') {
      inQuotes = true
      continue
    }
    if (ch === ',') {
      row.push(cell)
      cell = ''
      continue
    }
    if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      continue
    }
    if (ch === '\r') continue
    cell += ch
  }
  if (cell.length || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''))
}

let xlsxLibPromise = null

/** Lazy-load SheetJS from /vendor/xlsx (UMD → window.XLSX). */
export async function loadXlsx() {
  if (typeof window !== 'undefined' && window.XLSX) return window.XLSX
  if (!xlsxLibPromise) {
    xlsxLibPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-xlsx]')
      if (existing && window.XLSX) {
        resolve(window.XLSX)
        return
      }
      const script = document.createElement('script')
      script.src = `${publicPrefix()}/vendor/xlsx/xlsx.full.min.js`
      script.dataset.xlsx = '1'
      script.async = true
      script.onload = () => {
        if (window.XLSX) resolve(window.XLSX)
        else reject(new Error('xlsx_load_failed'))
      }
      script.onerror = () => reject(new Error('xlsx_load_failed'))
      document.head.appendChild(script)
    })
  }
  return xlsxLibPromise
}

/**
 * Parse a CSV or Excel file into user import rows (client-side).
 * @param {File} file
 */
export async function parseUserImportFile(file) {
  const name = String(file?.name || '').toLowerCase()
  const isExcel = /\.xlsx?$/.test(name) || /sheet|excel/i.test(file.type || '')
  const isCsv =
    /\.csv$/.test(name) ||
    /csv|text\/plain/i.test(file.type || '') ||
    (!isExcel && !name)

  if (isExcel) {
    const XLSX = await loadXlsx()
    const buf = await file.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array' })
    const sheetName = wb.SheetNames[0]
    if (!sheetName) throw new Error('empty_sheet')
    const sheet = wb.Sheets[sheetName]
    const matrix = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: false,
      defval: '',
    })
    return rowsFromUserImportMatrix(matrix)
  }

  if (!isCsv && name && !/\.csv$/.test(name)) {
    throw new Error('unsupported_file')
  }
  const text = await file.text()
  return rowsFromUserImportMatrix(parseCsvText(text))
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
  const prev = getCurrentWorkspaceId()
  try {
    localStorage.setItem(WS_STORAGE_KEY, next)
  } catch {
    /* ignore */
  }
  try {
    const u = new URL(location.href)
    if (prev !== next) u.searchParams.delete('d')
    u.searchParams.set('ws', next)
    history.replaceState(null, '', `${u.pathname}${u.search}${u.hash}`)
  } catch {
    /* ignore */
  }
  return next
}

/** Document short code in the reader URL (`d` = file id). */
export function getDocumentIdFromUrl() {
  try {
    return new URLSearchParams(location.search).get('d')?.trim() || ''
  } catch {
    return ''
  }
}

/** Sync or clear `?d=` without reload. Keeps `ws` and other params. */
export function setDocumentIdInUrl(fileId) {
  try {
    const u = new URL(location.href)
    const next = String(fileId || '').trim()
    if (next) u.searchParams.set('d', next)
    else u.searchParams.delete('d')
    history.replaceState(null, '', `${u.pathname}${u.search}${u.hash}`)
  } catch {
    /* ignore */
  }
}

/**
 * Absolute same-origin share URL for a document (does not grant access).
 * @param {string} workspaceId
 * @param {string} fileId
 */
export function buildDocumentShareUrl(workspaceId, fileId) {
  const ws = String(workspaceId || '').trim() || getCurrentWorkspaceId()
  const d = String(fileId || '').trim()
  const u = new URL(`${location.origin}${publicPrefix()}/`)
  if (ws) u.searchParams.set('ws', ws)
  if (d) u.searchParams.set('d', d)
  return u.toString()
}

/** @type {object[]|null} */
let cachedWorkspaces = null

export async function listWorkspaces(opts = {}) {
  const params = new URLSearchParams()
  if (opts.includeArchived) params.set('includeArchived', '1')
  const qs = params.toString()
  const res = await fetch(workspacesApiUrl(qs ? `?${qs}` : ''), {
    credentials: 'same-origin',
  })
  const data = await readApiJson(res)
  if (!res.ok) throw new Error(data.error || 'workspaces_list_failed')
  const workspaces = data.workspaces || []
  if (!opts.includeArchived) cachedWorkspaces = workspaces
  return workspaces
}

/** @returns {object|null} */
export function getCachedWorkspace(id) {
  const key = String(id || getCurrentWorkspaceId())
  return (cachedWorkspaces || []).find((w) => w.id === key) || null
}

export function workspaceHasRead(ws) {
  if (!ws) return false
  return Boolean(ws.canRead)
}

export function workspaceHasWrite(ws) {
  if (!ws) return false
  return Boolean(ws.canWrite)
}

export async function createWorkspace({ name, sort }) {
  const res = await fetch(workspacesApiUrl(''), {
    method: 'POST',
    credentials: 'same-origin',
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
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'workspace_patch_failed')
  return data.workspace
}

/**
 * System admin only: appoint or add a workspace admin (incl. first admin on orphan ws).
 * @param {string} workspaceId
 * @param {string} userId
 */
export async function appointWorkspaceAdmin(workspaceId, userId) {
  const res = await fetch(workspacesApiUrl(`/${workspaceId}/appoint-admin`), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || data.error || 'appoint_failed')
  return data
}

/** @param {'join'|'become_admin'} [kind] */
export async function applyToWorkspace(workspaceId, kind = 'join') {
  const res = await fetch(workspacesApiUrl(`/${workspaceId}/join-requests`), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind }),
  })
  const data = await readApiJson(res)
  if (!res.ok) throw new Error(data.error || 'join_request_failed')
  return data.request
}

export async function applyToBecomeWorkspaceAdmin(workspaceId) {
  return applyToWorkspace(workspaceId, 'become_admin')
}

export async function listWorkspaceMembers(workspaceId) {
  const res = await fetch(workspacesApiUrl(`/${workspaceId}/members`), {
    credentials: 'same-origin',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'members_list_failed')
  return data.members || []
}

export async function addWorkspaceMember(workspaceId, { userId, role = 'reader', notify = false }) {
  const res = await fetch(workspacesApiUrl(`/${workspaceId}/members`), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, role, notify: Boolean(notify) }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'member_add_failed')
  return data
}

/**
 * @param {string} workspaceId
 * @param {{ userIds: string[], role?: string, notify?: boolean }} input
 */
export async function addWorkspaceMembersBatch(workspaceId, { userIds, role = 'reader', notify = false }) {
  const res = await fetch(workspacesApiUrl(`/${workspaceId}/members/batch`), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userIds, role, notify: Boolean(notify) }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || data.error || 'member_batch_failed')
  return data
}

/**
 * Search org user directory (workspace managers + system admins).
 * @param {string} [q]
 * @param {number} [limit]
 */
export async function searchUserDirectory(q = '', limit = 30) {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (limit) params.set('limit', String(limit))
  const qs = params.toString()
  const res = await fetch(usersApiUrl(`/directory${qs ? `?${qs}` : ''}`), {
    credentials: 'same-origin',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || data.error || 'directory_failed')
  return Array.isArray(data.users) ? data.users : []
}

/**
 * Visible label for a user. Non-system-admins never see raw id.
 * @param {{ id?: string, userId?: string, displayName?: string, phone?: string }} user
 * @param {{ isSystemAdmin?: boolean, isSelf?: boolean }} [opts]
 */
export function formatUserLabel(user, opts = {}) {
  const id = user?.userId || user?.id || ''
  const name = (user?.displayName || '').trim() || (opts.isSystemAdmin ? id : '未命名用户')
  const phone = String(user?.phone || '').trim()
  const phoneHint =
    !opts.isSystemAdmin && phone.length >= 4 ? ` · ${phone.slice(-4)}` : phone ? ` · ${phone}` : ''
  let label = `${name}${phoneHint}`
  if (opts.isSelf) label = `你 · ${label}`
  if (opts.isSystemAdmin && id) label = `${label}（${id}）`
  return label
}

/**
 * Open a reusable user picker dialog.
 * @param {{
 *   title?: string,
 *   confirmLabel?: string,
 *   multiple?: boolean,
 *   isSystemAdmin?: boolean,
 *   excludeIds?: string[] | Set<string>,
 *   roleOptions?: boolean,
 *   defaultRole?: string,
 *   notifyOption?: boolean,
 *   notifyDefault?: boolean,
 *   notifyReady?: boolean,
 * }} [opts]
 * @returns {Promise<null | { userIds: string[], users: object[], role?: string, notify?: boolean }>}
 */
export function openUserPicker(opts = {}) {
  const multiple = opts.multiple !== false
  const isSystemAdmin = Boolean(opts.isSystemAdmin)
  const exclude = new Set(
    [...(opts.excludeIds || [])].map((id) => String(id)).filter(Boolean),
  )
  const showRole = Boolean(opts.roleOptions)
  const showNotify = Boolean(opts.notifyOption)
  const notifyReady = opts.notifyReady !== false
  const title = opts.title || (multiple ? '选择用户' : '选择用户')
  const confirmLabel = opts.confirmLabel || '确认'

  return new Promise((resolve) => {
    const existing = document.getElementById('userPickerSheet')
    if (existing) existing.remove()

    const dialog = document.createElement('dialog')
    dialog.id = 'userPickerSheet'
    dialog.className = 'sheet sheet-user-picker'
    dialog.innerHTML = `
      <div class="sheet-inner">
        <header class="sheet-head">
          <h2>${title}</h2>
          <button type="button" class="btn btn-ghost" data-picker-close>取消</button>
        </header>
        <div class="user-picker-body">
          <div class="user-picker-toolbar">
            <input type="search" class="user-picker-search" placeholder="搜索姓名 / 手机${
              isSystemAdmin ? ' / id' : ''
            }" autocomplete="off" />
            ${
              showRole
                ? `<select class="user-picker-role" aria-label="角色">
                    <option value="reader">工作区读者</option>
                    <option value="workspace_admin">工作区管理员</option>
                  </select>`
                : ''
            }
          </div>
          <p class="hint user-picker-summary"></p>
          <div class="user-picker-list" role="listbox" aria-multiselectable="${multiple}"></div>
          ${
            showNotify
              ? `<label class="user-picker-notify${
                  notifyReady ? '' : ' is-disabled'
                }"${notifyReady ? '' : ' aria-disabled="true"'}>
                  <input type="checkbox" class="user-picker-notify-input"${
                    opts.notifyDefault ? ' checked' : ''
                  }${notifyReady ? '' : ' disabled'} />
                  <span class="user-picker-notify-copy">
                    <span class="user-picker-notify-title">通过企微通知对方</span>
                    <span class="user-picker-notify-desc">${
                      notifyReady
                        ? '勾选后，新加入成员会收到企微卡片'
                        : '企微消息未开启，无法发送通知'
                    }</span>
                  </span>
                </label>`
              : ''
          }
          <div class="user-picker-actions">
            <button type="button" class="btn btn-ghost" data-picker-close>取消</button>
            <button type="button" class="btn btn-primary" data-picker-confirm disabled>${confirmLabel}</button>
          </div>
          <div class="status" data-picker-status></div>
        </div>
      </div>`
    document.body.appendChild(dialog)

    const searchInput = dialog.querySelector('.user-picker-search')
    const listEl = dialog.querySelector('.user-picker-list')
    const summaryEl = dialog.querySelector('.user-picker-summary')
    const statusEl = dialog.querySelector('[data-picker-status]')
    const confirmBtn = dialog.querySelector('[data-picker-confirm]')
    const roleSelect = dialog.querySelector('.user-picker-role')
    const notifyLabel = dialog.querySelector('.user-picker-notify')
    const notifyInput = dialog.querySelector('.user-picker-notify-input')
    if (roleSelect && opts.defaultRole) roleSelect.value = opts.defaultRole

    function syncNotifyVisual() {
      if (!notifyLabel || !notifyInput) return
      notifyLabel.classList.toggle('is-on', Boolean(notifyInput.checked) && !notifyInput.disabled)
    }
    if (notifyInput) {
      notifyInput.addEventListener('change', syncNotifyVisual)
      syncNotifyVisual()
    }

    /** @type {Map<string, object>} */
    const selected = new Map()
    /** @type {object[]} */
    let results = []
    let searchTimer = null
    let settled = false

    function finish(value) {
      if (settled) return
      settled = true
      dialog.close()
      dialog.remove()
      resolve(value)
    }

    function setStatus(text, isError) {
      statusEl.textContent = text || ''
      statusEl.classList.toggle('is-error', !!isError)
    }

    function paintSummary() {
      summaryEl.textContent = selected.size
        ? `已选 ${selected.size} 人`
        : results.length
          ? `找到 ${results.length} 人`
          : '输入关键词搜索，或留空查看最近用户'
      confirmBtn.disabled = selected.size === 0
    }

    function toggleUser(user) {
      if (exclude.has(user.id)) return
      if (selected.has(user.id)) selected.delete(user.id)
      else {
        if (!multiple) selected.clear()
        selected.set(user.id, user)
      }
      renderList()
    }

    function renderList() {
      listEl.replaceChildren()
      if (!results.length) {
        const empty = document.createElement('p')
        empty.className = 'table-empty'
        empty.textContent = '没有匹配的用户'
        listEl.appendChild(empty)
        paintSummary()
        return
      }
      for (const user of results) {
        const row = document.createElement('button')
        row.type = 'button'
        row.className = 'user-picker-row'
        row.setAttribute('role', 'option')
        const excluded = exclude.has(user.id)
        const isOn = selected.has(user.id)
        row.classList.toggle('is-selected', isOn)
        row.classList.toggle('is-disabled', excluded)
        row.disabled = excluded
        row.setAttribute('aria-selected', isOn ? 'true' : 'false')
        const mark = document.createElement('span')
        mark.className = 'user-picker-check'
        mark.textContent = excluded ? '已在名单' : isOn ? '✓' : ''
        const label = document.createElement('span')
        label.textContent = formatUserLabel(user, { isSystemAdmin })
        row.append(mark, label)
        row.addEventListener('click', () => toggleUser(user))
        listEl.appendChild(row)
      }
      paintSummary()
    }

    async function runSearch() {
      const q = (searchInput.value || '').trim()
      setStatus('搜索中…')
      try {
        results = await searchUserDirectory(q, 40)
        setStatus('')
        renderList()
      } catch (e) {
        results = []
        renderList()
        setStatus(String(e.message || e), true)
      }
    }

    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer)
      searchTimer = setTimeout(runSearch, 220)
    })
    for (const btn of dialog.querySelectorAll('[data-picker-close]')) {
      btn.addEventListener('click', () => finish(null))
    }
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault()
      finish(null)
    })
    confirmBtn.addEventListener('click', () => {
      if (!selected.size) return
      const users = [...selected.values()]
      const payload = { userIds: users.map((u) => u.id), users }
      if (showRole) payload.role = roleSelect?.value || 'reader'
      if (showNotify) payload.notify = Boolean(notifyInput?.checked)
      finish(payload)
    })

    dialog.showModal()
    searchInput.focus()
    runSearch()
  })
}

export async function patchWorkspaceMember(workspaceId, userId, patch) {
  const res = await fetch(workspacesApiUrl(`/${workspaceId}/members/${encodeURIComponent(userId)}`), {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(workspaceMemberErrorMessage(data) || data.error || 'member_patch_failed')
  return data.membership
}

export async function removeWorkspaceMember(workspaceId, userId) {
  const res = await fetch(workspacesApiUrl(`/${workspaceId}/members/${encodeURIComponent(userId)}`), {
    method: 'DELETE',
    credentials: 'same-origin',
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.message || data.error || 'member_remove_failed')
  }
}

/** Map membership / resign API errors to readable Chinese. */
export function workspaceMemberErrorMessage(errOrData) {
  const raw =
    (errOrData && typeof errOrData === 'object'
      ? errOrData.message || errOrData.error || errOrData.code
      : errOrData) || ''
  const code = String(raw)
  if (code.includes('last_workspace_admin') || code.includes('最后一名')) {
    return (
      errOrData?.message ||
      '不能卸任或移除最后一名工作区管理员。请先指定其他管理员；若无人接任，需由他人申请「成为工作区管理员」并由系统管理员审批。'
    )
  }
  if (code.includes('not_workspace_admin')) return '只有本区工作区管理员可以卸任。'
  if (code.includes('resign_unavailable')) return '当前登录模式无法识别个人身份，不能卸任。'
  if (code.includes('AUTH_REQUIRED')) return '请先登录。'
  if (code.includes('FORBIDDEN')) return '没有权限执行该操作。'
  return String(raw || '操作失败')
}

/**
 * Step down as workspace admin.
 * @param {string} workspaceId
 * @param {'reader'|'leave'} [keepAs]
 */
export async function resignWorkspaceAdmin(workspaceId, keepAs = 'reader') {
  const res = await fetch(workspacesApiUrl(`/${workspaceId}/resign`), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keepAs }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(workspaceMemberErrorMessage(data))
  return data
}

export async function listJoinRequests(workspaceId, status = 'pending', kind = 'all') {
  const params = new URLSearchParams()
  if (status) params.set('status', status)
  if (kind && kind !== 'all') params.set('kind', kind)
  const qs = params.toString()
  const res = await fetch(workspacesApiUrl(`/${workspaceId}/join-requests${qs ? `?${qs}` : ''}`), {
    credentials: 'same-origin',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'join_requests_failed')
  return data.requests || []
}

export async function approveJoinRequest(workspaceId, requestId, role = 'reader') {
  const res = await fetch(
    workspacesApiUrl(`/${workspaceId}/join-requests/${encodeURIComponent(requestId)}/approve`),
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    },
  )
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'approve_failed')
  return data
}

export async function rejectJoinRequest(workspaceId, requestId) {
  const res = await fetch(
    workspacesApiUrl(`/${workspaceId}/join-requests/${encodeURIComponent(requestId)}/reject`),
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    },
  )
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'reject_failed')
  return data.request
}

/**
 * Primary nav「工作区管理」：仅对至少管理一个工作区的人显示（open 模式始终显示）。
 * 系统管理员若不在任何区的 adminIds，不显示该入口（平台事务走「系统设置」）。
 */
function ensureNavLabel(a, text) {
  let label = a.querySelector('.nav-label')
  if (!label) {
    const badge = a.querySelector('.nav-attention')
    a.replaceChildren()
    label = document.createElement('span')
    label.className = 'nav-label'
    label.textContent = text
    a.appendChild(label)
    if (badge) a.appendChild(badge)
    return
  }
  if (label.textContent !== text) label.textContent = text
}

export function applyAdminNavVisibility(canManageWorkspace) {
  const links = document.querySelectorAll('.nav a[href*="admin"]')
  for (const a of links) {
    a.hidden = !canManageWorkspace
    if (a.hidden) continue
    ensureNavLabel(a, '工作区管理')
  }
}

/**
 * Apply topbar / ⋯ menu visibility from /api/auth/status.
 * Hide what the current principal cannot use — no greyed dead ends.
 */
let menuVisibilityKey = ''

export function applyMenuVisibility(status) {
  const open = status?.mode === 'open'
  const signedIn = Boolean(open || status?.user)
  const sysAdmin = Boolean(open || status?.isSystemAdmin)
  const wsAdmin = Boolean(open || status?.canManageAnyWorkspace)
  const key = [
    open ? '1' : '0',
    signedIn ? '1' : '0',
    sysAdmin ? '1' : '0',
    wsAdmin ? '1' : '0',
    status?.devLoginEnabled ? '1' : '0',
  ].join(':')
  if (key === menuVisibilityKey) return
  menuVisibilityKey = key

  applyAdminNavVisibility(wsAdmin)

  for (const el of document.querySelectorAll('[data-nav="me"]')) {
    el.hidden = !signedIn
  }
  for (const el of document.querySelectorAll('[data-nav="settings"]')) {
    el.hidden = !sysAdmin
  }
  for (const el of document.querySelectorAll('[data-menu="logout"]')) {
    el.hidden = !signedIn || open
  }
  for (const el of document.querySelectorAll('[data-menu-group="dev"]')) {
    el.hidden = !(signedIn && status?.devLoginEnabled)
  }
}

/** Running totals for primary-nav badge bubbling (角标冒泡). */
let meAttentionCount = 0
let adminAttentionCount = 0
let settingsAttentionCount = 0

function setAttentionBadge(el, count, ariaLabel) {
  if (!el || el.hidden) {
    el?.querySelector?.('.nav-attention')?.remove()
    return
  }
  const n = Math.max(0, Number(count) || 0)
  let badge = el.querySelector('.nav-attention')
  if (n <= 0) {
    badge?.remove()
    return
  }
  const nextText = n > 9 ? '9+' : String(n)
  if (!badge) {
    badge = document.createElement('span')
    badge.className = 'nav-attention'
    el.appendChild(badge)
  }
  if (badge.textContent !== nextText) badge.textContent = nextText
  const nextAria = ariaLabel || `${n} 条提醒`
  if (badge.getAttribute('aria-label') !== nextAria) {
    badge.setAttribute('aria-label', nextAria)
  }
}

/** Pending count badge on「工作区管理」nav — only when > 0. */
export function setAdminNavAttention(count) {
  adminAttentionCount = Math.max(0, Number(count) || 0)
  for (const a of document.querySelectorAll('.nav a[href*="admin"]')) {
    setAttentionBadge(a, adminAttentionCount, `${adminAttentionCount} 条待审加入`)
  }
}

/** Attention on 主导航「我的」— pending + unseen approve/reject outcomes. */
export function setMeNavAttention(count) {
  meAttentionCount = Math.max(0, Number(count) || 0)
  for (const a of document.querySelectorAll('[data-nav="me"]')) {
    setAttentionBadge(a, meAttentionCount, `${meAttentionCount} 条与我有关的提醒`)
  }
}

/** Attention on 主导航「系统设置」— orphan become_admin pending. */
export function setSettingsNavAttention(count) {
  settingsAttentionCount = Math.max(0, Number(count) || 0)
  for (const a of document.querySelectorAll('[data-nav="settings"]')) {
    setAttentionBadge(a, settingsAttentionCount, `${settingsAttentionCount} 条成为管理员待审`)
  }
}

export function refreshMeNavAttentionFromStatus(status) {
  const n = Number(status?.meAttention?.total) || 0
  setMeNavAttention(n)
  return n
}

export function refreshSettingsNavAttentionFromStatus(status) {
  const sysAdmin = Boolean(status?.mode === 'open' || status?.isSystemAdmin)
  if (!sysAdmin) {
    setSettingsNavAttention(0)
    return 0
  }
  const n = Number(status?.settingsAttention?.total) || 0
  setSettingsNavAttention(n)
  return n
}

export async function refreshMeNavAttention() {
  try {
    const status = await fetchAuthStatus()
    return refreshMeNavAttentionFromStatus(status)
  } catch {
    setMeNavAttention(0)
    return 0
  }
}

export async function markMyRequestsSeen() {
  const res = await fetch(authApiUrl('/me/requests/seen'), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'mark_seen_failed')
  setMeNavAttention(Number(data.meAttention?.total) || 0)
  return data
}

/** Top-nav badge from /api/auth/status (sums all managed workspaces). */
export function refreshAdminNavAttentionFromStatus(status) {
  if (!(status?.mode === 'open' || status?.canManageAnyWorkspace)) {
    setAdminNavAttention(0)
    return 0
  }
  const n = Number(status?.adminAttention?.total) || 0
  setAdminNavAttention(n)
  return n
}

/**
 * Refresh「工作区管理」badge across all managed workspaces (not only current).
 * Prefer status when available; falls back to summing listWorkspaces().joinPendingCount.
 */
export async function refreshAdminNavAttention() {
  try {
    const status = await fetchAuthStatus().catch(() => null)
    if (status && (status.mode === 'open' || status.canManageAnyWorkspace)) {
      return refreshAdminNavAttentionFromStatus(status)
    }
    if (status && !(status.mode === 'open' || status.canManageAnyWorkspace)) {
      setAdminNavAttention(0)
      return 0
    }
    const workspaces = await listWorkspaces().catch(() => [])
    const n = workspaces.reduce(
      (sum, ws) => sum + (ws.canManageMembers ? Number(ws.joinPendingCount) || 0 : 0),
      0,
    )
    setAdminNavAttention(n)
    return n
  } catch {
    setAdminNavAttention(0)
    return 0
  }
}

function setWorkspaceSwitcherAttention(host, { currentPending = 0, pendingElsewhere = 0 } = {}) {
  if (!host) return
  const cur = Math.max(0, Number(currentPending) || 0)
  const elsewhere = Math.max(0, Number(pendingElsewhere) || 0)
  host.classList.toggle('is-attention', cur > 0)
  host.classList.toggle('is-cross-ws', elsewhere > 0 && cur === 0)

  const badge = host.querySelector('[data-ws-badge]')
  if (badge) {
    if (cur <= 0) {
      badge.hidden = true
      badge.textContent = ''
    } else {
      badge.hidden = false
      badge.textContent = cur > 9 ? '9+' : String(cur)
      badge.setAttribute('aria-label', `${cur} 条本区待审加入`)
    }
  }

  const hint = host.querySelector('[data-ws-hint]')
  if (hint) {
    if (elsewhere <= 0) {
      hint.hidden = true
      hint.textContent = ''
    } else {
      hint.hidden = false
      hint.textContent =
        cur > 0
          ? `另有 ${elsewhere} 条待审在其他工作区`
          : `${elsewhere} 条待审在其他工作区 — 在此切换`
    }
  }

  const select = host.querySelector('.workspace-select')
  if (select) {
    let title = '切换工作区'
    if (cur > 0 && elsewhere > 0) {
      title = `本区 ${cur} 条待审；另有 ${elsewhere} 条在其他工作区`
    } else if (cur > 0) {
      title = `本区 ${cur} 条待审加入申请`
    } else if (elsewhere > 0) {
      title = `${elsewhere} 条待审在其他工作区 — 在此切换`
    } else if (select.disabled) {
      title = select.dataset.currentLabel || title
    }
    select.title = title
  }
}

/** Group workspace picker (+ admin 文件|成员) into one visual block. */
function ensureSidebarChrome(sidebar) {
  if (!sidebar) return
  let chrome = sidebar.querySelector('.sidebar-chrome')
  const ws = sidebar.querySelector('[data-workspace-switcher]')
  const sw = sidebar.querySelector('.sidebar-switch')
  if (!ws && !sw) return

  if (!chrome) {
    chrome = document.createElement('div')
    chrome.className = 'sidebar-chrome'
    const anchor = ws || sw
    sidebar.insertBefore(chrome, anchor)
  }

  if (ws && ws.parentElement !== chrome) {
    chrome.insertBefore(ws, chrome.firstChild)
  }
  if (sw && sw.parentElement === sidebar) {
    chrome.appendChild(sw)
  }
}

function ensureWorkspaceSwitcherChrome(host) {
  if (!host.querySelector('.sidebar-workspace-head')) {
    const kicker = host.querySelector('.sidebar-workspace-kicker')
    const head = document.createElement('div')
    head.className = 'sidebar-workspace-head'
    if (kicker) {
      kicker.remove()
      head.appendChild(kicker)
    } else {
      head.innerHTML = `<span class="sidebar-section-label sidebar-workspace-kicker">工作区</span>`
    }
    const badge = document.createElement('span')
    badge.className = 'nav-attention sidebar-workspace-badge'
    badge.dataset.wsBadge = '1'
    badge.hidden = true
    head.appendChild(badge)
    host.insertBefore(head, host.firstChild)
  }
  if (!host.querySelector('[data-ws-hint]')) {
    const hint = document.createElement('p')
    hint.className = 'sidebar-workspace-hint'
    hint.dataset.wsHint = '1'
    hint.hidden = true
    host.appendChild(hint)
  }
}

/**
 * Collapsible upload/import task card (progress + log). Fixed dock; one active task.
 * @param {{
 *   title?: string,
 *   total?: number,
 *   host?: HTMLElement | null,
 *   collapsed?: boolean,
 * }} [opts]
 */
export function createUploadTask(opts = {}) {
  const host =
    opts.host ||
    document.getElementById('uploadTaskDock') ||
    (() => {
      const el = document.createElement('div')
      el.className = 'upload-task-dock'
      el.id = 'uploadTaskDock'
      document.body.appendChild(el)
      return el
    })()

  host.hidden = false
  host.replaceChildren()

  const card = document.createElement('div')
  card.className = 'upload-task'
  card.dataset.state = 'running'

  const head = document.createElement('div')
  head.className = 'upload-task-head'

  const toggle = document.createElement('button')
  toggle.type = 'button'
  toggle.className = 'upload-task-toggle'
  const collapsed0 = opts.collapsed !== false
  toggle.setAttribute('aria-expanded', collapsed0 ? 'false' : 'true')

  const titleEl = document.createElement('span')
  titleEl.className = 'upload-task-title'
  titleEl.textContent = opts.title || '上传任务'

  const metaEl = document.createElement('span')
  metaEl.className = 'upload-task-meta'
  metaEl.textContent = '准备中'

  const chevron = document.createElement('span')
  chevron.className = 'upload-task-chevron'
  chevron.setAttribute('aria-hidden', 'true')
  chevron.textContent = collapsed0 ? '▸' : '▾'

  toggle.append(titleEl, metaEl, chevron)

  const dismissBtn = document.createElement('button')
  dismissBtn.type = 'button'
  dismissBtn.className = 'upload-task-dismiss btn btn-ghost btn-compact'
  dismissBtn.textContent = '关闭'
  dismissBtn.hidden = true
  dismissBtn.setAttribute('aria-label', '关闭任务')

  head.append(toggle, dismissBtn)

  const track = document.createElement('div')
  track.className = 'upload-task-track'
  const fill = document.createElement('div')
  fill.className = 'upload-task-fill'
  track.appendChild(fill)

  const body = document.createElement('div')
  body.className = 'upload-task-body'
  body.hidden = collapsed0

  const detailEl = document.createElement('p')
  detailEl.className = 'upload-task-detail'
  detailEl.textContent = '等待开始…'

  const logEl = document.createElement('ul')
  logEl.className = 'upload-task-log'

  body.append(detailEl, logEl)
  card.append(head, track, body)
  host.appendChild(card)

  let total = Math.max(0, Number(opts.total) || 0)
  let done = 0
  let collapsed = collapsed0
  const logLines = []

  function setCollapsed(next) {
    collapsed = Boolean(next)
    body.hidden = collapsed
    toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
    chevron.textContent = collapsed ? '▸' : '▾'
  }

  toggle.addEventListener('click', () => setCollapsed(!collapsed))
  dismissBtn.addEventListener('click', () => {
    host.hidden = true
    host.replaceChildren()
  })

  function renderProgress() {
    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0
    fill.style.width = `${pct}%`
    if (card.dataset.state === 'running') {
      metaEl.textContent = total > 0 ? `${done}/${total}` : '进行中'
    } else if (card.dataset.state === 'error') {
      const n = Number(card.dataset.failCount) || 0
      metaEl.textContent = n > 0 ? `失败 ${n}` : '有失败'
    } else {
      metaEl.textContent = '已完成'
    }
  }

  function pushLog(line, kind = '') {
    const text = String(line || '').trim()
    if (!text) return
    logLines.push(text)
    const li = document.createElement('li')
    if (kind) li.className = `is-${kind}`
    li.textContent = text
    logEl.appendChild(li)
    logEl.scrollTop = logEl.scrollHeight
  }

  return {
    setTitle(title) {
      titleEl.textContent = title || '上传任务'
    },
    setTotal(n) {
      total = Math.max(0, Number(n) || 0)
      renderProgress()
    },
    setProgress({ done: d, total: t, detail } = {}) {
      if (t != null) total = Math.max(0, Number(t) || 0)
      if (d != null) done = Math.max(0, Number(d) || 0)
      if (detail) {
        detailEl.textContent = detail
        pushLog(detail)
      }
      renderProgress()
    },
    log(line, kind) {
      pushLog(line, kind)
      if (line) detailEl.textContent = String(line)
    },
    expand() {
      setCollapsed(false)
    },
    collapse() {
      setCollapsed(true)
    },
    complete({ summary, errors, onRetryFailures } = {}) {
      const errList = Array.isArray(errors) ? errors : []
      card.dataset.state = errList.length ? 'error' : 'done'
      card.dataset.failCount = String(errList.length)
      done = total > 0 ? total : done
      renderProgress()
      if (summary) {
        detailEl.textContent = summary
        pushLog(summary, errList.length ? 'error' : 'ok')
      }

      body.querySelector('.upload-task-failures')?.remove()
      if (errList.length) {
        const failBox = document.createElement('div')
        failBox.className = 'upload-task-failures'
        const failHead = document.createElement('p')
        failHead.className = 'upload-task-failures-head'
        failHead.textContent = `未成功 ${errList.length} 个（可单独重试）`
        const failList = document.createElement('ul')
        failList.className = 'upload-task-fail-list'
        for (const err of errList.slice(0, 40)) {
          const li = document.createElement('li')
          const name = document.createElement('div')
          name.className = 'upload-task-fail-name'
          name.textContent = err?.name || 'file'
          name.title = err?.name || ''
          const reason = document.createElement('div')
          reason.className = 'upload-task-fail-reason'
          const msg = err?.error || err?.message || String(err || '')
          reason.textContent = msg
          reason.title = msg
          li.append(name, reason)
          failList.appendChild(li)
        }
        failBox.append(failHead, failList)
        if (typeof onRetryFailures === 'function') {
          const retryBtn = document.createElement('button')
          retryBtn.type = 'button'
          retryBtn.className = 'btn btn-primary btn-compact upload-task-retry'
          retryBtn.textContent = `重试这 ${errList.length} 个`
          retryBtn.addEventListener('click', () => {
            retryBtn.disabled = true
            try {
              onRetryFailures()
            } catch {
              retryBtn.disabled = false
            }
          })
          failBox.appendChild(retryBtn)
        }
        body.insertBefore(failBox, logEl)
        setCollapsed(false)
      }
      dismissBtn.hidden = false
    },
    fail(message) {
      card.dataset.state = 'error'
      renderProgress()
      const msg = String(message || '任务失败')
      detailEl.textContent = msg
      pushLog(msg, 'error')
      setCollapsed(false)
      dismissBtn.hidden = false
    },
  }
}

/**
 * Transient status line — clears itself so it does not compete for attention.
 * Errors stay longer (and scale with length) so upload/convert messages can be read.
 */
export function flashStatus(el, text, isError = false, ms) {
  if (!el) return
  el.textContent = text || ''
  el.classList.toggle('is-error', !!isError)
  const token = String(Date.now())
  el.dataset.flashToken = token
  if (!text) return
  const len = String(text).length
  const duration =
    ms ??
    (isError
      ? Math.min(24000, Math.max(10000, 6000 + len * 60))
      : Math.min(6000, Math.max(2800, 2000 + len * 40)))
  window.setTimeout(() => {
    if (el.dataset.flashToken !== token) return
    el.textContent = ''
    el.classList.remove('is-error')
  }, duration)
}

/**
 * Workspace context control (阅读 / 工作区管理).
 * Lives in the left sidebar — not the top bar — so layout stays stable and account pages stay clean.
 * @param {{ onChange?: (workspaceId: string, workspace?: object) => void }} [opts]
 */
export function mountWorkspaceSwitcher(opts = {}) {
  // 我的 / 系统设置 are account & platform surfaces, not a single-workspace task.
  if (isAccountOrSettingsPath()) {
    document.querySelector('[data-workspace-switcher]')?.remove()
    return listWorkspaces()
      .then(() => getCurrentWorkspaceId())
      .catch(() => getCurrentWorkspaceId())
  }

  const sidebar = document.querySelector('.sidebar')
  if (!sidebar) return Promise.resolve(getCurrentWorkspaceId())

  // Drop legacy topbar switcher (avoids duplicate controls after upgrade).
  document.querySelector('.topbar [data-workspace-switcher]')?.remove()

  let host = sidebar.querySelector('[data-workspace-switcher]')
  if (!host) {
    host = document.createElement('div')
    host.className = 'sidebar-workspace'
    host.dataset.workspaceSwitcher = '1'
    host.innerHTML = `
    <div class="sidebar-workspace-head">
      <span class="sidebar-section-label sidebar-workspace-kicker">工作区</span>
      <span class="nav-attention sidebar-workspace-badge" data-ws-badge hidden></span>
    </div>
    <label class="sidebar-workspace-select-wrap">
      <span class="visually-hidden">工作区</span>
      <select class="workspace-select" aria-label="工作区">
        <option>加载中…</option>
      </select>
    </label>
    <p class="sidebar-workspace-hint" data-ws-hint hidden></p>`
    sidebar.insertBefore(host, sidebar.firstChild)
  }
  ensureWorkspaceSwitcherChrome(host)
  ensureSidebarChrome(sidebar)

  const select = host.querySelector('.workspace-select')
  if (!select.dataset.bound) {
    select.dataset.bound = '1'
    select.disabled = true
    select.addEventListener('change', () => {
      const id = setCurrentWorkspaceId(select.value)
      const ws = getCachedWorkspace(id)
      refreshAdminNavAttention().catch(() => {})
      const handler = host._onWorkspaceChange
      if (typeof handler === 'function') handler(id, ws)
    })
  }
  if (typeof opts.onChange === 'function') host._onWorkspaceChange = opts.onChange

  async function reloadOptions() {
    let workspaces = []
    try {
      workspaces = await listWorkspaces()
    } catch {
      workspaces = [{ id: DEFAULT_WORKSPACE_ID, name: '默认工作区', canRead: true }]
      cachedWorkspaces = workspaces
    }
    if (!workspaces.length) {
      workspaces = [{ id: DEFAULT_WORKSPACE_ID, name: '默认工作区', canRead: true }]
      cachedWorkspaces = workspaces
    }
    let current = getCurrentWorkspaceId()
    if (!workspaces.some((w) => w.id === current)) {
      current = workspaces[0].id
      setCurrentWorkspaceId(current)
    } else {
      setCurrentWorkspaceId(current)
    }
    select.replaceChildren()
    let pendingElsewhere = 0
    let currentPending = 0
    let currentLabel = workspaces[0]?.name || '工作区'
    for (const ws of workspaces) {
      const opt = document.createElement('option')
      opt.value = ws.id
      const locked = ws.canRead === false
      const pending = ws.canManageMembers ? Number(ws.joinPendingCount) || 0 : 0
      if (pending && ws.id !== current) pendingElsewhere += pending
      if (pending && ws.id === current) currentPending = pending
      let label = ws.name
      if (locked) label += '（无权限）'
      if (pending > 0) label += `（待审 ${pending > 9 ? '9+' : pending}）`
      opt.textContent = label
      if (ws.id === current) {
        opt.selected = true
        currentLabel = ws.name
      }
      select.appendChild(opt)
    }
    select.dataset.currentLabel = currentLabel
    const multi = workspaces.length > 1
    const anyLocked = workspaces.some((w) => w.canRead === false)
    const anyPending = workspaces.some(
      (ws) => ws.canManageMembers && (Number(ws.joinPendingCount) || 0) > 0,
    )
    host.classList.toggle('is-solo', !multi && !anyLocked && !anyPending)
    select.disabled = !multi && !anyLocked
    setWorkspaceSwitcherAttention(host, { currentPending, pendingElsewhere })
    refreshAdminNavAttention().catch(() => {})
    return current
  }

  host._reloadOptions = reloadOptions
  return reloadOptions()
}

/** Refresh sidebar workspace list after platform mutations (e.g. create workspace). */
export function refreshWorkspaceSwitcher() {
  const host = document.querySelector('[data-workspace-switcher]')
  if (host?._reloadOptions) return host._reloadOptions()
  return mountWorkspaceSwitcher()
}

/**
 * @returns {Promise<{ mode: string, authenticated: boolean, user?: object|null, bridgeConfigured?: boolean, devLoginEnabled?: boolean }>}
 */
export async function fetchAuthStatus() {
  const res = await fetch(authApiUrl('/status'), { credentials: 'same-origin' })
  if (!res.ok) throw new Error('auth_status_failed')
  return res.json()
}

/** Dev-only personas when AUTH_DEV_LOGIN=1. Workspace roles granted in settings UI. */
export const DEV_LOGIN_ROLES = [
  { id: 'admin', label: '系统管理员' },
  { id: 'a', label: '测试用户 A' },
  { id: 'b', label: '测试用户 B' },
  { id: 'c', label: '测试用户 C' },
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

/** Thrown when an API / content request returns 401 AUTH_REQUIRED. */
export class AuthRequiredError extends Error {
  constructor(message = 'AUTH_REQUIRED') {
    super(message)
    this.name = 'AuthRequiredError'
    this.code = 'AUTH_REQUIRED'
  }
}

/** Detect session expiry / login required from Error, Response, or opaque PDF.js messages. */
export function isAuthRequiredError(err) {
  if (!err) return false
  if (err instanceof AuthRequiredError || err.name === 'AuthRequiredError') return true
  if (err.code === 'AUTH_REQUIRED') return true
  if (typeof err.status === 'number' && err.status === 401) return true
  const msg = String(err.message || err)
  if (msg === 'AUTH_REQUIRED' || msg.includes('AUTH_REQUIRED')) return true
  if (/Unexpected server response \(401\)/i.test(msg)) return true
  if (/\b401\b/.test(msg) && /unauthorized|auth|login|server response/i.test(msg)) return true
  return false
}

let authRedirectScheduled = false

/**
 * Send the user to /login, preserving the current URL for post-login return.
 * @param {{ reason?: string }} [opts]
 */
export function redirectToLogin(opts = {}) {
  if (authRedirectScheduled) return
  if (/\/login(\.html)?\/?$/.test(location.pathname)) return
  authRedirectScheduled = true
  const returnTo = location.pathname + location.search + location.hash
  const q = new URLSearchParams()
  q.set('redirect', returnTo)
  q.set('auth_error', opts.reason || 'session_expired')
  location.replace(href(`/login?${q.toString()}`))
}

/**
 * If `err` is an auth failure, redirect to login and return true.
 * Call from catch blocks so raw 401 / AUTH_REQUIRED never surfaces as UI text.
 * @returns {boolean}
 */
export function handleAuthRequired(err) {
  if (!isAuthRequiredError(err)) return false
  redirectToLogin({ reason: 'session_expired' })
  return true
}

/**
 * Parse JSON body; throw AuthRequiredError on 401 / AUTH_REQUIRED.
 * @param {Response} res
 */
export async function readApiJson(res) {
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 || data?.error === 'AUTH_REQUIRED') {
    throw new AuthRequiredError()
  }
  return data
}

/** Redirect to login on AUTH_REQUIRED; no-op in open mode. */
export async function ensureAuthenticated() {
  const status = await fetchAuthStatus()
  if (status.mode === 'open' || status.authenticated) return status
  redirectToLogin({ reason: 'AUTH_REQUIRED' })
  return status
}

export function href(path) {
  const p = publicPrefix()
  if (!path.startsWith('/')) path = `/${path}`
  return `${p}${path}` || '/'
}

function isAccountOrSettingsPath(path = location.pathname) {
  return /\/(me|me\.html|settings|settings\.html)\/?$/.test(String(path || '').split('?')[0])
}

export function formatSize(n) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export const FOLDER_IMPORT = {
  maxFiles: 200,
  maxTotalBytes: 500 * 1024 * 1024,
  maxDepth: 8,
  batchSize: 20,
}

export function supportsDirectoryUpload() {
  const input = document.createElement('input')
  input.type = 'file'
  return 'webkitdirectory' in input || 'directory' in input
}

/** Accept PDF / DOCX / XLSX (extension first, same as server classifyUpload). */
export function isUploadableOfficeFile(file) {
  const name = String(file?.name || '').toLowerCase()
  if (name.endsWith('.pdf') || name.endsWith('.docx') || name.endsWith('.xlsx')) return true
  // Already a clear modern extension? Never fall through to MIME-only accept of other names.
  if (/\.(docx?|xlsx?|pdf)$/i.test(name)) return false
  const mime = String(file?.type || '').toLowerCase()
  return (
    mime === 'application/pdf' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  )
}

/**
 * Legacy .doc / .xls — not stored as-is; confirm sheet offers 转为 PDF only.
 * Modern .docx / .xlsx win even if the browser stamps a stale OLE MIME.
 */
export function isLegacyOfficeFile(file) {
  const name = String(file?.name || '').toLowerCase()
  if (name.endsWith('.pdf') || name.endsWith('.docx') || name.endsWith('.xlsx')) return false
  if (name.endsWith('.doc') || name.endsWith('.xls')) return true
  if (/\.(docx?|xlsx?|pdf)$/i.test(name)) return false
  const mime = String(file?.type || '').toLowerCase()
  return mime === 'application/msword' || mime === 'application/vnd.ms-excel'
}

/** Legacy files that can be imported only via server PDF conversion. */
export function isPdfOnlyConvertibleFile(file) {
  return isLegacyOfficeFile(file)
}

/**
 * Expand a drag-drop DataTransfer into File[] (including directory trees).
 * Falls back to `dataTransfer.files` when entry APIs are unavailable.
 * @param {DataTransfer | null | undefined} dataTransfer
 * @returns {Promise<File[]>}
 */
export async function collectFilesFromDataTransfer(dataTransfer) {
  if (!dataTransfer) return []
  const items = dataTransfer.items
  if (items && items.length) {
    /** @type {Array<FileSystemEntry | File>} */
    const roots = []
    let sawEntryApi = false
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]
      if (!item || item.kind !== 'file') continue
      const entry =
        typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null
      if (entry) {
        sawEntryApi = true
        roots.push(entry)
      } else {
        const file = typeof item.getAsFile === 'function' ? item.getAsFile() : null
        if (file) roots.push(file)
      }
    }
    if (sawEntryApi || roots.length) {
      /** @type {File[]} */
      const out = []
      for (const root of roots) {
        if (root instanceof File) {
          out.push(root)
          continue
        }
        await readFileSystemEntry(root, '', out)
      }
      if (out.length) return out
    }
  }
  return [...(dataTransfer.files || [])]
}

/**
 * @param {FileSystemEntry} entry
 * @param {string} pathPrefix parent path without trailing slash
 * @param {File[]} out
 */
async function readFileSystemEntry(entry, pathPrefix, out) {
  if (!entry) return
  const entryName = String(entry.name || '')
  if (isIgnoredUploadPath(entryName)) return
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => {
      entry.file(resolve, reject)
    })
    const rel = pathPrefix ? `${pathPrefix}/${file.name}` : file.name
    if (isIgnoredUploadPath(rel)) return
    try {
      Object.defineProperty(file, 'webkitRelativePath', {
        configurable: true,
        value: rel,
      })
    } catch {
      /* some browsers freeze the property; analyze still has file.name */
    }
    out.push(file)
    return
  }
  if (!entry.isDirectory) return
  const dirPath = pathPrefix ? `${pathPrefix}/${entry.name}` : entry.name
  if (isIgnoredUploadPath(dirPath)) return
  const reader = entry.createReader()
  for (;;) {
    const batch = await new Promise((resolve, reject) => {
      reader.readEntries(resolve, reject)
    })
    if (!batch.length) break
    for (const child of batch) {
      await readFileSystemEntry(child, dirPath, out)
    }
  }
}

/** Mirror server `sanitizeDisplayName` for folder segment checks before create. */
export function sanitizeFolderName(input) {
  let name = String(input || '')
    .replace(/[/\\]/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
  if (name === '.' || name === '..') name = ''
  if (name.length > 200) name = name.slice(0, 200).trim()
  return name
}

export function fileRelativePath(file) {
  const raw = String(file?.webkitRelativePath || '').trim()
  if (raw) return raw.replace(/\\/g, '/')
  return String(file?.name || '').replace(/\\/g, '/')
}

/**
 * Silently ignore OS junk / hidden paths (macOS `._*`, `.DS_Store`, `__MACOSX`, etc.).
 * @param {string} rel
 */
export function isIgnoredUploadPath(rel) {
  const parts = String(rel || '')
    .replace(/\\/g, '/')
    .split('/')
    .filter(Boolean)
  if (!parts.length) return true
  return parts.some(
    (p) => p.startsWith('.') || p === '__MACOSX' || /^Thumbs\.db$/i.test(p) || /^desktop\.ini$/i.test(p),
  )
}

/**
 * @param {string} rel
 * @returns {{ segments: string[], baseName: string, depth: number } | { error: string }}
 */
export function splitRelativePath(rel) {
  const normalized = String(rel || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/')
  if (!normalized || normalized.includes('\0')) return { error: 'invalid_path' }
  if (/^[a-zA-Z]:/.test(normalized)) return { error: 'invalid_path' }
  const parts = normalized.split('/').filter(Boolean)
  if (parts.length === 0) return { error: 'invalid_path' }
  if (parts.some((p) => p === '.' || p === '..')) return { error: 'invalid_path' }
  const baseName = sanitizeFolderName(parts[parts.length - 1])
  if (!baseName) return { error: 'invalid_path' }
  const segments = []
  for (const part of parts.slice(0, -1)) {
    const name = sanitizeFolderName(part)
    if (!name) return { error: 'invalid_path' }
    segments.push(name)
  }
  return { segments, baseName, depth: segments.length }
}

/**
 * Classify a FileList as flat multi-file or tree (folder) import.
 * @param {FileList | File[] | null | undefined} fileList
 */
export function analyzeUploadSelection(fileList) {
  const files = [...(fileList || [])]
  /** @type {Array<{ name: string, reason: string, rel: string }>} */
  const skipped = []
  /** @type {Array<{ file: File, segments: string[], baseName: string, depth: number, rel: string }>} */
  const items = []
  let treeMode = false

  for (const file of files) {
    const relRaw = fileRelativePath(file)
    if (isIgnoredUploadPath(relRaw) || isIgnoredUploadPath(file?.name || '')) continue
    if (relRaw.includes('/')) treeMode = true
  }

  for (const file of files) {
    const relRaw = fileRelativePath(file)
    // Drop macOS AppleDouble / .DS_Store / __MACOSX without listing as skipped.
    if (isIgnoredUploadPath(relRaw) || isIgnoredUploadPath(file?.name || '')) continue
    const hasDirs = relRaw.includes('/')
    const pdfOnly = isPdfOnlyConvertibleFile(file)
    // Extension / modern formats first — never let stale OLE MIME win over .xlsx/.docx.
    if (isUploadableOfficeFile(file) || pdfOnly) {
      /* keep — .doc/.xls import as PDF-only rows */
    } else {
      skipped.push({ name: file.name || relRaw, reason: 'unsupported_type', rel: relRaw })
      continue
    }
    const split = splitRelativePath(hasDirs || treeMode ? relRaw : file.name || relRaw)
    if ('error' in split) {
      skipped.push({ name: file.name || relRaw, reason: split.error, rel: relRaw })
      continue
    }
    const segments = hasDirs ? split.segments : []
    items.push({
      file,
      segments,
      baseName: split.baseName,
      depth: segments.length,
      rel: segments.length ? `${segments.join('/')}/${split.baseName}` : split.baseName,
      pdfOnly,
    })
  }

  const totalBytes = items.reduce((sum, p) => sum + (Number(p.file.size) || 0), 0)
  const maxDepth = items.reduce((m, p) => Math.max(m, p.depth), 0)
  /** @type {string[]} */
  const folderPaths = []
  const pathSet = new Set()
  for (const p of items) {
    for (let i = 1; i <= p.segments.length; i += 1) {
      const key = p.segments.slice(0, i).join('/')
      if (!pathSet.has(key)) {
        pathSet.add(key)
        folderPaths.push(key)
      }
    }
  }
  folderPaths.sort((a, b) => {
    const da = a.split('/').length
    const db = b.split('/').length
    return da - db || a.localeCompare(b, 'zh')
  })
  const roots = [...new Set(items.map((p) => p.segments[0]).filter(Boolean))]

  /** @type {string[]} */
  const limitErrors = []
  if (items.length === 0) limitErrors.push('no_files')
  if (treeMode) {
    if (items.length > FOLDER_IMPORT.maxFiles) limitErrors.push('too_many_files')
    if (totalBytes > FOLDER_IMPORT.maxTotalBytes) limitErrors.push('too_large')
    if (maxDepth > FOLDER_IMPORT.maxDepth) limitErrors.push('too_deep')
  } else if (items.length > FOLDER_IMPORT.batchSize) {
    limitErrors.push('too_many_flat')
  }

  return {
    mode: treeMode ? 'tree' : 'flat',
    items,
    skipped,
    totalBytes,
    maxDepth,
    folderPaths,
    roots,
    limitErrors,
  }
}

/**
 * @param {string} code
 * @param {ReturnType<typeof analyzeUploadSelection> | null} [analysis]
 */
export function folderImportLimitMessage(code, analysis = null) {
  switch (code) {
    case 'no_files': {
      const skipped = analysis?.skipped || []
      if (!skipped.length) {
        return '没有可上传的 PDF / DOCX / XLSX；若拖入的是文件夹，请改用「选择文件夹」'
      }
      const legacy = skipped.filter((s) => s.reason === 'legacy_format').length
      const other = skipped.length - legacy
      if (legacy && !other) {
        return `没有可导入的文件（旧格式请使用「转为 PDF」）`
      }
      if (legacy && other) {
        return `没有可导入的文件（已跳过 ${legacy} 个旧格式提示项、${other} 个其它类型）`
      }
      return `没有可上传的 PDF / DOCX / XLSX（已跳过 ${other} 个其它类型）`
    }
    case 'too_many_files':
      return `文件夹导入单次最多 ${FOLDER_IMPORT.maxFiles} 个文件`
    case 'too_large':
      return `文件夹导入总大小不能超过 ${formatSize(FOLDER_IMPORT.maxTotalBytes)}`
    case 'too_deep':
      return `目录深度不能超过 ${FOLDER_IMPORT.maxDepth} 层`
    case 'too_many_flat':
      return `单次最多上传 ${FOLDER_IMPORT.batchSize} 个文件；如需更多请选择文件夹导入`
    default:
      return '无法开始上传'
  }
}

/**
 * Create missing folders along relative paths (reuse same-name siblings), then
 * batch-upload documents. Best-effort: partial success is kept.
 * @param {ReturnType<typeof analyzeUploadSelection>} analysis
 * @param {{
 *   parentFolderId?: string | null,
 *   existingFolders?: object[],
 *   workspaceId?: string,
 *   onProgress?: (info: { phase: string, done?: number, total?: number, path?: string }) => void,
 * }} [opts]
 */
export async function importFolderTree(analysis, opts = {}) {
  const parentFolderId =
    opts.parentFolderId === undefined ? null : opts.parentFolderId
  /** @type {object[]} */
  const folders = [...(opts.existingFolders || [])]
  const onProgress = opts.onProgress
  /** @type {Map<string, string>} */
  const pathToId = new Map()

  function findChild(parentId, name) {
    return folders.find(
      (f) =>
        (f.parentId ?? null) === (parentId ?? null) &&
        f.name === name &&
        !f.deletedAt,
    )
  }

  async function ensurePath(segments) {
    let parentId = parentFolderId
    const acc = []
    for (const name of segments) {
      acc.push(name)
      const key = acc.join('/')
      if (pathToId.has(key)) {
        parentId = pathToId.get(key)
        continue
      }
      const existing = findChild(parentId, name)
      if (existing) {
        pathToId.set(key, existing.id)
        parentId = existing.id
        continue
      }
      onProgress?.({ phase: 'mkdir', path: key })
      const created = await createFolder({
        name,
        parentId,
        workspaceId: opts.workspaceId,
      })
      folders.push(created)
      pathToId.set(key, created.id)
      parentId = created.id
    }
    return parentId
  }

  for (const path of analysis.folderPaths) {
    await ensurePath(path.split('/').filter(Boolean))
  }

  const importRootIds = analysis.roots
    .map((root) => pathToId.get(root))
    .filter(Boolean)

  /** @type {Map<string, File[]>} */
  const groups = new Map()
  for (const item of analysis.items) {
    const folderId =
      item.segments.length > 0
        ? pathToId.get(item.segments.join('/')) ?? null
        : parentFolderId
    const key = folderId == null ? '' : String(folderId)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item.file)
  }

  /** @type {object[]} */
  const saved = []
  /** @type {Array<{ name: string, error: string }>} */
  const failed = []
  let done = 0
  const total = analysis.items.length

  for (const [key, fileList] of groups) {
    const folderId = key === '' ? null : key
    for (let i = 0; i < fileList.length; i += FOLDER_IMPORT.batchSize) {
      const batch = fileList.slice(i, i + FOLDER_IMPORT.batchSize)
      onProgress?.({ phase: 'upload', done, total })
      try {
        const result = await uploadPdfs(batch, {
          folderId,
          workspaceId: opts.workspaceId,
        })
        saved.push(...(result.files || []))
        for (const err of result.errors || []) {
          const name = err.name || 'file'
          failed.push({
            name,
            error: err.error || 'upload_failed',
            file: batch.find((f) => f.name === name || f.webkitRelativePath?.endsWith(name)) || null,
          })
        }
      } catch (e) {
        const msg = String(e?.message || e || 'upload_failed')
        for (const f of batch) {
          failed.push({ name: f.name, error: msg, file: f })
        }
      }
      done += batch.length
      onProgress?.({ phase: 'upload', done, total })
    }
  }

  return {
    saved,
    failed,
    skipped: analysis.skipped,
    importRootIds,
    folders,
    pathToId: Object.fromEntries(pathToId),
  }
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
  const res = await fetch(apiUrl(qs ? `?${qs}` : ''), { credentials: 'same-origin' })
  const data = await readApiJson(res)
  if (!res.ok) throw new Error(data.error || 'list_failed')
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
  const res = await fetch(foldersApiUrl(qs ? `?${qs}` : ''), { credentials: 'same-origin' })
  const data = await readApiJson(res)
  if (!res.ok) throw new Error(data.error || 'folders_list_failed')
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
    throw new Error(data.message || data.error || 'folder_delete_failed')
  }
}

const FOLDER_ERROR_ZH = {
  folder_not_empty: '目录内仍有内容，无法彻底删除；请先将整棵目录移入回收站。',
  not_in_trash: '请先将目录移入回收站后再彻底删除。',
  folder_in_trash: '该目录已在回收站中。',
  invalid_parent: '不能移动到自身或其子目录下。',
  parent_not_found: '目标父目录不存在。',
  folder_not_found: '目录不存在或已删除。',
  workspace_mismatch: '不能跨工作区移动目录。',
  invalid_name: '目录名称无效。',
  patch_failed: '更新目录失败。',
  folder_delete_failed: '删除目录失败。',
}

export function folderErrorMessage(err) {
  const raw = String(err?.message || err || '').trim()
  const key = raw.toLowerCase().replace(/\s+/g, '_')
  return FOLDER_ERROR_ZH[key] || raw || '操作失败'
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
  const res = await fetch(apiUrl(`/${id}`), { credentials: 'same-origin' })
  const data = await readApiJson(res)
  if (!res.ok) throw new Error(data.error || 'get_failed')
  return data.file
}

/**
 * SPA pages stay open after the cookie expires. Cheap gate before opaque loaders (PDF.js).
 * Content 401s are still mapped via isAuthRequiredError as a backstop.
 */
async function assertSessionAlive() {
  try {
    const status = await fetchAuthStatus()
    if (status.mode === 'open' || status.authenticated) return
    throw new AuthRequiredError()
  } catch (e) {
    if (isAuthRequiredError(e)) throw e
    // Auth status unreachable — let the content request surface the real failure.
  }
}

/** Humanize upload / classify error codes from POST /api/files. */
export function uploadErrorMessage(code) {
  switch (String(code || '')) {
    case 'legacy_format':
      return '旧格式请使用「转为 PDF」入库（不支持存原件）'
    case 'unsupported_type':
      return '仅支持 PDF / DOCX / XLSX；旧版 .doc / .xls 请转为 PDF'
    case 'pdf_only':
      return '仅支持 PDF / DOCX / XLSX；旧版 .doc / .xls 请转为 PDF'
    case 'not_docx':
    case 'not_convertible':
      return '无法转换为 PDF'
    case 'legacy_parse_failed':
      return '该旧版文件无法解析，请另存为 .docx / .xlsx 后再上传'
    case 'convert_failed':
      return '转为 PDF 失败'
    case 'file_required':
      return '请先选择文件'
    case 'folder_not_found':
      return '目标目录不存在'
    case 'folder_in_trash':
      return '目标目录在回收站中'
    case 'workspace_mismatch':
      return '工作区不匹配'
    default:
      return code ? String(code) : 'upload_failed'
  }
}

function formatUploadFailure(data) {
  const errs = Array.isArray(data?.errors) ? data.errors : []
  if (errs.length === 1) {
    const one = errs[0]
    const msg = uploadErrorMessage(one.error)
    return one.name ? `${one.name}：${msg}` : msg
  }
  if (errs.length > 1) {
    return `上传失败（${errs.length} 个）：${uploadErrorMessage(errs[0].error)}`
  }
  return uploadErrorMessage(data?.error || 'upload_failed')
}

/**
 * Upload one or many allowed documents (PDF / DOCX / XLSX).
 * @returns {Promise<{ files: object[], errors: { name: string, error: string }[] }>}
 */
export async function uploadPdfs(files, opts = {}) {
  const list = Array.from(files || [])
  if (list.length === 0) throw new Error('file_required')
  const body = new FormData()
  for (const file of list) body.append('files', file)
  if (opts.folderId) body.append('folderId', opts.folderId)
  body.append('workspaceId', opts.workspaceId || getCurrentWorkspaceId())
  const res = await fetch(apiUrl(''), { method: 'POST', body })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(formatUploadFailure(data))
  return {
    files: data.files || (data.file ? [data.file] : []),
    errors: Array.isArray(data.errors) ? data.errors : [],
  }
}

/** @deprecated prefer uploadPdfs */
export async function uploadPdf(file) {
  const { files } = await uploadPdfs([file])
  return files[0]
}

/**
 * Convert DOC/DOCX/XLS/XLSX on the server and store the resulting PDF only.
 * @returns {Promise<object>} saved file record
 */
export async function convertDocxUpload(file, opts = {}) {
  if (!file) throw new Error('file_required')
  const body = new FormData()
  body.append('file', file)
  if (opts.folderId) body.append('folderId', opts.folderId)
  body.append('workspaceId', opts.workspaceId || getCurrentWorkspaceId())
  const res = await fetch(apiUrl('/convert-to-pdf'), { method: 'POST', body })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.message || uploadErrorMessage(data.error) || 'convert_failed')
  }
  return data.file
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

/** Bootstrap Icons (vendored woff2 in public/assets/fonts). */
export function bi(name, extraClass = '') {
  const extra = extraClass ? ` ${extraClass}` : ''
  return `<i class="bi bi-${name}${extra}" aria-hidden="true"></i>`
}

export const FOLDER_ICO = bi('folder-fill', 'tree-glyph folder-ico')
export const FILE_ICO = bi('file-earmark-pdf-fill', 'tree-glyph file-ico file-ico-pdf')
export const FILE_ICO_PDF = FILE_ICO
export const FILE_ICO_DOCX = bi('file-earmark-word-fill', 'tree-glyph file-ico file-ico-docx')
export const FILE_ICO_XLSX = bi('file-earmark-excel-fill', 'tree-glyph file-ico file-ico-xlsx')
export const PLUS_ICO = bi('plus-lg', 'ui-ico')
export const REFRESH_ICO = bi('arrow-clockwise', 'ui-ico')
export const THREE_DOTS_ICO = bi('three-dots', 'ui-ico')

/** macOS Preview–style magnifier glyphs (stroke icons). */
function zoomGlassSvg(inner) {
  return `<svg class="ui-ico zoom-glass-ico" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" xmlns="http://www.w3.org/2000/svg">
  <circle cx="7" cy="7" r="4.25" stroke="currentColor" stroke-width="1.4"/>
  <path d="M10.2 10.2L13.25 13.25" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
  ${inner}
</svg>`
}

export const ZOOM_OUT_ICO = zoomGlassSvg(
  `<path d="M5.1 7h3.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>`,
)
/** Middle control: suitable / reading width (Preview “1” glyph). */
export const ZOOM_FIT_ICO = zoomGlassSvg(
  `<text x="7" y="9.15" text-anchor="middle" fill="currentColor" font-size="6.2" font-family="system-ui, -apple-system, sans-serif" font-weight="600">1</text>`,
)
export const ZOOM_IN_ICO = zoomGlassSvg(
  `<path d="M5.1 7h3.8M7 5.1v3.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>`,
)

/** @returns {'pdf' | 'docx' | 'xlsx' | 'unknown'} */
export function filePreviewKind(fileOrName) {
  const name = String(
    typeof fileOrName === 'string'
      ? fileOrName
      : fileOrName?.originalName || fileOrName?.name || '',
  ).toLowerCase()
  const mime = String(
    typeof fileOrName === 'object' && fileOrName ? fileOrName.mimeType || '' : '',
  ).toLowerCase()
  if (name.endsWith('.pdf') || mime === 'application/pdf') return 'pdf'
  if (
    name.endsWith('.docx') ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx'
  }
  if (
    name.endsWith('.xlsx') ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    return 'xlsx'
  }
  return 'unknown'
}

export function fileTypeIcon(fileOrName) {
  const name = String(
    typeof fileOrName === 'string'
      ? fileOrName
      : fileOrName?.originalName || fileOrName?.name || '',
  ).toLowerCase()
  // Icon by source extension — .doc/.xls are not preview kinds but still Word/Excel.
  if (name.endsWith('.doc') || name.endsWith('.docx')) return FILE_ICO_DOCX
  if (name.endsWith('.xls') || name.endsWith('.xlsx')) return FILE_ICO_XLSX
  if (name.endsWith('.pdf')) return FILE_ICO_PDF
  switch (filePreviewKind(fileOrName)) {
    case 'docx':
      return FILE_ICO_DOCX
    case 'xlsx':
      return FILE_ICO_XLSX
    case 'pdf':
    default:
      return FILE_ICO_PDF
  }
}

export function treeTwistMarkup(isOpen) {
  return bi(isOpen ? 'chevron-down' : 'chevron-right', 'tree-twist-ico')
}

const TREE_EXPANDED_KEY = 'waxfolio.treeExpanded'

/**
 * File-tree expand state: default collapsed; remembers open ids per page+workspace.
 * @param {{ page: 'reader' | 'admin', workspaceId?: string }} opts
 */
export function createTreeExpansionState(opts) {
  const page = opts.page === 'admin' ? 'admin' : 'reader'
  let workspaceId = String(opts.workspaceId || getCurrentWorkspaceId() || DEFAULT_WORKSPACE_ID)
  /** @type {Set<string>} */
  let expanded = new Set()

  function storageKey(wsId = workspaceId) {
    return `${TREE_EXPANDED_KEY}.${page}.${wsId}`
  }

  function load() {
    expanded = new Set()
    try {
      const raw = localStorage.getItem(storageKey())
      if (!raw) return
      const ids = JSON.parse(raw)
      if (!Array.isArray(ids)) return
      for (const id of ids) {
        const s = String(id || '').trim()
        if (s) expanded.add(s)
      }
    } catch {
      /* ignore */
    }
  }

  function save() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify([...expanded]))
    } catch {
      /* ignore */
    }
  }

  load()

  return {
    /** @param {string} [wsId] */
    setWorkspace(wsId) {
      workspaceId = String(wsId || getCurrentWorkspaceId() || DEFAULT_WORKSPACE_ID)
      load()
    },
    /** @param {string} id */
    isOpen(id) {
      return expanded.has(String(id))
    },
    /** @param {string} id */
    toggle(id) {
      const key = String(id)
      if (expanded.has(key)) expanded.delete(key)
      else expanded.add(key)
      save()
    },
    /** @param {string} id */
    ensureOpen(id) {
      const key = String(id)
      if (expanded.has(key)) return
      expanded.add(key)
      save()
    },
    /** @param {Iterable<string>} ids */
    ensureOpenMany(ids) {
      let changed = false
      for (const id of ids) {
        const key = String(id || '').trim()
        if (!key || expanded.has(key)) continue
        expanded.add(key)
        changed = true
      }
      if (changed) save()
    },
  }
}

const SIDEBAR_W_KEY = 'waxfolio.sidebarWidth'
export const SIDEBAR_W_DEFAULT = 260
export const SIDEBAR_W_MIN = 220
export const SIDEBAR_W_MAX = 400

function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function clampSidebarWidth(px) {
  const n = Math.round(Number(px))
  if (!Number.isFinite(n)) return SIDEBAR_W_DEFAULT
  return Math.min(SIDEBAR_W_MAX, Math.max(SIDEBAR_W_MIN, n))
}

/** Apply sidebar width via CSS var (clamped). */
export function applySidebarWidth(px) {
  const w = clampSidebarWidth(px)
  document.documentElement.style.setProperty('--sidebar-w', `${w}px`)
  return w
}

/** Pause before marquee so the start of the name can be read. */
const NAME_SCROLL_HOLD_MS = 900

function stopOverflowNameScroll(nameEl) {
  if (!nameEl) return
  if (nameEl._nameScrollTimer != null) {
    clearTimeout(nameEl._nameScrollTimer)
    nameEl._nameScrollTimer = null
  }
  nameEl.classList.remove('is-scrolling')
  const anim = nameEl._nameScrollAnim
  if (anim) {
    try {
      anim.cancel()
    } catch {
      /* ignore */
    }
    nameEl._nameScrollAnim = null
  }
  const textEl = nameEl.querySelector(':scope > .file-name-text')
  if (textEl) {
    textEl.style.removeProperty('max-width')
    textEl.style.removeProperty('transform')
  }
}

function measureNameOverflow(nameEl, textEl) {
  const visible = nameEl.clientWidth
  if (visible <= 0) return 0
  // Parent clips the label; temporarily uncap the inner span to read full text width.
  const prevMax = textEl.style.maxWidth
  textEl.style.maxWidth = 'none'
  const full = textEl.scrollWidth
  textEl.style.maxWidth = prevMax
  return full - visible
}

function startOverflowNameScroll(nameEl) {
  if (!nameEl || prefersReducedMotion()) return
  const textEl = nameEl.querySelector(':scope > .file-name-text')
  if (!textEl) return
  stopOverflowNameScroll(nameEl)
  const overflow = measureNameOverflow(nameEl, textEl)
  if (overflow <= 2) return
  const durMs = Math.round(Math.min(14, Math.max(6, overflow / 40)) * 1000)
  // Hold on the leading text first; leave cancels via stopOverflowNameScroll.
  nameEl._nameScrollTimer = setTimeout(() => {
    nameEl._nameScrollTimer = null
    if (!nameEl.isConnected || prefersReducedMotion()) return
    nameEl.classList.add('is-scrolling')
    // WAAPI avoids flaky CSS-var keyframes.
    try {
      nameEl._nameScrollAnim = textEl.animate(
        [{ transform: 'translateX(0)' }, { transform: `translateX(${-overflow}px)` }],
        { duration: durMs, easing: 'linear', fill: 'forwards' },
      )
    } catch {
      nameEl.classList.remove('is-scrolling')
    }
  }, NAME_SCROLL_HOLD_MS)
}

/**
 * Paint a tree `.file-name` with overflow ellipsis + hover marquee.
 * @param {HTMLElement} nameEl
 * @param {string} name
 * @param {{ title?: string, host?: HTMLElement }} [opts]
 */
export function setTreeLabelName(nameEl, name, opts = {}) {
  if (!nameEl) return
  const text = String(name ?? '')
  let textEl = nameEl.querySelector(':scope > .file-name-text')
  if (!textEl) {
    textEl = document.createElement('span')
    textEl.className = 'file-name-text'
    nameEl.replaceChildren(textEl)
  }
  textEl.textContent = text
  stopOverflowNameScroll(nameEl)

  const host = opts.host || nameEl.closest('button') || nameEl
  host.title = opts.title != null ? String(opts.title) : text

  if (!host.dataset.nameScrollBound) {
    host.dataset.nameScrollBound = '1'
    host.addEventListener('mouseenter', () => startOverflowNameScroll(nameEl))
    host.addEventListener('mouseleave', () => stopOverflowNameScroll(nameEl))
  }
}

/**
 * Drag handle on the sidebar's right edge; persists width in localStorage.
 * @param {HTMLElement | null} sidebarEl
 */
export function initSidebarResize(sidebarEl) {
  if (!sidebarEl || sidebarEl.dataset.resizeReady === '1') return
  sidebarEl.dataset.resizeReady = '1'

  try {
    const stored = localStorage.getItem(SIDEBAR_W_KEY)
    if (stored != null && stored !== '') applySidebarWidth(stored)
  } catch {
    /* ignore */
  }

  const handle = document.createElement('div')
  handle.className = 'sidebar-resizer'
  handle.title = '拖动调整宽度（双击复位）'
  handle.setAttribute('role', 'separator')
  handle.setAttribute('aria-orientation', 'vertical')
  handle.setAttribute('aria-label', '调整侧栏宽度')
  sidebarEl.appendChild(handle)

  const persist = (w) => {
    try {
      localStorage.setItem(SIDEBAR_W_KEY, String(w))
    } catch {
      /* ignore */
    }
  }

  handle.addEventListener('dblclick', (e) => {
    e.preventDefault()
    persist(applySidebarWidth(SIDEBAR_W_DEFAULT))
  })

  handle.addEventListener('pointerdown', (e) => {
    if (e.button != null && e.button !== 0) return
    e.preventDefault()
    const startX = e.clientX
    const startW =
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sidebar-w')) ||
      SIDEBAR_W_DEFAULT
    const pointerId = e.pointerId
    handle.setPointerCapture?.(pointerId)
    document.body.classList.add('is-sidebar-resizing')

    const onMove = (ev) => {
      applySidebarWidth(startW + (ev.clientX - startX))
    }
    const onUp = (ev) => {
      handle.releasePointerCapture?.(pointerId)
      document.body.classList.remove('is-sidebar-resizing')
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      const finalW =
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sidebar-w')) ||
        SIDEBAR_W_DEFAULT
      persist(clampSidebarWidth(finalW))
      void ev
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  })
}

/**
 * Styled confirm dialog (native `<dialog class="sheet">`).
 * @param {{
 *   title?: string,
 *   lead?: string,
 *   hint?: string,
 *   confirmLabel?: string,
 *   cancelLabel?: string,
 *   danger?: boolean,
 *   highlights?: Array<{ label: string, value: string, kind?: 'file' | 'folder' | 'text' }>,
 * }} [opts]
 * @returns {Promise<boolean>}
 */
export function openConfirmSheet(opts = {}) {
  const title = opts.title || '请确认'
  const confirmLabel = opts.confirmLabel || '确认'
  const cancelLabel = opts.cancelLabel || '取消'
  const danger = Boolean(opts.danger)
  const folderSelect = opts.folderSelect || null

  return new Promise((resolve) => {
    const existing = document.getElementById('confirmSheet')
    if (existing) existing.remove()

    const dialog = document.createElement('dialog')
    dialog.id = 'confirmSheet'
    dialog.className = 'sheet sheet-confirm'

    const inner = document.createElement('div')
    inner.className = 'sheet-inner'

    const head = document.createElement('header')
    head.className = 'sheet-head'
    const h2 = document.createElement('h2')
    h2.textContent = title
    head.appendChild(h2)

    const body = document.createElement('div')
    body.className = 'confirm-body'

    if (opts.lead) {
      const lead = document.createElement('p')
      lead.className = 'confirm-lead'
      lead.textContent = opts.lead
      body.appendChild(lead)
    }

    const highlights = opts.highlights || []
    if (highlights.length) {
      const list = document.createElement('div')
      list.className = 'confirm-highlights'
      for (let i = 0; i < highlights.length; i += 1) {
        const item = highlights[i]
        if (i > 0) {
          const sep = document.createElement('div')
          sep.className = 'confirm-transfer'
          sep.setAttribute('aria-hidden', 'true')
          sep.textContent = '↓'
          list.appendChild(sep)
        }
        const block = document.createElement('div')
        block.className = 'confirm-highlight'
        const label = document.createElement('span')
        label.className = 'confirm-highlight-label'
        label.textContent = item.label
        const value = document.createElement('div')
        value.className = 'confirm-highlight-value'
        if (item.kind === 'file') {
          value.classList.add('confirm-highlight-file')
          value.innerHTML = fileTypeIcon(item.value)
        } else if (item.kind === 'folder') {
          value.classList.add('confirm-highlight-folder')
          value.innerHTML = FOLDER_ICO
        }
        const text = document.createElement('span')
        text.className = 'confirm-highlight-text'
        text.textContent = item.value
        value.appendChild(text)
        block.append(label, value)
        list.appendChild(block)
      }
      body.appendChild(list)
    }

    /** @type {HTMLSelectElement | null} */
    let folderSelectEl = null
    if (folderSelect && Array.isArray(folderSelect.options)) {
      const field = document.createElement('label')
      field.className = 'confirm-folder-field'
      const fieldLabel = document.createElement('span')
      fieldLabel.className = 'confirm-highlight-label'
      fieldLabel.textContent = folderSelect.label || '保存到'
      folderSelectEl = document.createElement('select')
      folderSelectEl.className = 'confirm-folder-select'
      folderSelectEl.setAttribute('aria-label', folderSelect.label || '保存到')
      const current =
        folderSelect.value === null || folderSelect.value === undefined
          ? ''
          : String(folderSelect.value)
      for (const opt of folderSelect.options) {
        const option = document.createElement('option')
        const id = opt.id == null || opt.id === '' ? '' : String(opt.id)
        option.value = id
        option.textContent = opt.label || (id ? id : '未分类')
        if (id === current) option.selected = true
        folderSelectEl.appendChild(option)
      }
      if (![...folderSelectEl.options].some((o) => o.selected) && folderSelectEl.options.length) {
        folderSelectEl.options[0].selected = true
      }
      field.append(fieldLabel, folderSelectEl)
      body.appendChild(field)
    }

    if (opts.hint) {
      const hint = document.createElement('p')
      hint.className = 'hint confirm-hint'
      hint.textContent = opts.hint
      body.appendChild(hint)
    }

    const actions = document.createElement('div')
    actions.className = 'confirm-actions'
    const cancelBtn = document.createElement('button')
    cancelBtn.type = 'button'
    cancelBtn.className = 'btn btn-ghost'
    cancelBtn.textContent = cancelLabel
    const confirmBtn = document.createElement('button')
    confirmBtn.type = 'button'
    confirmBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary'
    confirmBtn.textContent = confirmLabel
    actions.append(cancelBtn, confirmBtn)

    inner.append(head, body, actions)
    dialog.appendChild(inner)
    document.body.appendChild(dialog)

    let settled = false
    function finish(ok) {
      if (settled) return
      settled = true
      dialog.close()
      dialog.remove()
      if (!ok) {
        resolve(folderSelect ? null : false)
        return
      }
      if (folderSelect) {
        const raw = folderSelectEl?.value ?? ''
        resolve({ folderId: raw ? raw : null })
        return
      }
      resolve(true)
    }

    cancelBtn.addEventListener('click', () => finish(false))
    confirmBtn.addEventListener('click', () => finish(true))
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault()
      finish(false)
    })
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) finish(false)
    })

    dialog.showModal()
    ;(folderSelectEl || confirmBtn).focus()
  })
}

/** Confirm sidebar drag-move with emphasized file + folder rows. */
export function confirmFileTreeMove(fileName, targetLabel) {
  return openConfirmSheet({
    title: '移动文件',
    lead: '确认将文件移到以下目录',
    highlights: [
      { label: '文件', value: fileName, kind: 'file' },
      { label: '目标目录', value: targetLabel, kind: 'folder' },
    ],
    hint: '取消则保持原位置不变。',
    confirmLabel: '移动',
    cancelLabel: '取消',
  })
}

/** @typedef {'upload' | 'to_pdf' | 'skip'} UploadDisposition */

export function skipReasonLabel(reason) {
  switch (String(reason || '')) {
    case 'legacy_format':
      return '旧格式仅支持转为 PDF'
    case 'unsupported_type':
      return '不支持的类型'
    case 'invalid_path':
      return '路径无效'
    case 'duplicate_name':
      return '目标位置已有同名文件'
    default:
      return reason ? String(reason) : '无法上传'
  }
}

/** Walk existing folder tree; undefined if a path segment is missing. */
export function resolveFolderIdBySegments(folders, parentFolderId, segments) {
  let parentId = parentFolderId === undefined ? null : parentFolderId
  for (const name of segments || []) {
    const hit = (folders || []).find(
      (f) => (f.parentId ?? null) === parentId && f.name === name && !f.deletedAt,
    )
    if (!hit) return undefined
    parentId = hit.id
  }
  return parentId
}

/** Stored name after disposition (转为 PDF → *.pdf). */
export function outputNameForDisposition(baseName, disposition) {
  const name = String(baseName || '')
  if (disposition !== 'to_pdf') return name
  const stem = name.replace(/\.(docx?|xlsx?)$/i, '')
  return `${stem || 'document'}.pdf`
}

export function hasActiveFileNamed(files, folderId, originalName) {
  const want = String(originalName || '')
  if (!want) return false
  const fid = folderId === undefined ? null : folderId
  return (files || []).some(
    (f) => !f.deletedAt && (f.folderId ?? null) === fid && f.originalName === want,
  )
}

/**
 * Flatten analyzeUploadSelection into confirm-sheet rows (uploadable + skipped).
 * @param {ReturnType<typeof analyzeUploadSelection>} analysis
 */
export function buildUploadConfirmRows(analysis) {
  /** @type {Array<{
   *   key: string,
   *   label: string,
   *   size: number,
   *   kind: string,
   *   locked: boolean,
   *   allowUpload: boolean,
   *   allowToPdf: boolean,
   *   defaultDisposition: UploadDisposition,
   *   reason: string,
   *   file: File | null,
   *   segments: string[],
   *   baseName: string,
   * }>} */
  const rows = []
  const tree = analysis.mode === 'tree'
  for (const item of analysis.items || []) {
    const kind = filePreviewKind(item.file)
    const pdfOnly = Boolean(item.pdfOnly)
    // DOC/DOCX and XLS/XLSX can all convert to PDF; legacy is convert-only.
    const allowToPdf = pdfOnly || kind === 'docx' || kind === 'xlsx'
    const allowUpload = !pdfOnly
    rows.push({
      key: `item:${item.rel}`,
      label: tree ? item.rel : item.baseName,
      size: Number(item.file?.size) || 0,
      kind: pdfOnly ? 'legacy' : kind,
      locked: false,
      allowUpload,
      allowToPdf,
      defaultDisposition: pdfOnly ? 'to_pdf' : 'upload',
      reason: pdfOnly ? '旧格式：仅可转为 PDF 入库' : '',
      file: item.file,
      segments: item.segments || [],
      baseName: item.baseName,
    })
  }
  for (const skipped of analysis.skipped || []) {
    rows.push({
      key: `skip:${skipped.rel}:${skipped.name}:${skipped.reason}`,
      label: skipped.rel || skipped.name,
      size: 0,
      kind: 'unknown',
      locked: true,
      allowUpload: false,
      allowToPdf: false,
      defaultDisposition: 'skip',
      reason: skipReasonLabel(skipped.reason),
      file: null,
      segments: [],
      baseName: skipped.name || '',
    })
  }
  return rows
}

/**
 * Upload confirm with per-file disposition: 上传 / 转为 PDF / 跳过.
 * @param {{
 *   analysis: ReturnType<typeof analyzeUploadSelection>,
 *   title?: string,
 *   lead?: string,
 *   hint?: string,
 *   folderHint?: string | ((folderId: string|null) => string),
 *   confirmLabel?: string,
 *   existingFiles?: object[],
 *   folders?: object[],
 *   folderSelect?: { label?: string, value?: string|null, options: Array<{ id: string|null, label: string }> },
 * }} opts
 * @returns {Promise<null | {
 *   folderId: string | null,
 *   dispositions: Record<string, UploadDisposition>,
 *   rows: ReturnType<typeof buildUploadConfirmRows>,
 * }>}
 */
export function openUploadConfirmSheet(opts = {}) {
  const analysis = opts.analysis
  const rows = buildUploadConfirmRows(analysis)
  const existingFiles = opts.existingFiles || []
  const folders = opts.folders || []
  /** @type {Record<string, UploadDisposition>} */
  const dispositions = {}
  /** Keys auto-set to skip because of same-name collision (re-applied on folder change). */
  const autoDupSkip = new Set()
  for (const row of rows) {
    dispositions[row.key] = row.defaultDisposition
  }

  const title = opts.title || '确认上传'
  const confirmLabel = opts.confirmLabel || '上传'
  const cancelLabel = '取消'
  const folderSelect = opts.folderSelect || null

  return new Promise((resolve) => {
    const existing = document.getElementById('confirmSheet')
    if (existing) existing.remove()

    const dialog = document.createElement('dialog')
    dialog.id = 'confirmSheet'
    dialog.className = 'sheet sheet-confirm sheet-upload-confirm'

    const inner = document.createElement('div')
    inner.className = 'sheet-inner'

    const head = document.createElement('header')
    head.className = 'sheet-head'
    const h2 = document.createElement('h2')
    h2.textContent = title
    head.appendChild(h2)

    const body = document.createElement('div')
    body.className = 'confirm-body'

    if (opts.lead) {
      const lead = document.createElement('p')
      lead.className = 'confirm-lead'
      lead.textContent = opts.lead
      body.appendChild(lead)
    }

    const summary = document.createElement('p')
    summary.className = 'upload-confirm-summary'
    body.appendChild(summary)

    const batch = document.createElement('div')
    batch.className = 'upload-confirm-batch'
    const hasConvertible = rows.some((r) => r.allowToPdf && !r.locked)
    const hasUploadable = rows.some((r) => r.allowUpload && !r.locked)
    const hasEditable = rows.some((r) => !r.locked)
    function addBatchBtn(label, onClick, hidden = false) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'btn btn-ghost btn-compact'
      btn.textContent = label
      btn.hidden = hidden
      btn.addEventListener('click', onClick)
      batch.appendChild(btn)
      return btn
    }
    if (hasEditable) {
      addBatchBtn(
        '全部上传',
        () => {
          for (const row of rows) {
            if (!row.locked && row.allowUpload) {
              dispositions[row.key] = 'upload'
              autoDupSkip.delete(row.key)
            }
          }
          paintRows()
        },
        !hasUploadable,
      )
      addBatchBtn(
        '全部转为 PDF',
        () => {
          for (const row of rows) {
            if (row.allowToPdf && !row.locked) {
              dispositions[row.key] = 'to_pdf'
              autoDupSkip.delete(row.key)
            }
          }
          paintRows()
        },
        !hasConvertible,
      )
      addBatchBtn('全部跳过', () => {
        for (const row of rows) {
          if (!row.locked) {
            dispositions[row.key] = 'skip'
            autoDupSkip.delete(row.key)
          }
        }
        paintRows()
      })
    }
    body.appendChild(batch)

    const note = document.createElement('p')
    note.className = 'hint upload-confirm-note'
    const noteBits = []
    if (hasConvertible) {
      noteBits.push(
        '「转为 PDF」由服务器转换后只入库 PDF；.doc / .xls 不可存原件。版式可能与 Office 略有差异。',
      )
    }
    noteBits.push('目标位置已有同名文件时默认跳过；若需再传一份可改回「上传 / 转为 PDF」。')
    note.textContent = noteBits.join(' ')
    body.appendChild(note)

    const list = document.createElement('div')
    list.className = 'upload-file-list'
    body.appendChild(list)

    /** @type {HTMLSelectElement | null} */
    let folderSelectEl = null
    if (folderSelect && Array.isArray(folderSelect.options)) {
      const field = document.createElement('label')
      field.className = 'confirm-folder-field'
      const fieldLabel = document.createElement('span')
      fieldLabel.className = 'confirm-highlight-label'
      fieldLabel.textContent = folderSelect.label || '保存到'
      folderSelectEl = document.createElement('select')
      folderSelectEl.className = 'confirm-folder-select'
      folderSelectEl.setAttribute('aria-label', folderSelect.label || '保存到')
      const current =
        folderSelect.value === null || folderSelect.value === undefined
          ? ''
          : String(folderSelect.value)
      for (const opt of folderSelect.options) {
        const option = document.createElement('option')
        const id = opt.id == null || opt.id === '' ? '' : String(opt.id)
        option.value = id
        option.textContent = opt.label || (id ? id : '工作区根目录')
        if (id === current) option.selected = true
        folderSelectEl.appendChild(option)
      }
      if (![...folderSelectEl.options].some((o) => o.selected) && folderSelectEl.options.length) {
        folderSelectEl.options[0].selected = true
      }
      field.append(fieldLabel, folderSelectEl)
      body.appendChild(field)
    }

    const mountHint = document.createElement('p')
    mountHint.className = 'hint confirm-mount-hint'
    mountHint.hidden = true
    body.appendChild(mountHint)

    function selectedFolderId() {
      if (!folderSelectEl) {
        return folderSelect?.value === undefined ? null : folderSelect.value
      }
      const v = folderSelectEl.value
      return v === '' ? null : v
    }

    function paintMountHint() {
      const fn = opts.folderHint
      let text = ''
      if (typeof fn === 'function') text = String(fn(selectedFolderId()) || '')
      else if (typeof fn === 'string') text = fn
      mountHint.textContent = text
      mountHint.hidden = !text
    }
    paintMountHint()

    if (folderSelectEl) {
      folderSelectEl.addEventListener('change', () => {
        applyDuplicateDefaults(true)
        paintMountHint()
        paintRows()
      })
    }

    if (opts.hint) {
      const hint = document.createElement('p')
      hint.className = 'hint confirm-hint'
      hint.textContent = opts.hint
      body.appendChild(hint)
    }

    const actions = document.createElement('div')
    actions.className = 'confirm-actions'
    const cancelBtn = document.createElement('button')
    cancelBtn.type = 'button'
    cancelBtn.className = 'btn btn-ghost'
    cancelBtn.textContent = cancelLabel
    const confirmBtn = document.createElement('button')
    confirmBtn.type = 'button'
    confirmBtn.className = 'btn btn-primary'
    confirmBtn.textContent = confirmLabel
    actions.append(cancelBtn, confirmBtn)

    inner.append(head, body, actions)
    dialog.appendChild(inner)
    document.body.appendChild(dialog)

    function currentParentFolderId() {
      const raw = folderSelectEl?.value ?? ''
      if (folderSelect) return raw ? raw : null
      return folderSelect?.value === undefined ? null : folderSelect.value
    }

    function rowIsDuplicate(row, disposition, parentFolderId) {
      if (row.locked || !row.file) return false
      if (disposition === 'skip') return false
      const targetId = resolveFolderIdBySegments(folders, parentFolderId, row.segments)
      // Path not created yet → no existing collision under that leaf.
      if (row.segments?.length && targetId === undefined) return false
      const folderId = targetId === undefined ? parentFolderId ?? null : targetId
      const outName = outputNameForDisposition(row.baseName, disposition)
      return hasActiveFileNamed(existingFiles, folderId, outName)
    }

    /**
     * @param {boolean} resetAutos When true (folder change / first open), re-skip duplicates.
     */
    function applyDuplicateDefaults(resetAutos) {
      const parentId = currentParentFolderId()
      if (resetAutos) {
        for (const key of [...autoDupSkip]) {
          const row = rows.find((r) => r.key === key)
          if (row && !row.locked) dispositions[key] = row.defaultDisposition
        }
        autoDupSkip.clear()
      }
      for (const row of rows) {
        if (row.locked) {
          row.duplicate = false
          continue
        }
        const d = dispositions[row.key]
        const dupDefault = rowIsDuplicate(row, row.defaultDisposition, parentId)
        const dupActive = d !== 'skip' && rowIsDuplicate(row, d, parentId)
        if (resetAutos && dupDefault) {
          dispositions[row.key] = 'skip'
          autoDupSkip.add(row.key)
          row.duplicate = true
          continue
        }
        row.duplicate = Boolean(dupActive || (d === 'skip' && dupDefault))
      }
    }

    function counts() {
      let upload = 0
      let toPdf = 0
      let skip = 0
      for (const row of rows) {
        const d = dispositions[row.key]
        if (d === 'upload') upload += 1
        else if (d === 'to_pdf') toPdf += 1
        else skip += 1
      }
      return { upload, toPdf, skip }
    }

    function paintRows() {
      applyDuplicateDefaults(false)
      const c = counts()
      const dupN = rows.filter((r) => r.duplicate && !r.locked).length
      summary.textContent =
        `上传 ${c.upload} · 转为 PDF ${c.toPdf} · 跳过 ${c.skip}` +
        (dupN ? `（其中同名 ${dupN}）` : '')
      confirmBtn.disabled = c.upload + c.toPdf === 0
      list.replaceChildren()
      for (const row of rows) {
        const el = document.createElement('div')
        el.className = 'upload-file-row'
        const d = dispositions[row.key]
        if (d === 'skip') el.classList.add('is-skip')
        else if (d === 'to_pdf') el.classList.add('is-to-pdf')
        else el.classList.add('is-upload')
        if (row.duplicate) el.classList.add('is-duplicate')

        const main = document.createElement('div')
        main.className = 'upload-file-main'
        const nameEl = document.createElement('div')
        nameEl.className = 'upload-file-name'
        nameEl.innerHTML = fileTypeIcon(row.kind === 'unknown' ? row.label : { originalName: row.baseName || row.label })
        const nameText = document.createElement('span')
        nameText.className = 'upload-file-name-text'
        nameText.textContent = row.label
        nameText.title = row.label
        nameEl.appendChild(nameText)
        main.appendChild(nameEl)

        const meta = document.createElement('div')
        meta.className = 'upload-file-meta'
        const bits = []
        if (row.size) bits.push(formatSize(row.size))
        if (row.locked) bits.push(row.reason || '不上传')
        else if (row.reason) bits.push(row.reason)
        if (row.duplicate) bits.push('目标位置已有同名文件')
        meta.textContent = bits.join(' · ')
        main.appendChild(meta)
        el.appendChild(main)

        const seg = document.createElement('div')
        seg.className = 'upload-disposition'
        seg.setAttribute('role', 'group')
        seg.setAttribute('aria-label', `处置 ${row.label}`)

        /** @type {Array<{ id: UploadDisposition, label: string, enabled: boolean }>} */
        const optsList = [
          {
            id: 'upload',
            label: '上传',
            enabled: !row.locked && row.allowUpload !== false,
          },
          { id: 'to_pdf', label: '转为 PDF', enabled: !row.locked && row.allowToPdf },
          { id: 'skip', label: '跳过', enabled: true },
        ]
        for (const opt of optsList) {
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'upload-disposition-btn'
          btn.textContent = opt.label
          btn.disabled = !opt.enabled
          if (d === opt.id) btn.classList.add('is-active')
          btn.addEventListener('click', () => {
            if (!opt.enabled) return
            dispositions[row.key] = opt.id
            autoDupSkip.delete(row.key)
            paintRows()
          })
          seg.appendChild(btn)
        }
        el.appendChild(seg)
        list.appendChild(el)
      }
    }

    applyDuplicateDefaults(true)
    paintRows()

    let settled = false
    function finish(ok) {
      if (settled) return
      settled = true
      dialog.close()
      dialog.remove()
      if (!ok) {
        resolve(null)
        return
      }
      const raw = folderSelectEl?.value ?? ''
      resolve({
        folderId: raw ? raw : null,
        dispositions: { ...dispositions },
        rows,
      })
    }

    cancelBtn.addEventListener('click', () => finish(false))
    confirmBtn.addEventListener('click', () => {
      if (confirmBtn.disabled) return
      finish(true)
    })
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault()
      finish(false)
    })
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) finish(false)
    })

    dialog.showModal()
    confirmBtn.focus()
  })
}

export const TREE_FILE_DRAG_MIME = 'application/x-waxfolio-file-id'

/**
 * Sidebar tree: drag files onto folder rows (data-tree-drop) with confirm on drop.
 * @param {HTMLElement} root
 * @param {{
 *   isEnabled?: () => boolean,
 *   getFileById: (id: string) => { id: string, originalName: string, folderId?: string|null } | undefined,
 *   folderLabel: (folderId: string | null) => string,
 *   onMove: (fileId: string, folderId: string | null) => Promise<void>,
 *   confirmMove?: (fileName: string, targetLabel: string) => boolean | Promise<boolean>,
 * }} opts
 */
export function mountTreeFileMoveDnD(root, opts) {
  if (!root || root.dataset.treeMoveDnD === '1') return
  root.dataset.treeMoveDnD = '1'

  const isEnabled = opts.isEnabled || (() => true)
  const confirmMove = opts.confirmMove || confirmFileTreeMove

  let activeDrop = null

  function clearDropHighlight() {
    if (activeDrop) {
      activeDrop.classList.remove('is-tree-drop-target')
      activeDrop = null
    }
  }

  function parseDropTarget(el) {
    const raw = el?.getAttribute?.('data-tree-drop')
    if (!raw) return undefined
    if (raw === 'unfiled') return null
    return raw
  }

  root.addEventListener('dragstart', (e) => {
    if (!isEnabled()) return
    const btn = e.target.closest('.tree-children button[data-id]')
    if (!btn || !root.contains(btn)) return
    const id = btn.dataset.id
    if (!id) return
    e.dataTransfer.setData(TREE_FILE_DRAG_MIME, id)
    e.dataTransfer.setData('text/plain', id)
    e.dataTransfer.effectAllowed = 'move'
    btn.classList.add('is-tree-dragging')
  })

  root.addEventListener('dragend', (e) => {
    clearDropHighlight()
    e.target.closest?.('button[data-id]')?.classList.remove('is-tree-dragging')
  })

  root.addEventListener('dragover', (e) => {
    if (!isEnabled()) return
    const types = e.dataTransfer?.types
    if (
      !types ||
      (![...types].includes(TREE_FILE_DRAG_MIME) && ![...types].includes('text/plain'))
    )
      return
    const zone = e.target.closest('[data-tree-drop]')
    if (!zone || !root.contains(zone) || zone.closest('.tree-trash')) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (zone !== activeDrop) {
      clearDropHighlight()
      activeDrop = zone
      zone.classList.add('is-tree-drop-target')
    }
  })

  root.addEventListener('dragleave', (e) => {
    const zone = e.target.closest?.('[data-tree-drop]')
    if (zone && zone === activeDrop && !zone.contains(e.relatedTarget)) clearDropHighlight()
  })

  root.addEventListener('drop', async (e) => {
    if (!isEnabled()) return
    const zone = e.target.closest('[data-tree-drop]')
    if (!zone || !root.contains(zone) || zone.closest('.tree-trash')) return
    e.preventDefault()
    e.stopPropagation()
    clearDropHighlight()

    const fileId =
      e.dataTransfer.getData(TREE_FILE_DRAG_MIME) || e.dataTransfer.getData('text/plain')
    if (!fileId) return
    const file = opts.getFileById(fileId)
    if (!file) return

    const targetFolderId = parseDropTarget(zone)
    if (targetFolderId === undefined) return

    const current = file.folderId ?? null
    if (current === targetFolderId) return

    const targetLabel = opts.folderLabel(targetFolderId)
    const ok = await Promise.resolve(confirmMove(file.originalName, targetLabel))
    if (!ok) return

    await opts.onMove(fileId, targetFolderId)
  })
}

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
 * @param {'阅读'|'工作区管理'|'系统设置'|'我的'|string} [pageLabel]
 */
export function applyBrand(settingsOrCfg, pageLabel) {
  const brand = settingsOrCfg?.brand || settingsOrCfg || {}
  const title =
    (brand.title || settingsOrCfg?.title || PRODUCT_NAME).trim() || PRODUCT_NAME
  const customLogo = resolveLogoSrc(brand.logoUrl || settingsOrCfg?.logoUrl || '')
  const logo = customLogo || href(PRODUCT_LOGO_PATH)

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
    if (text.textContent !== title) text.textContent = title
    if (img.getAttribute('src') !== logo) img.src = logo
    img.hidden = false
  }

  const favicon =
    document.querySelector('link[rel="icon"]') ||
    (() => {
      const link = document.createElement('link')
      link.rel = 'icon'
      link.type = 'image/svg+xml'
      document.head.appendChild(link)
      return link
    })()
  const faviconHref = customLogo || href(PRODUCT_LOGO_PATH)
  if (favicon.getAttribute('href') !== faviconHref) favicon.href = faviconHref

  const nextTitle = pageLabel ? `${pageLabel} · ${title}` : title
  if (document.title !== nextTitle) document.title = nextTitle
}

/**
 * Top-right overflow: 关于 / 退出 / 开发切换（主导航之外）。
 * @param {{ pageLabel?: string }} [opts]
 */
export function mountSystemMenu(opts = {}) {
  const topbar = document.querySelector('.topbar')
  if (!topbar) return
  const refreshBrand = opts.refreshBrand !== false
  if (topbar.querySelector('[data-system-menu]')) {
    if (refreshBrand) {
      fetchSettings()
        .then(({ settings }) => applyBrand(settings, opts.pageLabel || ''))
        .catch(() => {})
    }
    return
  }

  const host = document.createElement('div')
  host.className = 'system-menu'
  host.dataset.systemMenu = '1'
  host.innerHTML = `
    <button type="button" class="system-menu-btn" aria-haspopup="menu" aria-expanded="false" title="更多" aria-label="更多">⋯</button>
    <div class="system-menu-panel" role="menu" hidden>
      <button type="button" class="system-menu-item" role="menuitem" data-action="about">关于</button>
    </div>`

  const note = topbar.querySelector('.topbar-note')
  if (note) note.replaceWith(host)
  else topbar.appendChild(host)

  const btn = host.querySelector('.system-menu-btn')
  const panel = host.querySelector('.system-menu-panel')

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
            <img class="about-product-logo" id="aboutProductLogo" alt="" />
            <p class="about-title">${PRODUCT_NAME}</p>
            <p class="about-tagline">${PRODUCT_TAGLINE}</p>
            <p class="about-meta">${APP_VERSION}</p>
          </div>
          <p class="about-legal">© 2026 ${PRODUCT_NAME} contributors · MIT License</p>
        </div>
      </form>`
    document.body.appendChild(aboutSheet)
  }

  host.querySelector('[data-action="about"]').addEventListener('click', () => {
    closeMenu()
    const productLogoHref = href(PRODUCT_LOGO_PATH)
    const siteName =
      document.querySelector('.brand-text')?.textContent?.trim() || ''
    const siteLogo = document.querySelector('.brand-logo')
    const topbarSrc =
      siteLogo && !siteLogo.hidden && siteLogo.getAttribute('src')
        ? siteLogo.getAttribute('src')
        : ''
    // Site face only — never reuse the product mark as the site logo.
    const customLogoSrc =
      topbarSrc && topbarSrc !== productLogoHref ? topbarSrc : ''
    const siteBlock = aboutSheet.querySelector('#aboutSite')
    const siteNameEl = aboutSheet.querySelector('#aboutSiteName')
    const siteLogoEl = aboutSheet.querySelector('#aboutSiteLogo')
    const productBlock = aboutSheet.querySelector('#aboutProduct')
    const productLogoEl = aboutSheet.querySelector('#aboutProductLogo')
    const showSite =
      Boolean(customLogoSrc) ||
      (Boolean(siteName) && siteName.toLowerCase() !== PRODUCT_NAME)

    if (productLogoEl && productLogoEl.getAttribute('src') !== productLogoHref) {
      productLogoEl.src = productLogoHref
    }

    if (siteBlock && siteNameEl && siteLogoEl) {
      siteBlock.hidden = !showSite
      siteNameEl.textContent = showSite ? siteName || PRODUCT_NAME : ''
      if (customLogoSrc) {
        siteLogoEl.src = customLogoSrc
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

  if (refreshBrand) {
    fetchSettings()
      .then(({ settings }) => applyBrand(settings, opts.pageLabel || ''))
      .catch(() => {})
  }

  fetchAuthStatus()
    .then((status) => {
      const note = document.createElement('div')
      note.className = 'topbar-auth'
      applyMenuVisibility(status)
      refreshMeNavAttentionFromStatus(status)
      refreshSettingsNavAttentionFromStatus(status)
      refreshAdminNavAttentionFromStatus(status)
      if (status.mode === 'open') {
        note.textContent = '开放访问'
      } else if (status.user) {
        note.textContent = status.user.displayName || status.user.id || '已登录'
        if (status.devLoginEnabled) {
          const label = document.createElement('div')
          label.className = 'system-menu-label'
          label.dataset.menuGroup = 'dev'
          label.textContent = '切换测试账号'
          panel.appendChild(label)
          const currentPersona = status.devPersona || ''
          for (const role of DEV_LOGIN_ROLES) {
            const item = document.createElement('button')
            item.type = 'button'
            item.className = 'system-menu-item'
            item.setAttribute('role', 'menuitem')
            item.dataset.action = 'dev-switch'
            item.dataset.menuGroup = 'dev'
            item.dataset.role = role.id
            item.textContent =
              role.id === currentPersona ? `${role.label} · 当前` : role.label
            if (role.id === currentPersona) item.disabled = true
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
        logoutItem.dataset.menu = 'logout'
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
        applyMenuVisibility(status)
      } else {
        note.innerHTML = `<a href="${href('/login')}">登录</a>`
        if (status.devLoginEnabled) {
          note.innerHTML += ` · <a href="${href('/login')}">测试账号</a>`
        }
        applyMenuVisibility(status)
      }
      host.before(note)
    })
    .catch(() => {})
}

/**
 * Paint tiled watermark into the page bitmap (so “Save image” keeps the mark).
 * Size and spacing scale with the bitmap — never a fixed CSS-px floor — so
 * zooming out densifies marks instead of leaving screenshotable gaps.
 * Alternate rows are offset (brick layout) for even coverage.
 */
export function stampWatermark(canvas, label) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const text = `${label} · ${new Date().toLocaleString()}`
  // ~1.4% of backing-store width; min 1px only to keep fillText valid.
  const fontSize = Math.max(1, Math.round(canvas.width * 0.014))
  const angle = (-24 * Math.PI) / 180

  ctx.save()
  ctx.font = `500 ${fontSize}px "DM Sans", "Noto Sans SC", sans-serif`
  const textW = Math.max(fontSize, ctx.measureText(text).width)
  // Tight brick: small gaps so reduced zoom cannot open clean crop regions.
  const stepX = Math.max(fontSize * 2, textW + fontSize * 2.2)
  const stepY = fontSize * 3.2

  ctx.globalAlpha = 0.14
  ctx.fillStyle = '#37352f'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate(angle)

  const pad = Math.hypot(canvas.width, canvas.height)
  let row = 0
  // Cap iterations if a pathological tiny step appears (defensive).
  const maxMarks = 20000
  let marks = 0
  for (let y = -pad; y <= pad && marks < maxMarks; y += stepY) {
    const xShift = row % 2 === 0 ? 0 : stepX / 2
    for (let x = -pad + xShift; x <= pad && marks < maxMarks; x += stepX) {
      ctx.fillText(text, x, y)
      marks += 1
    }
    row += 1
  }
  ctx.restore()
}

/**
 * Build a canvas whose bitmap is exactly destW×destH.
 * Stepwise ≤½ draws (mipmap) stay sharper than one-shot bilinear or CSS
 * compositor resampling of an oversized buffer.
 * @param {HTMLCanvasElement} src
 * @param {number} destW
 * @param {number} destH
 */
function canvasAtExactPixels(src, destW, destH) {
  const w = Math.max(1, Math.floor(destW))
  const h = Math.max(1, Math.floor(destH))
  if (src.width === w && src.height === h) return src

  let cur = src
  while (cur.width >= w * 2 && cur.height >= h * 2) {
    const nextW = Math.max(w, Math.floor(cur.width / 2))
    const nextH = Math.max(h, Math.floor(cur.height / 2))
    if (nextW >= cur.width || nextH >= cur.height) break
    const tmp = document.createElement('canvas')
    tmp.width = nextW
    tmp.height = nextH
    const tctx = tmp.getContext('2d', { alpha: false })
    if (!tctx) break
    tctx.imageSmoothingEnabled = true
    tctx.imageSmoothingQuality = 'high'
    tctx.drawImage(cur, 0, 0, nextW, nextH)
    cur = tmp
  }

  if (cur.width === w && cur.height === h) return cur

  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const ctx = out.getContext('2d', { alpha: false })
  if (ctx) {
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(cur, 0, 0, w, h)
  }
  return out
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

function previewStatus(host, text) {
  host.replaceChildren()
  const status = document.createElement('div')
  status.className = 'pdf-status'
  status.textContent = text
  host.appendChild(status)
}

/**
 * Harden preview against casual exfiltration (select / copy / cut / context menu).
 * Defense-in-depth for HTML Office previews; PDF canvas already resists text copy.
 * Not a substitute for download controls or DevTools-proofing.
 * @param {HTMLElement} root
 */
function lockPreviewExfiltration(root) {
  if (!root || root.dataset.exfilLock === '1') return
  root.dataset.exfilLock = '1'
  root.classList.add('is-preview-locked')

  const block = (e) => {
    e.preventDefault()
    e.stopPropagation()
    return false
  }

  for (const type of ['copy', 'cut', 'paste', 'selectstart', 'dragstart', 'contextmenu']) {
    root.addEventListener(type, block, true)
  }

  root.addEventListener(
    'keydown',
    (e) => {
      const key = String(e.key || '').toLowerCase()
      const mod = e.ctrlKey || e.metaKey
      if (!mod) return
      // Block common copy / select-all / save / print chords while focus is in preview.
      if (['c', 'x', 'a', 's', 'p'].includes(key)) {
        e.preventDefault()
        e.stopPropagation()
        try {
          window.getSelection()?.removeAllRanges()
        } catch {
          /* ignore */
        }
      }
    },
    true,
  )
}

function mountCssWatermark(shell, watermarkLabel) {
  const mark = document.createElement('div')
  mark.className = 'office-watermark'
  mark.setAttribute('aria-hidden', 'true')
  const text = `${watermarkLabel || '内部预览'} · ${new Date().toLocaleString()}`
  // Brick rows (odd rows shifted) — same idea as stampWatermark on PDF canvases.
  const cols = 3
  const rows = 14
  for (let r = 0; r < rows; r++) {
    const row = document.createElement('div')
    row.className = 'office-watermark-row' + (r % 2 === 1 ? ' is-offset' : '')
    for (let c = 0; c < cols; c++) {
      const span = document.createElement('span')
      span.textContent = text
      row.appendChild(span)
    }
    mark.appendChild(row)
  }
  shell.appendChild(mark)
  return mark
}

let docxPreviewPromise = null

/** Lazy-load JSZip + docx-preview UMD → window.docx. */
async function loadDocxPreview() {
  if (typeof window !== 'undefined' && window.docx?.renderAsync) return window.docx
  if (!docxPreviewPromise) {
    docxPreviewPromise = (async () => {
      const loadScript = (src, flag) =>
        new Promise((resolve, reject) => {
          const existing = document.querySelector(`script[${flag}]`)
          if (existing) {
            existing.addEventListener('load', () => resolve())
            existing.addEventListener('error', () => reject(new Error('docx_load_failed')))
            if (flag === 'data-jszip' && window.JSZip) resolve()
            if (flag === 'data-docx-preview' && window.docx?.renderAsync) resolve()
            return
          }
          const script = document.createElement('script')
          script.src = src
          script.async = true
          script.setAttribute(flag, '1')
          script.onload = () => resolve()
          script.onerror = () => reject(new Error('docx_load_failed'))
          document.head.appendChild(script)
        })
      if (!window.JSZip) {
        await loadScript(`${publicPrefix()}/vendor/jszip/jszip.min.js`, 'data-jszip')
      }
      if (!window.docx?.renderAsync) {
        await loadScript(
          `${publicPrefix()}/vendor/docx-preview/docx-preview.min.js`,
          'data-docx-preview',
        )
      }
      if (!window.docx?.renderAsync) throw new Error('docx_load_failed')
      return window.docx
    })().catch((err) => {
      docxPreviewPromise = null
      throw err
    })
  }
  return docxPreviewPromise
}

/**
 * @typedef {{ kind: string, current?: number, total?: number, label?: string }} ReadingMeta
 * @typedef {(meta: ReadingMeta) => void} ReadingMetaHandler
 */

/** Format reader toolbar meta (page / sheet position). */
export function formatReadingMeta(meta) {
  if (!meta) return ''
  if (meta.label) return String(meta.label)
  const cur = Number(meta.current)
  const total = Number(meta.total)
  if (!Number.isFinite(cur) || !Number.isFinite(total) || total < 1) return ''
  if (meta.kind === 'xlsx') return `工作表 ${cur} / ${total}`
  return `${cur} / ${total}`
}

function disposePreviewMeta(host) {
  if (!host) return
  const dispose = host._previewMetaDispose
  if (typeof dispose === 'function') {
    try {
      dispose()
    } catch {
      /* ignore */
    }
  }
  host._previewMetaDispose = null
}

/**
 * Track which page-like element is most visible in a scroll root.
 * @param {Element} scrollRoot
 * @param {Element[]} pageEls
 * @param {{ kind: string, onReadingMeta?: ReadingMetaHandler }} opts
 * @returns {() => void}
 */
function mountScrollPageMeta(scrollRoot, pageEls, opts) {
  const onReadingMeta = opts.onReadingMeta
  if (!onReadingMeta || !pageEls.length) return () => {}

  const total = pageEls.length
  let current = 0
  const emit = (n) => {
    if (n === current) return
    current = n
    onReadingMeta({ kind: opts.kind, current, total })
  }
  emit(1)

  const ratios = new Map()
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        ratios.set(entry.target, entry.intersectionRatio)
      }
      let bestIdx = 0
      let bestRatio = -1
      pageEls.forEach((el, i) => {
        const r = ratios.get(el) ?? 0
        if (r > bestRatio) {
          bestRatio = r
          bestIdx = i
        }
      })
      if (bestRatio >= 0) emit(bestIdx + 1)
    },
    { root: scrollRoot, threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] },
  )
  for (const el of pageEls) io.observe(el)
  return () => io.disconnect()
}

function findDocxPageEls(root) {
  if (!root) return []
  const wrapper = root.querySelector('.docx-wrapper') || root
  const sections = [...wrapper.querySelectorAll(':scope > section')]
  if (sections.length > 0) return sections
  const articles = [...wrapper.querySelectorAll(':scope > article')]
  if (articles.length > 0) return articles
  return []
}

/**
 * Zoom is relative to「实际预览宽度」.
 * PDF points are 1/72″; CSS reference pixels are 1/96″, so 100% uses 96/72
 * (not raw pdf.js scale:1, which looks ~25% too small on screen).
 * Zoom range ≈ 10%–300%. 「合适宽度」auto-picks a comfortable scale.
 */
const PDF_USER_SCALE_MIN = 0.1
const PDF_USER_SCALE_MAX = 3
/** Multiplicative zoom step (Preview-like); linear 10% was too fine. */
const PDF_USER_SCALE_FACTOR = 1.25
/** Mild supersample above display@dpr when zoomed in, before mipmap to 1:1. */
const PDF_SUPERSAMPLE = 1.25
/** CSS px per PDF point at 100% actual preview size. */
const PDF_ACTUAL_PX_PER_POINT = 96 / 72
/** Auto-fit target: ≤90% of host, capped so wide stages keep side gutters. */
const PDF_COMFORT_PAGE_WIDTH = 840
const PDF_COMFORT_WIDTH_RATIO = 0.9
/** Extra pages to keep rendered above/below the intersecting set. */
const PDF_NEAR_PAGES = 2

/**
 * @typedef {{
 *   kind: 'pdf',
 *   getCurrent: () => number,
 *   getTotal: () => number,
 *   getUserScale: () => number,
 *   getZoomBounds: () => { min: number, max: number },
 *   gotoPage: (n: number) => void,
 *   zoomIn: () => void,
 *   zoomOut: () => void,
 *   fitWidth: () => void,
 *   setUserScale: (n: number) => void,
 *   subscribe: (cb: (state: { current: number, total: number, userScale: number }) => void) => () => void,
 *   dispose: () => void,
 * }} PdfReader
 */

function clampPdfUserScale(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 1
  return Math.min(PDF_USER_SCALE_MAX, Math.max(PDF_USER_SCALE_MIN, Math.round(n * 100) / 100))
}

function isEditableKeyTarget(target) {
  if (!target || !(target instanceof Element)) return false
  const el = /** @type {HTMLElement} */ (target)
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (el.isContentEditable) return true
  return Boolean(el.closest('input, textarea, select, [contenteditable="true"]'))
}

function disposePdfReader(host) {
  if (!host) return
  // Invalidate in-flight renderPdfPages so a late await cannot repaint the host.
  host._pdfSession = (host._pdfSession || 0) + 1
  const reader = host._pdfReader
  if (reader && typeof reader.dispose === 'function') {
    try {
      reader.dispose()
    } catch {
      /* ignore */
    }
  }
  host._pdfReader = null
}

function makeDisposedPdfReader() {
  /** @type {PdfReader} */
  const reader = {
    kind: 'pdf',
    getCurrent: () => 1,
    getTotal: () => 0,
    getUserScale: () => 1,
    getZoomBounds: () => ({ min: PDF_USER_SCALE_MIN, max: PDF_USER_SCALE_MAX }),
    gotoPage() {},
    zoomIn() {},
    zoomOut() {},
    fitWidth() {},
    setUserScale() {},
    subscribe(cb) {
      cb({ current: 1, total: 0, userScale: 1 })
      return () => {}
    },
    dispose() {},
  }
  return reader
}

/**
 * Virtualized PDF reader: skeleton slots + near-viewport canvas render,
 * fit-width zoom, jump-to-page, and keyboard navigation.
 * @returns {Promise<PdfReader>}
 */
export async function renderPdfPages(host, url, watermarkLabel = '内部预览', opts = {}) {
  disposePreviewMeta(host)
  disposePdfReader(host)
  previewStatus(host, '加载中…')

  const session = (host._pdfSession = (host._pdfSession || 0) + 1)
  const stillMine = () => host._pdfSession === session

  const pdfjs = await loadPdfjs()
  if (!stillMine()) return makeDisposedPdfReader()

  const destroyPdfQuiet = (doc) => {
    try {
      doc?.destroy?.()
    } catch {
      /* ignore */
    }
  }

  /** @type {any} */
  let pdf = null
  /** @type {any} */
  let page1 = null
  try {
    pdf = await pdfjs.getDocument({ url, withCredentials: false }).promise
    if (!stillMine()) {
      destroyPdfQuiet(pdf)
      return makeDisposedPdfReader()
    }
    // Size skeleton from page 1 so scrolling is available immediately.
    page1 = await pdf.getPage(1)
    if (!stillMine()) {
      destroyPdfQuiet(pdf)
      return makeDisposedPdfReader()
    }
  } catch (err) {
    destroyPdfQuiet(pdf)
    if (isAuthRequiredError(err)) throw new AuthRequiredError()
    throw err
  }
  const total = pdf.numPages
  const vp1 = page1.getViewport({ scale: 1 })
  /** @type {{ width: number, height: number }[]} */
  const nativeSizes = Array.from({ length: total }, () => ({
    width: vp1.width,
    height: vp1.height,
  }))

  host.replaceChildren()
  host.classList.add('is-pdf-reader')
  if (!host.hasAttribute('tabindex')) host.tabIndex = 0

  /** @type {HTMLElement[]} */
  const slots = []
  for (let i = 0; i < total; i++) {
    const slot = document.createElement('div')
    slot.className = 'pdf-page-slot'
    slot.dataset.page = String(i + 1)
    slots.push(slot)
    host.appendChild(slot)
  }

  /** @type {'fit' | 'manual'} */
  let zoomMode = 'fit'
  let userScale = 1
  let current = 1
  let disposed = false
  let renderGen = 0
  let lastHostWidth = 0
  /** @type {Set<number>} */
  const rendered = new Set()
  /** @type {Map<number, number>} */
  const inflight = new Map()
  /** @type {Set<number>} */
  const visible = new Set()
  /** @type {Set<(state: { current: number, total: number, userScale: number }) => void>} */
  const listeners = new Set()

  /** CSS target width used only by「合适宽度」auto-fit. */
  const comfortTargetWidth = () => {
    const available = Math.max(280, host.clientWidth - 24)
    return Math.min(available * PDF_COMFORT_WIDTH_RATIO, PDF_COMFORT_PAGE_WIDTH)
  }

  /** Scale vs实际预览宽度 so the current page lands near comfortTargetWidth. */
  const computeFitScale = () => {
    const nativeW = nativeSizes[Math.max(0, current - 1)]?.width || nativeSizes[0].width
    if (!nativeW) return 1
    const actualWidth = nativeW * PDF_ACTUAL_PX_PER_POINT
    return clampPdfUserScale(comfortTargetWidth() / actualWidth)
  }

  const displaySize = (index) => {
    const native = nativeSizes[index]
    // userScale 1 = 实际预览宽度（96/72 CSS px per PDF point）.
    const scale = userScale * PDF_ACTUAL_PX_PER_POINT
    return {
      width: native.width * scale,
      height: native.height * scale,
      scale,
    }
  }

  const pageCssBox = (index) => {
    const sized = displaySize(index)
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3)
    const cssW = Math.max(1, Math.round(sized.width))
    const cssH = Math.max(1, Math.round(sized.height))
    // Bitmap maps 1:1 onto device pixels when CSS box = out / dpr.
    const outW = Math.max(1, Math.round(cssW * dpr))
    const outH = Math.max(1, Math.round(cssH * dpr))
    return { cssW: outW / dpr, cssH: outH / dpr, outW, outH, dpr, sized }
  }

  const applySlotSizes = () => {
    lastHostWidth = host.clientWidth
    for (let i = 0; i < total; i++) {
      const { cssW, cssH } = pageCssBox(i)
      slots[i].style.width = `${cssW}px`
      slots[i].style.height = `${cssH}px`
    }
  }

  const emitState = () => {
    opts.onReadingMeta?.({ kind: 'pdf', current, total })
    const state = { current, total, userScale }
    for (const cb of listeners) {
      try {
        cb(state)
      } catch {
        /* ignore subscriber errors */
      }
    }
  }

  const setCurrent = (n) => {
    const page = Math.min(total, Math.max(1, n))
    if (page === current) return
    current = page
    emitState()
  }

  const renderPage = async (pageNum) => {
    const gen = renderGen
    inflight.set(pageNum, gen)
    try {
      const page = await pdf.getPage(pageNum)
      if (disposed || gen !== renderGen) return

      const unscaled = page.getViewport({ scale: 1 })
      nativeSizes[pageNum - 1] = { width: unscaled.width, height: unscaled.height }
      const { cssW, cssH, outW, outH, dpr, sized } = pageCssBox(pageNum - 1)
      slots[pageNum - 1].style.width = `${cssW}px`
      slots[pageNum - 1].style.height = `${cssH}px`

      /**
       * Sharpness rules:
       * 1) Final bitmap must be exactly outW×outH with CSS = out/dpr (1:1 device
       *    pixels). Never leave an oversized buffer for the compositor to shrink.
       * 2) Zoomed out: rasterize ≥ 100% actual @ dpr, then mipmap down to out*.
       * 3) Zoomed in: mild supersample, then mipmap down (steeper AA edges).
       */
      const displayScale = sized.scale
      const actualScale = PDF_ACTUAL_PX_PER_POINT
      const targetScale = outW / Math.max(1, unscaled.width)
      let renderScale =
        displayScale < actualScale
          ? Math.max(targetScale, actualScale * dpr)
          : targetScale * PDF_SUPERSAMPLE
      const maxPixels = 16_000_000
      const approxW = unscaled.width * renderScale
      const approxH = unscaled.height * renderScale
      if (approxW * approxH > maxPixels) {
        renderScale *= Math.sqrt(maxPixels / (approxW * approxH))
      }
      // Never paint below the 1:1 device-pixel target when budget allows.
      if (renderScale < targetScale) renderScale = targetScale

      const viewport = page.getViewport({ scale: renderScale })
      const hi = document.createElement('canvas')
      hi.width = Math.max(1, Math.floor(viewport.width))
      hi.height = Math.max(1, Math.floor(viewport.height))
      const hiCtx = hi.getContext('2d', { alpha: false })
      if (hiCtx) {
        hiCtx.imageSmoothingEnabled = true
        hiCtx.imageSmoothingQuality = 'high'
      }
      await page.render({ canvasContext: hiCtx, viewport }).promise
      if (disposed || gen !== renderGen) return

      const canvas = canvasAtExactPixels(hi, outW, outH)
      canvas.className = 'pdf-page'
      canvas.style.width = `${cssW}px`
      canvas.style.height = `${cssH}px`
      stampWatermark(canvas, watermarkLabel)
      slots[pageNum - 1].replaceChildren(canvas)
      rendered.add(pageNum)
    } catch {
      /* page render cancelled / failed — leave slot empty for retry */
    } finally {
      if (inflight.get(pageNum) === gen) inflight.delete(pageNum)
    }
  }

  const scheduleRender = () => {
    if (disposed) return
    /** @type {Set<number>} */
    const want = new Set()
    const seed = visible.size > 0 ? visible : new Set([current])
    for (const p of seed) {
      for (let d = -PDF_NEAR_PAGES; d <= PDF_NEAR_PAGES; d++) {
        const n = p + d
        if (n >= 1 && n <= total) want.add(n)
      }
    }
    for (let d = -PDF_NEAR_PAGES; d <= PDF_NEAR_PAGES; d++) {
      const n = current + d
      if (n >= 1 && n <= total) want.add(n)
    }

    for (const p of [...rendered]) {
      if (!want.has(p)) {
        slots[p - 1].replaceChildren()
        rendered.delete(p)
      }
    }
    for (const p of want) {
      if (!rendered.has(p) && !inflight.has(p)) void renderPage(p)
    }
  }

  const scrollPageIntoView = (pageNum) => {
    const slot = slots[pageNum - 1]
    if (!slot) return
    // Align slot top with the host content top (host padding is 12px).
    host.scrollTop = Math.max(0, slot.offsetTop - 12)
  }

  /**
   * Current page = the slot with the largest visible area inside the host
   * viewport (not the page touching the top edge). Prefetch IO still uses a
   * large rootMargin and must not drive the toolbar number.
   */
  const updateCurrentFromScroll = () => {
    if (disposed || slots.length === 0) return
    const viewTop = host.scrollTop
    const viewBottom = viewTop + host.clientHeight
    let bestPage = current
    let bestVisible = -1
    for (let i = 0; i < slots.length; i++) {
      const top = slots[i].offsetTop
      const bottom = top + slots[i].offsetHeight
      if (bottom <= viewTop) continue
      if (top >= viewBottom) break
      const visible = Math.min(bottom, viewBottom) - Math.max(top, viewTop)
      // Prefer the later page on ties so a mostly-next-page view advances.
      if (visible > bestVisible || (visible === bestVisible && i + 1 > bestPage)) {
        bestVisible = visible
        bestPage = i + 1
      }
    }
    if (bestVisible >= 0) setCurrent(bestPage)
  }

  const reflowKeepPage = () => {
    if (disposed) return
    renderGen += 1
    rendered.clear()
    inflight.clear()
    for (const slot of slots) slot.replaceChildren()
    applySlotSizes()
    scrollPageIntoView(current)
    scheduleRender()
    emitState()
  }

  const gotoPage = (n) => {
    const page = Math.min(total, Math.max(1, Math.round(Number(n)) || 1))
    setCurrent(page)
    scrollPageIntoView(page)
    // Re-assert after layout/scroll; avoid IO snap-back to the previous page.
    updateCurrentFromScroll()
    setCurrent(page)
    scheduleRender()
  }

  const zoomIn = () => {
    zoomMode = 'manual'
    const next = clampPdfUserScale(userScale * PDF_USER_SCALE_FACTOR)
    if (next === userScale) return
    userScale = next
    reflowKeepPage()
  }

  const zoomOut = () => {
    zoomMode = 'manual'
    const next = clampPdfUserScale(userScale / PDF_USER_SCALE_FACTOR)
    if (next === userScale) return
    userScale = next
    reflowKeepPage()
  }

  const fitWidth = () => {
    zoomMode = 'fit'
    const next = computeFitScale()
    if (next === userScale) {
      scrollPageIntoView(current)
      emitState()
      return
    }
    userScale = next
    reflowKeepPage()
  }

  const setUserScale = (n) => {
    zoomMode = 'manual'
    const next = clampPdfUserScale(n)
    if (next === userScale) return
    userScale = next
    reflowKeepPage()
  }

  // Prefetch only — do not drive the toolbar page number from these ratios.
  const io =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              const pageNum = Number(/** @type {HTMLElement} */ (entry.target).dataset.page)
              if (!Number.isFinite(pageNum)) continue
              if (entry.isIntersecting) visible.add(pageNum)
              else visible.delete(pageNum)
            }
            scheduleRender()
          },
          {
            root: host,
            rootMargin: '150% 0px',
            threshold: [0, 0.01],
          },
        )
      : null
  for (const slot of slots) io?.observe(slot)

  const onScroll = () => {
    updateCurrentFromScroll()
  }
  host.addEventListener('scroll', onScroll, { passive: true })

  let resizeTimer = 0
  const ro =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          window.clearTimeout(resizeTimer)
          resizeTimer = window.setTimeout(() => {
            if (disposed) return
            if (Math.abs(host.clientWidth - lastHostWidth) < 2) return
            lastHostWidth = host.clientWidth
            // Only auto modes follow the pane; manual % stays at实际预览比例.
            if (zoomMode !== 'fit') return
            const next = computeFitScale()
            if (Math.abs(next - userScale) < 0.005) return
            userScale = next
            reflowKeepPage()
          }, 120)
        })
      : null
  ro?.observe(host)

  const onKey = (e) => {
    if (disposed) return
    if (isEditableKeyTarget(e.target)) return
    // Prefer keys when focus is in the viewer / reader chrome, or nowhere special.
    const active = document.activeElement
    const inViewer =
      !active ||
      active === document.body ||
      active === host ||
      host.contains(active) ||
      Boolean(active instanceof Element && active.closest('.reader-tools'))
    if (!inViewer) return

    const key = e.key
    const scrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth'
    if (key === 'PageDown' || (key === ' ' && !e.shiftKey)) {
      e.preventDefault()
      host.scrollBy({ top: Math.max(120, host.clientHeight * 0.9), behavior: scrollBehavior })
    } else if (key === 'PageUp' || (key === ' ' && e.shiftKey)) {
      e.preventDefault()
      host.scrollBy({ top: -Math.max(120, host.clientHeight * 0.9), behavior: scrollBehavior })
    } else if (key === 'Home') {
      e.preventDefault()
      gotoPage(1)
    } else if (key === 'End') {
      e.preventDefault()
      gotoPage(total)
    } else if (key === '+' || key === '=' || key === 'Add') {
      e.preventDefault()
      zoomIn()
    } else if (key === '-' || key === 'Subtract') {
      e.preventDefault()
      zoomOut()
    }
  }
  document.addEventListener('keydown', onKey)

  // Default to「合适宽度」(auto), not 100% actual — large pages would overflow.
  zoomMode = 'fit'
  userScale = computeFitScale()
  applySlotSizes()
  emitState()
  scheduleRender()

  // Refine non-uniform page sizes in the background (most PDFs are uniform).
  void (async () => {
    for (let n = 2; n <= total; n++) {
      if (disposed) return
      try {
        const page = await pdf.getPage(n)
        if (disposed) return
        const vp = page.getViewport({ scale: 1 })
        const prev = nativeSizes[n - 1]
        if (Math.abs(vp.width - prev.width) > 0.5 || Math.abs(vp.height - prev.height) > 0.5) {
          nativeSizes[n - 1] = { width: vp.width, height: vp.height }
          if (!rendered.has(n) && !inflight.has(n)) {
            const sized = displaySize(n - 1)
            slots[n - 1].style.width = `${Math.max(1, Math.round(sized.width))}px`
            slots[n - 1].style.height = `${Math.max(1, Math.round(sized.height))}px`
          }
        }
      } catch {
        /* ignore measure errors */
      }
    }
  })()

  /** @type {PdfReader} */
  const reader = {
    kind: 'pdf',
    getCurrent: () => current,
    getTotal: () => total,
    getUserScale: () => userScale,
    getZoomBounds: () => ({ min: PDF_USER_SCALE_MIN, max: PDF_USER_SCALE_MAX }),
    gotoPage,
    zoomIn,
    zoomOut,
    fitWidth,
    setUserScale,
    subscribe(cb) {
      listeners.add(cb)
      cb({ current, total, userScale })
      return () => listeners.delete(cb)
    },
    dispose() {
      if (disposed) return
      disposed = true
      document.removeEventListener('keydown', onKey)
      host.removeEventListener('scroll', onScroll)
      io?.disconnect()
      ro?.disconnect()
      window.clearTimeout(resizeTimer)
      renderGen += 1
      listeners.clear()
      rendered.clear()
      inflight.clear()
      visible.clear()
      host.classList.remove('is-pdf-reader')
      if (host._pdfReader === reader) host._pdfReader = null
      try {
        pdf.destroy()
      } catch {
        /* ignore */
      }
    },
  }

  host._pdfReader = reader
  host._previewMetaDispose = () => reader.dispose()
  try {
    host.focus({ preventScroll: true })
  } catch {
    /* ignore */
  }
  return reader
}

/** Render DOCX via docx-preview with a CSS watermark overlay. */
export async function renderDocxPreview(host, url, watermarkLabel = '内部预览', opts = {}) {
  disposePreviewMeta(host)
  previewStatus(host, '加载中…')
  const docx = await loadDocxPreview()
  const res = await fetch(url, { credentials: 'same-origin' })
  if (res.status === 401) throw new AuthRequiredError()
  if (!res.ok) throw new Error('read_failed')
  const buf = await res.arrayBuffer()

  host.replaceChildren()
  host.classList.add('is-office')
  const shell = document.createElement('div')
  shell.className = 'office-shell'
  const body = document.createElement('div')
  body.className = 'office-docx'
  shell.appendChild(body)
  host.appendChild(shell)
  mountCssWatermark(shell, watermarkLabel)

  await docx.renderAsync(buf, body, null, {
    className: 'docx',
    inWrapper: true,
    ignoreWidth: false,
    breakPages: true,
  })

  const pages = findDocxPageEls(body)
  if (pages.length > 0) {
    host._previewMetaDispose = mountScrollPageMeta(shell, pages, {
      kind: 'docx',
      onReadingMeta: opts.onReadingMeta,
    })
  } else {
    opts.onReadingMeta?.({ kind: 'docx', label: 'Word' })
  }
}

/** Render XLSX as HTML tables with sheet tabs + CSS watermark. */
export async function renderSpreadsheetPreview(host, url, watermarkLabel = '内部预览', opts = {}) {
  disposePreviewMeta(host)
  previewStatus(host, '加载中…')
  const XLSX = await loadXlsx()
  const res = await fetch(url, { credentials: 'same-origin' })
  if (res.status === 401) throw new AuthRequiredError()
  if (!res.ok) throw new Error('read_failed')
  const buf = await res.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array', cellStyles: false })
  const names = wb.SheetNames || []
  if (names.length === 0) throw new Error('empty_workbook')

  host.replaceChildren()
  host.classList.add('is-office')
  const shell = document.createElement('div')
  shell.className = 'office-shell office-sheet-shell'
  const tabs = document.createElement('div')
  tabs.className = 'sheet-tabs'
  tabs.setAttribute('role', 'tablist')
  const pane = document.createElement('div')
  pane.className = 'sheet-pane'
  shell.appendChild(tabs)
  shell.appendChild(pane)
  host.appendChild(shell)
  mountCssWatermark(shell, watermarkLabel)

  let active = names[0]

  const paint = (name) => {
    active = name
    for (const btn of tabs.querySelectorAll('button')) {
      const on = btn.dataset.sheet === name
      btn.classList.toggle('is-active', on)
      btn.setAttribute('aria-selected', on ? 'true' : 'false')
    }
    const sheet = wb.Sheets[name]
    const html = XLSX.utils.sheet_to_html(sheet, { editable: false, id: 'sheet-preview' })
    pane.innerHTML = html
    const table = pane.querySelector('table')
    if (table) table.classList.add('sheet-table')
    const idx = names.indexOf(name)
    opts.onReadingMeta?.({
      kind: 'xlsx',
      current: idx >= 0 ? idx + 1 : 1,
      total: names.length,
    })
  }

  for (const name of names) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'sheet-tab'
    btn.dataset.sheet = name
    btn.setAttribute('role', 'tab')
    btn.textContent = name
    btn.addEventListener('click', () => paint(name))
    tabs.appendChild(btn)
  }
  paint(active)
}

/**
 * Dispatch preview by file kind (pdf / docx / xlsx).
 * @param {HTMLElement} host
 * @param {{ id: string, originalName?: string, mimeType?: string }} file
 * @param {string | {
 *   watermarkLabel?: string,
 *   onReadingMeta?: ReadingMetaHandler,
 *   onPdfReader?: (reader: PdfReader | null) => void,
 * }} [watermarkOrOpts]
 * @returns {Promise<PdfReader | null>}
 */
export async function openPreview(host, file, watermarkOrOpts = '内部预览') {
  const opts =
    typeof watermarkOrOpts === 'string' || watermarkOrOpts == null
      ? { watermarkLabel: watermarkOrOpts || '内部预览' }
      : watermarkOrOpts
  const watermarkLabel = opts.watermarkLabel || '内部预览'
  const renderOpts = { onReadingMeta: opts.onReadingMeta }

  disposePreviewMeta(host)
  disposePdfReader(host)
  host.classList.remove('is-office', 'is-pdf-reader')
  lockPreviewExfiltration(host)
  const kind = filePreviewKind(file)
  const url = contentUrl(file.id)
  // Catch idle session expiry before PDF.js (opaque 401) or Office fetches.
  await assertSessionAlive()
  if (kind === 'pdf') {
    const reader = await renderPdfPages(host, url, watermarkLabel, renderOpts)
    opts.onPdfReader?.(reader)
    return reader
  }
  opts.onPdfReader?.(null)
  if (kind === 'docx') {
    await renderDocxPreview(host, url, watermarkLabel, renderOpts)
    return null
  }
  if (kind === 'xlsx') {
    await renderSpreadsheetPreview(host, url, watermarkLabel, renderOpts)
    return null
  }
  throw new Error('unsupported_preview')
}

export function clearPdfPages(host) {
  disposePreviewMeta(host)
  disposePdfReader(host)
  host.classList.remove('is-office', 'is-pdf-reader')
  host.replaceChildren()
}

export function clearPreview(host) {
  clearPdfPages(host)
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
