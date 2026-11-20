import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { config } from '../config.js'
import {
  buildOpenBrowserBridgeUrl,
  buildPublicUrl,
  buildWorkspaceAdminUrl,
  buildWorkspaceReaderUrl,
  isAllowedAppUrl,
} from './publicUrl.js'

describe('buildPublicUrl', () => {
  it('joins base, prefix, and path', () => {
    const url = buildPublicUrl('/admin')
    assert.ok(url.startsWith(config.baseUrl.replace(/\/$/, '')))
    assert.match(url, /\/admin$/)
    if (config.publicPathPrefix) {
      assert.ok(url.includes(config.publicPathPrefix))
    }
  })
})

describe('buildWorkspaceAdminUrl', () => {
  it('includes ws query', () => {
    const url = buildWorkspaceAdminUrl('ws-1')
    assert.match(url, /\/admin\?ws=ws-1$/)
  })
})

describe('buildWorkspaceReaderUrl', () => {
  it('includes ws query on home', () => {
    const url = buildWorkspaceReaderUrl('ws-1')
    assert.match(url, /\/\?ws=ws-1$/)
  })
})

describe('buildOpenBrowserBridgeUrl', () => {
  it('wraps target in open-browser bridge', () => {
    const target = buildPublicUrl('/')
    const bridge = buildOpenBrowserBridgeUrl(target)
    assert.match(bridge, /\/open-browser\?u=/)
    assert.ok(bridge.includes(encodeURIComponent(target)))
  })
})

describe('isAllowedAppUrl', () => {
  it('allows same-origin app urls', () => {
    assert.equal(isAllowedAppUrl(buildPublicUrl('/')), true)
    assert.equal(isAllowedAppUrl(buildWorkspaceAdminUrl('default')), true)
  })

  it('rejects foreign origins', () => {
    assert.equal(isAllowedAppUrl('https://evil.example/phish'), false)
    assert.equal(isAllowedAppUrl('javascript:alert(1)'), false)
  })
})
