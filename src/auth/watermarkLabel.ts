import type { AuthMode, AuthUser } from './types.js'

/**
 * Preview watermark for the current viewer.
 * Logged-in (non-open) users: "姓名 · id"; otherwise the site default.
 */
export function resolveViewerWatermarkLabel(
  siteDefault: string,
  opts: { mode: AuthMode; user: AuthUser | null | undefined },
): string {
  const fallback = (siteDefault || '').trim() || '内部预览'
  if (opts.mode === 'open') return fallback
  const user = opts.user
  if (!user) return fallback

  const name = String(user.displayName || '').trim()
  const id = String(user.id || '').trim()
  if (name && id && name !== id) return `${name} · ${id}`
  return name || id || fallback
}
