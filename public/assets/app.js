/** Shared helpers for reader + admin pages. */

/** Product identity (About / copyright). Site display name is separate in settings.brand.title. */
export const PRODUCT_NAME = 'waxfolio'
export const PRODUCT_TAGLINE = 'a sealed reader'
/** Default mark (folio + seal); superseded by settings brand logo when set. */
export const PRODUCT_LOGO_PATH = './assets/favicon.svg'
/** Shown in About; keep in sync with package.json when bumping. */
export const APP_VERSION = '0.5.0'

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

/** @type {object[]|null} */
let cachedWorkspaces = null

export async function listWorkspaces(opts = {}) {
  const params = new URLSearchParams()
  if (opts.includeArchived) params.set('includeArchived', '1')
  const qs = params.toString()
  const res = await fetch(workspacesApiUrl(qs ? `?${qs}` : ''), {
    credentials: 'same-origin',
  })
  if (!res.ok) throw new Error('workspaces_list_failed')
  const data = await res.json()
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
  const data = await res.json().catch(() => ({}))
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

/** Transient status line — clears itself so it does not compete for attention. */
export function flashStatus(el, text, isError = false, ms = 3200) {
  if (!el) return
  el.textContent = text || ''
  el.classList.toggle('is-error', !!isError)
  const token = String(Date.now())
  el.dataset.flashToken = token
  if (!text) return
  window.setTimeout(() => {
    if (el.dataset.flashToken !== token) return
    el.textContent = ''
    el.classList.remove('is-error')
  }, ms)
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

function isAccountOrSettingsPath(path = location.pathname) {
  return /\/(me|me\.html|settings|settings\.html)\/?$/.test(String(path || '').split('?')[0])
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
  const res = await fetch(apiUrl(qs ? `?${qs}` : ''), { credentials: 'same-origin' })
  const data = await res.json().catch(() => ({}))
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
  const data = await res.json().catch(() => ({}))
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
  const res = await fetch(apiUrl(`/${id}`))
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'get_failed')
  return data.file
}

/** Humanize upload / classify error codes from POST /api/files. */
export function uploadErrorMessage(code) {
  switch (String(code || '')) {
    case 'legacy_format':
      return '旧格式（.doc / .xls）不支持，请另存为 .docx / .xlsx'
    case 'unsupported_type':
      return '仅支持 PDF / DOCX / XLSX'
    case 'pdf_only':
      return '仅支持 PDF / DOCX / XLSX'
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
export const FILE_ICO = bi('file-earmark-pdf-fill', 'tree-glyph file-ico')
export const FILE_ICO_PDF = FILE_ICO
export const FILE_ICO_DOCX = bi('file-earmark-word-fill', 'tree-glyph file-ico file-ico-docx')
export const FILE_ICO_XLSX = bi('file-earmark-excel-fill', 'tree-glyph file-ico file-ico-xlsx')
export const PLUS_ICO = bi('plus-lg', 'ui-ico')
export const REFRESH_ICO = bi('arrow-clockwise', 'ui-ico')
export const THREE_DOTS_ICO = bi('three-dots', 'ui-ico')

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
      resolve(ok)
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
    confirmBtn.focus()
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

function previewStatus(host, text) {
  host.replaceChildren()
  const status = document.createElement('div')
  status.className = 'pdf-status'
  status.textContent = text
  host.appendChild(status)
}

function mountCssWatermark(shell, watermarkLabel) {
  const mark = document.createElement('div')
  mark.className = 'office-watermark'
  mark.setAttribute('aria-hidden', 'true')
  const text = `${watermarkLabel || '内部预览'} · ${new Date().toLocaleString()}`
  // Enough tiles for tall scrolled docs without measuring the full content height.
  for (let i = 0; i < 48; i++) {
    const span = document.createElement('span')
    span.textContent = text
    mark.appendChild(span)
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

/** Render PDF pages to canvas, then stamp watermark into each bitmap. */
export async function renderPdfPages(host, url, watermarkLabel = '内部预览') {
  previewStatus(host, '加载中…')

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

/** Render DOCX via docx-preview with a CSS watermark overlay. */
export async function renderDocxPreview(host, url, watermarkLabel = '内部预览') {
  previewStatus(host, '加载中…')
  const docx = await loadDocxPreview()
  const res = await fetch(url, { credentials: 'same-origin' })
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
}

/** Render XLSX as HTML tables with sheet tabs + CSS watermark. */
export async function renderSpreadsheetPreview(host, url, watermarkLabel = '内部预览') {
  previewStatus(host, '加载中…')
  const XLSX = await loadXlsx()
  const res = await fetch(url, { credentials: 'same-origin' })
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
 * @param {string} [watermarkLabel]
 */
export async function openPreview(host, file, watermarkLabel = '内部预览') {
  host.classList.remove('is-office')
  const kind = filePreviewKind(file)
  const url = contentUrl(file.id)
  if (kind === 'pdf') {
    await renderPdfPages(host, url, watermarkLabel)
    return
  }
  if (kind === 'docx') {
    await renderDocxPreview(host, url, watermarkLabel)
    return
  }
  if (kind === 'xlsx') {
    await renderSpreadsheetPreview(host, url, watermarkLabel)
    return
  }
  throw new Error('unsupported_preview')
}

export function clearPdfPages(host) {
  host.classList.remove('is-office')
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
