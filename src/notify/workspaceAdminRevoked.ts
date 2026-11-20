import { getUser } from '../auth/userStore.js'
import { config } from '../config.js'
import { getSettings } from '../storage/settingsStore.js'
import { getWorkspace } from '../storage/workspaceStore.js'
import {
  buildOpenBrowserBridgeUrl,
  buildProductMarkUrl,
  buildPublicUrl,
  buildWorkspaceReaderUrl,
} from './publicUrl.js'
import { renderTemplate, resolveWorkspaceAdminRevokedTemplate } from './templates.js'
import {
  formatTemplateCardSummary,
  sendTemplateCardMessage,
  type WecomSendResult,
  type WecomTemplateCard,
} from './wecomClient.js'

export type NotifyAdminRevokedInput = {
  workspaceId: string
  userId: string
  /** After revoke: still a reader, or fully removed from the roster. */
  remainingRole: 'reader' | null
}

export type NotifyAdminRevokedResult =
  | { status: 'skipped'; reason: string }
  | { status: 'dry_run'; touser: string; content: string }
  | { status: 'sent'; touser: string; content: string; result: WecomSendResult }
  | { status: 'failed'; touser: string; content: string; error: string; result?: WecomSendResult }

function logSkip(reason: string, detail?: Record<string, unknown>): void {
  if (detail) {
    console.info(`[wecom/message] skip: ${reason}`, detail)
  } else {
    console.info(`[wecom/message] skip: ${reason}`)
  }
}

export function buildWorkspaceAdminRevokedCard(input: NotifyAdminRevokedInput): {
  touser: string
  card: WecomTemplateCard
  content: string
  displayName: string
  workspaceName: string
} | null {
  const workspaceId = String(input.workspaceId || '').trim()
  const userId = String(input.userId || '').trim()
  if (!workspaceId || !userId) return null

  const user = getUser(userId)
  if (!user || user.disabled) return null

  const workspace = getWorkspace(workspaceId)
  // Workspace may still exist after member removal; archived → skip.
  if (!workspace || workspace.archivedAt) return null

  const appTitle = (getSettings().brand.title || '').trim() || 'waxfolio'
  const workspaceName = workspace.name || workspaceId
  const remaining = input.remainingRole === 'reader' ? 'reader' : null
  const targetUrl =
    remaining === 'reader' ? buildWorkspaceReaderUrl(workspaceId) : buildPublicUrl('/')
  const actionUrl = buildOpenBrowserBridgeUrl(targetUrl)
  const displayName = user.displayName || userId
  const template = resolveWorkspaceAdminRevokedTemplate(
    config.wecomMessage.templateWorkspaceAdminRevoked,
  )
  const mainDesc = renderTemplate(template, {
    workspaceName,
    workspaceUrl: targetUrl,
    appTitle,
    displayName,
    userId,
    remainingRole: remaining === 'reader' ? '工作区读者' : '已移出工作区',
  }).trim()
  if (!mainDesc) return null

  const card: WecomTemplateCard = {
    card_type: 'text_notice',
    source: {
      icon_url: buildProductMarkUrl(),
      desc: appTitle,
      desc_color: 1,
    },
    main_title: {
      title: '管理员权限变更',
      desc: mainDesc,
    },
    emphasis_content: {
      title: workspaceName,
      desc: '管理权限已解除',
    },
    horizontal_content_list: [
      { keyname: '工作区', value: workspaceName },
      {
        keyname: '当前身份',
        value: remaining === 'reader' ? '工作区读者' : '已移出',
      },
      { keyname: '成员', value: displayName },
    ],
    jump_list: [
      {
        type: 1,
        url: actionUrl,
        title: '复制链接打开',
      },
    ],
    card_action: {
      type: 1,
      url: actionUrl,
    },
  }

  return {
    touser: userId,
    card,
    content: formatTemplateCardSummary(card),
    displayName,
    workspaceName,
  }
}

export async function notifyWorkspaceAdminRevoked(
  input: NotifyAdminRevokedInput,
): Promise<NotifyAdminRevokedResult> {
  try {
    if (!config.wecomMessage.enabled) {
      return { status: 'skipped', reason: 'disabled' }
    }
    if (!config.wecomMessage.ready) {
      logSkip('not_ready')
      return { status: 'skipped', reason: 'not_ready' }
    }

    const built = buildWorkspaceAdminRevokedCard(input)
    if (!built) {
      logSkip('invalid_recipient_or_workspace', {
        workspaceId: input.workspaceId,
        userId: input.userId,
      })
      return { status: 'skipped', reason: 'invalid_recipient_or_workspace' }
    }

    if (config.wecomMessage.dryRun) {
      console.info('[wecom/message] dry-run', {
        event: 'workspace_admin_revoked',
        touser: built.touser,
        card: built.card,
        content: built.content,
      })
      return { status: 'dry_run', touser: built.touser, content: built.content }
    }

    const result = await sendTemplateCardMessage({
      touser: built.touser,
      card: built.card,
    })
    if (!result.ok) {
      console.error('[wecom/message] send failed', {
        event: 'workspace_admin_revoked',
        touser: built.touser,
        errcode: result.errcode,
        errmsg: result.errmsg,
      })
      return {
        status: 'failed',
        touser: built.touser,
        content: built.content,
        error: `${result.errcode} ${result.errmsg}`,
        result,
      }
    }
    console.info('[wecom/message] sent', {
      event: 'workspace_admin_revoked',
      touser: built.touser,
      msgid: result.msgid,
      msgtype: 'template_card',
    })
    return {
      status: 'sent',
      touser: built.touser,
      content: built.content,
      result,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[wecom/message] unexpected error', message)
    return {
      status: 'failed',
      touser: String(input.userId || '').trim(),
      content: '',
      error: message,
    }
  }
}
