import fs from 'node:fs'
import { config } from '../config.js'

/** Branding shown in topbar / titles. */
export type BrandSettings = {
  title: string
  /** data:image/...; empty = no custom logo */
  logoDataUrl: string
}

/** Reader / preview preferences. */
export type ReaderSettings = {
  /** Empty string = fall back to WATERMARK_LABEL env. */
  watermarkLabel: string
}

/**
 * Persisted app settings. Add new top-level groups as needed;
 * unknown keys in old files are kept; missing keys fill from defaults.
 */
export type AppSettings = {
  version: 1
  brand: BrandSettings
  reader: ReaderSettings
}

export type SettingsPatch = {
  brand?: Partial<BrandSettings>
  reader?: Partial<ReaderSettings>
}

const MAX_LOGO_DATA_URL = 300_000

export const DEFAULT_SETTINGS: AppSettings = {
  version: 1,
  brand: {
    title: 'secret-file-browser',
    logoDataUrl: '',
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

function normalizeLogo(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const s = raw.trim()
  if (!s) return ''
  if (s.length > MAX_LOGO_DATA_URL) {
    throw new Error('logo_too_large')
  }
  if (!/^data:image\/(png|jpeg|jpg|gif|webp|svg\+xml);base64,/i.test(s)) {
    throw new Error('invalid_logo')
  }
  return s
}

function mergeKnown(raw: unknown): AppSettings {
  const base: AppSettings = structuredClone(DEFAULT_SETTINGS)
  if (!isPlainObject(raw)) return base

  if (isPlainObject(raw.brand)) {
    const title = clampString(raw.brand.title, 80)
    if (title !== undefined) base.brand.title = title.trim() || DEFAULT_SETTINGS.brand.title
    if (typeof raw.brand.logoDataUrl === 'string') {
      try {
        base.brand.logoDataUrl = normalizeLogo(raw.brand.logoDataUrl) ?? ''
      } catch {
        base.brand.logoDataUrl = ''
      }
    }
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

/** Settings as stored (watermark may be empty → env fallback). */
export function getSettings(): AppSettings {
  return mergeKnown(readRaw())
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
  settings: AppSettings
  effective: { watermarkLabel: string }
} {
  return { settings: getSettings(), effective: getEffectiveSettings() }
}

export function patchSettings(patch: SettingsPatch): {
  settings: AppSettings
  effective: { watermarkLabel: string }
} {
  const current = getSettings()
  const next: AppSettings = structuredClone(current)

  if (patch.brand) {
    if (patch.brand.title !== undefined) {
      const title = clampString(patch.brand.title, 80)
      if (title === undefined) throw new Error('invalid_title')
      next.brand.title = title.trim() || DEFAULT_SETTINGS.brand.title
    }
    if (patch.brand.logoDataUrl !== undefined) {
      next.brand.logoDataUrl = normalizeLogo(patch.brand.logoDataUrl) ?? ''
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
