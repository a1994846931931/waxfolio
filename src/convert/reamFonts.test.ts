import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveLocalExpoFontPath } from './reamFonts.js'

test('resolveLocalExpoFontPath maps arimo non-nested CDN leaf', () => {
  const p = resolveLocalExpoFontPath(
    'https://cdn.jsdelivr.net/npm/@expo-google-fonts/arimo/Arimo_400Regular.ttf',
  )
  assert.ok(p)
  assert.match(p!, /Arimo_400Regular\.ttf$/)
})

test('resolveLocalExpoFontPath maps noto-sans-sc nested path', () => {
  const p = resolveLocalExpoFontPath(
    'https://cdn.jsdelivr.net/npm/@expo-google-fonts/noto-sans-sc/400Regular/NotoSansSC_400Regular.ttf',
  )
  assert.ok(p)
  assert.match(p!, /NotoSansSC_400Regular\.ttf$/)
})

test('resolveLocalExpoFontPath returns null for unknown urls', () => {
  assert.equal(resolveLocalExpoFontPath('https://example.com/x.ttf'), null)
})
