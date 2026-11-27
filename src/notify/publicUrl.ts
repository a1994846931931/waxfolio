import { config } from '../config.js'

/** Absolute public URL: BASE_URL + PUBLIC_PATH_PREFIX + path (+ optional query). */
export function buildPublicUrl(pathAndQuery: string): string {
  const base = config.baseUrl.replace(/\/$/, '')
  const prefix = config.publicPathPrefix || ''
  let path = String(pathAndQuery || '').trim() || '/'
  if (!path.startsWith('/')) path = `/${path}`
  return `${base}${prefix}${path}`
}

/** Deep link into workspace admin UI with `?ws=` (matches frontend switcher). */
export function buildWorkspaceAdminUrl(workspaceId: string): string {
  const id = String(workspaceId || '').trim()
  const q = id ? `?ws=${encodeURIComponent(id)}` : ''
  return buildPublicUrl(`/admin${q}`)
}

/** Deep link into reader home with `?ws=` (matches frontend switcher). */
export function buildWorkspaceReaderUrl(workspaceId: string): string {
  const id = String(workspaceId || '').trim()
  const q = id ? `?ws=${encodeURIComponent(id)}` : ''
  return buildPublicUrl(`/${q}`)
}

/**
 * Deep link into a document on the reader home.
 * `d` is the file id (nanoid short code). Link does not grant access.
 */
export function buildDocumentReaderUrl(workspaceId: string, fileId: string): string {
  const ws = String(workspaceId || '').trim()
  const d = String(fileId || '').trim()
  const params = new URLSearchParams()
  if (ws) params.set('ws', ws)
  if (d) params.set('d', d)
  const q = params.toString()
  return buildPublicUrl(q ? `/?${q}` : '/')
}

/** Product mark for WeCom card source icon (PNG preferred by clients). */
export function buildProductMarkUrl(): string {
  return buildPublicUrl('/assets/logo-square-640.png')
}

/** Whether a target URL is allowed for the open-browser bridge (same site only). */
export function isAllowedAppUrl(raw: string): boolean {
  const target = String(raw || '').trim()
  if (!target) return false
  let parsed: URL
  try {
    parsed = new URL(target)
  } catch {
    return false
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
  const originBase = config.baseUrl.replace(/\/$/, '')
  let allowed: URL
  try {
    allowed = new URL(originBase)
  } catch {
    return false
  }
  if (parsed.origin !== allowed.origin) return false
  const prefix = config.publicPathPrefix || ''
  if (prefix && !parsed.pathname.startsWith(prefix) && parsed.pathname !== prefix) {
    return false
  }
  return true
}

/**
 * Card button URL: WeCom opens this in its webview; page prompts copying the real app URL.
 */
export function buildOpenBrowserBridgeUrl(targetUrl: string): string {
  const target = String(targetUrl || '').trim()
  return buildPublicUrl(`/open-browser?u=${encodeURIComponent(target)}`)
}
