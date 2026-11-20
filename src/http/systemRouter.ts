import { Router } from 'express'
import { requireSystemAdmin } from '../auth/workspaceAccess.js'
import { getUser } from '../auth/userStore.js'
import { config, getWecomMessagePublicStatus } from '../config.js'
import {
  notifyWorkspaceAdminGranted,
  sendAdminGrantedToUsers,
} from '../notify/workspaceAdminGranted.js'
import {
  sendWelcomeToUsers,
  WELCOME_MAX_RECIPIENTS,
} from '../notify/welcome.js'
import { getWorkspace } from '../storage/workspaceStore.js'
import { sendTextMessage } from '../notify/wecomClient.js'

export const systemRouter = Router()

function wecomGate(res: import('express').Response): boolean {
  if (!config.wecomMessage.enabled) {
    res.status(400).json({
      error: 'wecom_message_disabled',
      message: '请在环境变量中设置 WECOM_MESSAGE_ENABLED=1 以开启企微消息。',
      wecomMessage: getWecomMessagePublicStatus(),
    })
    return false
  }
  if (!config.wecomMessage.ready) {
    res.status(400).json({
      error: 'wecom_message_not_ready',
      message:
        '消息已开启但未就绪：请配置 WECOM_CORP_ID / WECOM_AGENT_ID / WECOM_AGENT_SECRET，或设置 WECOM_MESSAGE_DRY_RUN=1。',
      wecomMessage: getWecomMessagePublicStatus(),
    })
    return false
  }
  return true
}

systemRouter.get('/wecom/status', requireSystemAdmin, (_req, res) => {
  res.json({ wecomMessage: getWecomMessagePublicStatus() })
})

/**
 * Welcome notification (system admin). Body: `{ userIds: string[] }` (max 20).
 * Primary UI path for verifying WeCom delivery.
 */
systemRouter.post('/wecom/welcome', requireSystemAdmin, async (req, res) => {
  if (!wecomGate(res)) return

  const body = (req.body || {}) as { userIds?: unknown }
  if (!Array.isArray(body.userIds)) {
    res.status(400).json({ error: 'invalid_body', message: '请提交 userIds 数组。' })
    return
  }
  if (body.userIds.length === 0) {
    res.status(400).json({ error: 'invalid_body', message: '请至少选择一名用户。' })
    return
  }
  if (body.userIds.length > WELCOME_MAX_RECIPIENTS) {
    res.status(400).json({
      error: 'too_many_recipients',
      message: `单次最多 ${WELCOME_MAX_RECIPIENTS} 人。`,
    })
    return
  }

  const userIds = body.userIds.map((raw) => String(raw ?? '').trim()).filter(Boolean)
  if (!userIds.length) {
    res.status(400).json({ error: 'invalid_body', message: '请至少选择一名用户。' })
    return
  }

  try {
    const results = await sendWelcomeToUsers(userIds)
    const sent = results.filter((r) => r.status === 'sent' || r.status === 'dry_run').length
    const failed = results.filter((r) => r.status === 'failed').length
    const skipped = results.filter((r) => r.status === 'skipped').length
    res.json({
      event: 'welcome',
      dryRun: config.wecomMessage.dryRun,
      wecomMessage: getWecomMessagePublicStatus(),
      summary: { total: results.length, sent, failed, skipped },
      results,
    })
  } catch (err) {
    console.error('[system/wecom/welcome]', err)
    res.status(500).json({ error: 'welcome_failed' })
  }
})

/**
 * Workspace-admin grant notification (system admin).
 * Body: `{ workspaceId: string, userIds: string[] }` (max 20).
 * Sends the same template as automatic grant notify; does not change membership.
 */
systemRouter.post('/wecom/admin-granted', requireSystemAdmin, async (req, res) => {
  if (!wecomGate(res)) return

  const body = (req.body || {}) as { workspaceId?: unknown; userIds?: unknown }
  const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId.trim() : ''
  if (!workspaceId) {
    res.status(400).json({ error: 'invalid_workspace_id', message: '请选择工作区。' })
    return
  }
  const workspace = getWorkspace(workspaceId)
  if (!workspace || workspace.archivedAt) {
    res.status(404).json({ error: 'workspace_not_found' })
    return
  }
  if (!Array.isArray(body.userIds) || body.userIds.length === 0) {
    res.status(400).json({ error: 'invalid_body', message: '请至少选择一名用户。' })
    return
  }
  if (body.userIds.length > WELCOME_MAX_RECIPIENTS) {
    res.status(400).json({
      error: 'too_many_recipients',
      message: `单次最多 ${WELCOME_MAX_RECIPIENTS} 人。`,
    })
    return
  }

  const userIds = body.userIds.map((raw) => String(raw ?? '').trim()).filter(Boolean)
  if (!userIds.length) {
    res.status(400).json({ error: 'invalid_body', message: '请至少选择一名用户。' })
    return
  }

  try {
    const results = await sendAdminGrantedToUsers({ workspaceId, userIds })
    const sent = results.filter((r) => r.status === 'sent' || r.status === 'dry_run').length
    const failed = results.filter((r) => r.status === 'failed').length
    const skipped = results.filter((r) => r.status === 'skipped').length
    res.json({
      event: 'workspace_admin_granted',
      workspaceId,
      workspaceName: workspace.name,
      dryRun: config.wecomMessage.dryRun,
      wecomMessage: getWecomMessagePublicStatus(),
      summary: { total: results.length, sent, failed, skipped },
      results,
    })
  } catch (err) {
    console.error('[system/wecom/admin-granted]', err)
    res.status(500).json({ error: 'admin_granted_notify_failed' })
  }
})

/**
 * Ops probe for WeCom messaging (system admin only).
 * Body: `{ userId?: string, workspaceId?: string }`
 * - With workspaceId: builds the real workspace-admin template for that user/workspace.
 * - Without: sends a short connectivity probe text.
 */
systemRouter.post('/wecom/test-message', requireSystemAdmin, async (req, res) => {
  if (!wecomGate(res)) return

  const body = (req.body || {}) as { userId?: unknown; workspaceId?: unknown }
  const userId =
    (typeof body.userId === 'string' ? body.userId.trim() : '') ||
    (req.user?.id ? String(req.user.id) : '')
  if (!userId) {
    res.status(400).json({ error: 'invalid_user_id', message: '请指定 userId 或使用已登录身份。' })
    return
  }
  const stored = getUser(userId)
  if (!stored) {
    res.status(404).json({ error: 'user_not_found' })
    return
  }
  if (stored.disabled) {
    res.status(400).json({ error: 'user_disabled' })
    return
  }

  const workspaceId = typeof body.workspaceId === 'string' ? body.workspaceId.trim() : ''

  try {
    if (workspaceId) {
      const outcome = await notifyWorkspaceAdminGranted({ workspaceId, userId })
      if (outcome.status === 'skipped') {
        res.status(400).json({ error: 'notify_skipped', reason: outcome.reason })
        return
      }
      if (outcome.status === 'dry_run') {
        res.json({
          dryRun: true,
          touser: outcome.touser,
          content: outcome.content,
          event: 'workspace_admin_granted',
        })
        return
      }
      if (outcome.status === 'failed') {
        res.status(502).json({
          error: 'wecom_send_failed',
          touser: outcome.touser,
          content: outcome.content,
          detail: outcome.error,
          result: outcome.result,
        })
        return
      }
      res.json({
        dryRun: false,
        touser: outcome.touser,
        content: outcome.content,
        result: outcome.result,
        event: 'workspace_admin_granted',
      })
      return
    }

    const content = `[waxfolio] WeCom 连通性试发（${new Date().toISOString()}）`
    if (config.wecomMessage.dryRun) {
      console.info('[wecom/message] dry-run', {
        event: 'test_message',
        touser: userId,
        content,
      })
      res.json({ dryRun: true, touser: userId, content, event: 'test_message' })
      return
    }

    const result = await sendTextMessage({ touser: userId, content })
    if (!result.ok) {
      res.status(502).json({
        error: 'wecom_send_failed',
        touser: userId,
        content,
        result,
      })
      return
    }
    res.json({ dryRun: false, touser: userId, content, result, event: 'test_message' })
  } catch (err) {
    console.error('[system/wecom/test-message]', err)
    res.status(500).json({ error: 'test_message_failed' })
  }
})
