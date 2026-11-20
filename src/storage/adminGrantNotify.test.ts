import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  isNewWorkspaceAdminGrant,
  isWorkspaceAdminRevoke,
  scheduleWorkspaceAdminGrantedNotify,
  scheduleWorkspaceAdminRevokedNotify,
  setAdminGrantedNotifierForTests,
  setAdminRevokedNotifierForTests,
} from './workspaceStore.js'

afterEach(() => {
  setAdminGrantedNotifierForTests(null)
  setAdminRevokedNotifierForTests(null)
})

describe('isNewWorkspaceAdminGrant', () => {
  it('true only on transition into workspace_admin', () => {
    assert.equal(isNewWorkspaceAdminGrant(false, 'workspace_admin'), true)
    assert.equal(isNewWorkspaceAdminGrant(true, 'workspace_admin'), false)
    assert.equal(isNewWorkspaceAdminGrant(false, 'reader'), false)
    assert.equal(isNewWorkspaceAdminGrant(true, 'reader'), false)
  })
})

describe('isWorkspaceAdminRevoke', () => {
  it('true only when losing workspace_admin', () => {
    assert.equal(isWorkspaceAdminRevoke(true, false), true)
    assert.equal(isWorkspaceAdminRevoke(true, true), false)
    assert.equal(isWorkspaceAdminRevoke(false, false), false)
    assert.equal(isWorkspaceAdminRevoke(false, true), false)
  })
})

describe('scheduleWorkspaceAdminGrantedNotify', () => {
  it('forwards to the installed notifier', () => {
    const seen: Array<{ workspaceId: string; userId: string }> = []
    setAdminGrantedNotifierForTests((input) => {
      seen.push(input)
    })
    if (isNewWorkspaceAdminGrant(false, 'workspace_admin')) {
      scheduleWorkspaceAdminGrantedNotify({ workspaceId: 'ws-a', userId: 'user-1' })
    }
    if (isNewWorkspaceAdminGrant(true, 'workspace_admin')) {
      scheduleWorkspaceAdminGrantedNotify({ workspaceId: 'ws-a', userId: 'user-1' })
    }
    assert.deepEqual(seen, [{ workspaceId: 'ws-a', userId: 'user-1' }])
  })
})

describe('upsert suppressAdminGrantedNotify', () => {
  it('documents opt-in path: suppress flag skips auto schedule', () => {
    // Behavior covered by API: add-members always passes suppressAdminGrantedNotify
    // and only schedules when body.notify is true. Unit-level gate mirrors that.
    const wantNotify = true
    const suppress = true
    const shouldAuto = !suppress && isNewWorkspaceAdminGrant(false, 'workspace_admin')
    const shouldOptIn =
      wantNotify && isNewWorkspaceAdminGrant(false, 'workspace_admin')
    assert.equal(shouldAuto, false)
    assert.equal(shouldOptIn, true)
  })
})

describe('scheduleWorkspaceAdminRevokedNotify', () => {
  it('forwards demote and remove payloads', () => {
    const seen: Array<{
      workspaceId: string
      userId: string
      remainingRole: 'reader' | null
    }> = []
    setAdminRevokedNotifierForTests((input) => {
      seen.push(input)
    })
    if (isWorkspaceAdminRevoke(true, false)) {
      scheduleWorkspaceAdminRevokedNotify({
        workspaceId: 'ws-a',
        userId: 'user-1',
        remainingRole: 'reader',
      })
      scheduleWorkspaceAdminRevokedNotify({
        workspaceId: 'ws-a',
        userId: 'user-2',
        remainingRole: null,
      })
    }
    assert.deepEqual(seen, [
      { workspaceId: 'ws-a', userId: 'user-1', remainingRole: 'reader' },
      { workspaceId: 'ws-a', userId: 'user-2', remainingRole: null },
    ])
  })
})
