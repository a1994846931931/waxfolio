/** Shared helpers for reader + admin pages. */

export function publicPrefix() {
  const path = location.pathname.replace(/\/+$/, '')
  if (!path || path === '/') return ''
  if (path.endsWith('/index.html')) return path.slice(0, -'/index.html'.length)
  if (path.endsWith('/admin.html')) return path.slice(0, -'/admin.html'.length)
  if (path.endsWith('/admin')) return path.slice(0, -'/admin'.length)
  return path
}

export function apiUrl(suffix = '') {
  const p = publicPrefix()
  return `${p}/api/files${suffix}`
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

export async function listFiles() {
  const res = await fetch(apiUrl(''))
  if (!res.ok) throw new Error('list_failed')
  const data = await res.json()
  return data.files || []
}

export async function uploadPdf(file) {
  const body = new FormData()
  body.append('file', file)
  const res = await fetch(apiUrl(''), { method: 'POST', body })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'upload_failed')
  return data.file
}

export async function deleteFile(id) {
  const res = await fetch(apiUrl(`/${id}`), { method: 'DELETE' })
  if (!res.ok && res.status !== 204) throw new Error('delete_failed')
}

export function contentUrl(id) {
  return apiUrl(`/${id}/content`)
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
