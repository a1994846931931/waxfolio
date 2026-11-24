import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

/** reamkit CDN prefix used by `remoteFontProvider` / `fetchFontSet`. */
const CDN_PREFIX = 'https://cdn.jsdelivr.net/npm/'

type FontFetchResult = {
  ok: boolean
  arrayBuffer: () => Promise<ArrayBuffer>
}

/**
 * Map a reamkit jsDelivr font URL to a file inside `@expo-google-fonts/*`
 * packages installed with this app (offline / no CDN egress).
 */
export function resolveLocalExpoFontPath(url: string): string | null {
  if (!url.startsWith(CDN_PREFIX)) return null
  const rest = url.slice(CDN_PREFIX.length)
  // @expo-google-fonts/arimo[@x.y.z]/path
  const m = /^(@expo-google-fonts\/[^@/]+)(?:@[^/]+)?\/(.+)$/i.exec(rest)
  if (!m) return null
  const pkg = m[1]
  const rel = m[2]
  let pkgRoot: string
  try {
    pkgRoot = path.dirname(require.resolve(`${pkg}/package.json`))
  } catch {
    return null
  }

  const direct = path.join(pkgRoot, rel)
  if (fs.existsSync(direct)) return direct

  // Non-nested CDN leaf (e.g. arimo/Arimo_400Regular.ttf) → 400Regular/…
  const base = path.basename(rel)
  const variantMatch = /_(400Regular(?:_Italic)?|700Bold(?:_Italic)?)\.ttf$/i.exec(base)
  if (!rel.includes('/') && variantMatch) {
    const nested = path.join(pkgRoot, variantMatch[1], base)
    if (fs.existsSync(nested)) return nested
  }
  return null
}

/**
 * Injectable `fontFetch` for reamkit: serve vendored Expo Google Fonts from
 * node_modules. Never hits the network. Missing files → ok:false so reamkit
 * can degrade optional faces; required faces still throw CONVERT_FAILED.
 */
export async function localReamFontFetch(url: string): Promise<FontFetchResult> {
  const file = resolveLocalExpoFontPath(url)
  if (!file) {
    return {
      ok: false,
      arrayBuffer: async () => new ArrayBuffer(0),
    }
  }
  const buf = fs.readFileSync(file)
  const copy = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  return {
    ok: true,
    arrayBuffer: async () => copy,
  }
}
