import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEFAULT_MEMBER_ADDED_TEMPLATE,
  DEFAULT_WELCOME_TEMPLATE,
  DEFAULT_WORKSPACE_ADMIN_REVOKED_TEMPLATE,
  DEFAULT_WORKSPACE_ADMIN_TEMPLATE,
  renderTemplate,
  resolveMemberAddedTemplate,
  resolveWelcomeTemplate,
  resolveWorkspaceAdminRevokedTemplate,
  resolveWorkspaceAdminTemplate,
} from './templates.js'

describe('renderTemplate', () => {
  it('replaces known placeholders', () => {
    const out = renderTemplate('您好 {displayName}，区「{workspaceName}」', {
      displayName: '张三',
      workspaceName: '研发',
    })
    assert.equal(out, '您好 张三，区「研发」')
  })

  it('clears unknown placeholders', () => {
    assert.equal(renderTemplate('a{unknown}b', {}), 'ab')
  })

  it('supports default admin template', () => {
    const out = renderTemplate(DEFAULT_WORKSPACE_ADMIN_TEMPLATE, {
      displayName: '王五',
      workspaceName: '默认工作区',
    })
    assert.match(out, /王五/)
    assert.match(out, /默认工作区/)
  })
})

describe('resolveWorkspaceAdminTemplate', () => {
  it('uses default when override empty', () => {
    assert.equal(resolveWorkspaceAdminTemplate(''), DEFAULT_WORKSPACE_ADMIN_TEMPLATE)
    assert.equal(resolveWorkspaceAdminTemplate(null), DEFAULT_WORKSPACE_ADMIN_TEMPLATE)
  })

  it('uses override when set', () => {
    assert.equal(resolveWorkspaceAdminTemplate('自定义 {userId}'), '自定义 {userId}')
  })
})

describe('resolveWelcomeTemplate', () => {
  it('uses default and renders placeholders', () => {
    assert.equal(resolveWelcomeTemplate(''), DEFAULT_WELCOME_TEMPLATE)
    const out = renderTemplate(DEFAULT_WELCOME_TEMPLATE, {
      displayName: '李四',
      appTitle: '加密文件阅读器',
    })
    assert.match(out, /李四/)
    assert.match(out, /加密文件阅读器/)
  })
})

describe('resolveMemberAddedTemplate', () => {
  it('uses default and renders placeholders', () => {
    assert.equal(resolveMemberAddedTemplate(''), DEFAULT_MEMBER_ADDED_TEMPLATE)
    const out = renderTemplate(DEFAULT_MEMBER_ADDED_TEMPLATE, {
      displayName: '赵六',
      workspaceName: '法务',
    })
    assert.match(out, /赵六/)
    assert.match(out, /法务/)
  })
})

describe('resolveWorkspaceAdminRevokedTemplate', () => {
  it('uses default and renders placeholders', () => {
    assert.equal(
      resolveWorkspaceAdminRevokedTemplate(''),
      DEFAULT_WORKSPACE_ADMIN_REVOKED_TEMPLATE,
    )
    const out = renderTemplate(DEFAULT_WORKSPACE_ADMIN_REVOKED_TEMPLATE, {
      displayName: '钱七',
      workspaceName: '合规',
    })
    assert.match(out, /钱七/)
    assert.match(out, /合规/)
  })
})
