import fs from 'node:fs'
import { config } from '../config.js'

/** Branding shown in topbar / titles. Logo bytes live in data/brand/logo.png. */
export type BrandSettings = {
  title: string
}

/** Reader / preview preferences. */
export type ReaderSettings = {
  /** Empty string = fall back to WATERMARK_LABEL env. */
  watermarkLabel: string
}

/**
 * Persisted app settings. Add new top-level groups as needed;
 * unknown keys in old files are kept; missing keys fill from defaults.
 * Logo is not stored here — see config.logoPath.
 */
export type AppSettings = {
  version: 1
  brand: BrandSettings
  reader: ReaderSettings
}

/** API-facing brand (logo as URL, not embedded bytes). */
export type BrandPublic = BrandSettings & {
  /** Absolute-path URL under the app, e.g. /api/settings/logo?v=… ; empty = none. */
  logoUrl: string
}

export type AppSettingsPublic = {
  version: 1
  brand: BrandPublic
  reader: ReaderSettings
}

/**
 * Patch shape. `logoDataUrl` is a one-shot upload vehicle (decoded to disk, never persisted in JSON).
 * Pass empty string to clear the logo file.
 */
export type SettingsPatch = {
  brand?: Partial<BrandSettings> & { logoDataUrl?: string }
  reader?: Partial<ReaderSettings>
}

/** ~200KB decoded — 128×128 PNG is tiny; leave headroom for rare larger sources. */
const MAX_LOGO_BYTES = 200_000

export const DEFAULT_SETTINGS: AppSettings = {
  version: 1,
  brand: {
    title: 'secret-file-browser',
  },
  reader: {
    watermarkLabel: '',
  },
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function clampString(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined
  return v.slice(0, max)
}

function mergeKnown(raw: unknown): AppSettings {
  const base: AppSettings = structuredClone(DEFAULT_SETTINGS)
  if (!isPlainObject(raw)) return base

  if (isPlainObject(raw.brand)) {
    const title = clampString(raw.brand.title, 80)
    if (title !== undefined) base.brand.title = title.trim() || DEFAULT_SETTINGS.brand.title
  }

  if (isPlainObject(raw.reader)) {
    const wm = clampString(raw.reader.watermarkLabel, 80)
    if (wm !== undefined) base.reader.watermarkLabel = wm.trim()
  }

  return base
}

function readRaw(): unknown {
  try {
    if (!fs.existsSync(config.settingsPath)) return null
    return JSON.parse(fs.readFileSync(config.settingsPath, 'utf8'))
  } catch {
    return null
  }
}

function writeDoc(doc: AppSettings): void {
  const tmp = `${config.settingsPath}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(doc, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, config.settingsPath)
}

function parseLogoDataUrl(raw: string): Buffer {
  const s = raw.trim()
  if (!s) return Buffer.alloc(0)
  const m = /^data:image\/(png|jpeg|jpg|gif|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(s)
  if (!m) throw new Error('invalid_logo')
  const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64')
  if (!buf.length) throw new Error('invalid_logo')
  if (buf.length > MAX_LOGO_BYTES) throw new Error('logo_too_large')
  return buf
}

function writeLogoFile(buf: Buffer): void {
  fs.mkdirSync(config.brandDir, { recursive: true })
  const tmp = `${config.logoPath}.${process.pid}.tmp`
  fs.writeFileSync(tmp, buf)
  fs.renameSync(tmp, config.logoPath)
}

export function clearLogoFile(): void {
  try {
    if (fs.existsSync(config.logoPath)) fs.unlinkSync(config.logoPath)
  } catch {
    /* ignore */
  }
}

export function logoFileExists(): boolean {
  try {
    return fs.existsSync(config.logoPath) && fs.statSync(config.logoPath).isFile()
  } catch {
    return false
  }
}

/** Cache-busted path for <img src>; empty when no logo on disk. */
export function getLogoUrl(): string {
  if (!logoFileExists()) return ''
  try {
    const v = Math.floor(fs.statSync(config.logoPath).mtimeMs)
    return `/api/settings/logo?v=${v}`
  } catch {
    return '/api/settings/logo'
  }
}

/**
 * One-time migration: pull legacy brand.logoDataUrl out of settings.json onto disk.
 */
function migrateLegacyLogoDataUrl(): void {
  const raw = readRaw()
  if (!isPlainObject(raw) || !isPlainObject(raw.brand)) return
  if (typeof raw.brand.logoDataUrl !== 'string' || !raw.brand.logoDataUrl.trim()) return

  try {
    if (!logoFileExists()) {
      const buf = parseLogoDataUrl(raw.brand.logoDataUrl)
      if (buf.length) writeLogoFile(buf)
    }
  } catch (e) {
    console.warn('[settings] legacy logoDataUrl migration skipped:', e)
  }

  const next = mergeKnown(raw)
  writeDoc(next)
}

let migrated = false
function ensureMigrated(): void {
  if (migrated) return
  migrated = true
  try {
    migrateLegacyLogoDataUrl()
  } catch (e) {
    console.warn('[settings] migration failed:', e)
  }
}

/** Settings as stored (watermark may be empty → env fallback). */
export function getSettings(): AppSettings {
  ensureMigrated()
  return mergeKnown(readRaw())
}

export function toPublicSettings(s: AppSettings = getSettings()): AppSettingsPublic {
  return {
    version: 1,
    brand: {
      title: s.brand.title,
      logoUrl: getLogoUrl(),
    },
    reader: { ...s.reader },
  }
}

/** Resolved values for UI (env fallbacks applied). */
export function getEffectiveSettings(): {
  watermarkLabel: string
} {
  const s = getSettings()
  return {
    watermarkLabel: s.reader.watermarkLabel.trim() || config.watermarkLabel || '内部预览',
  }
}

/** Public payload: stored settings + effective overlays. */
export function getSettingsResponse(): {
  settings: AppSettingsPublic
  effective: { watermarkLabel: string }
} {
  return { settings: toPublicSettings(), effective: getEffectiveSettings() }
}

export function patchSettings(patch: SettingsPatch): {
  settings: AppSettingsPublic
  effective: { watermarkLabel: string }
} {
  ensureMigrated()
  const current = getSettings()
  const next: AppSettings = structuredClone(current)

  if (patch.brand) {
    if (patch.brand.title !== undefined) {
      const title = clampString(patch.brand.title, 80)
      if (title === undefined) throw new Error('invalid_title')
      next.brand.title = title.trim() || DEFAULT_SETTINGS.brand.title
    }
    if (patch.brand.logoDataUrl !== undefined) {
      const raw = patch.brand.logoDataUrl
      if (typeof raw !== 'string') throw new Error('invalid_logo')
      if (!raw.trim()) {
        clearLogoFile()
      } else {
        writeLogoFile(parseLogoDataUrl(raw))
      }
    }
  }

  if (patch.reader) {
    if (patch.reader.watermarkLabel !== undefined) {
      const wm = clampString(patch.reader.watermarkLabel, 80)
      if (wm === undefined) throw new Error('invalid_watermark')
      next.reader.watermarkLabel = wm.trim()
    }
  }

  writeDoc(next)
  return getSettingsResponse()
}
