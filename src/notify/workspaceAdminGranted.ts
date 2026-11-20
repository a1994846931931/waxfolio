import { getUser } from '../auth/userStore.js'
import { config } from '../config.js'
import { getSettings } from '../storage/settingsStore.js'
import { getWorkspace } from '../storage/workspaceStore.js'
import {
  buildOpenBrowserBridgeUrl,
  buildProductMarkUrl,
  buildWorkspaceAdminUrl,
} from './publicUrl.js'
import { renderTemplate, resolveWorkspaceAdminTemplate } from './templates.js'
import {
  formatTemplateCardSummary,
  sendTemplateCardMessage,
  type WecomSendResult,
  type WecomTemplateCard,
} from './wecomClient.js'

const ADMIN_GRANTED_MAX_RECIPIENTS = 20

export type NotifyAdminGrantedInput = {
  workspaceId: string
  userId: string
}

export type NotifyAdminGrantedResult =
  | { status: 'skipped'; reason: string }
  | { status: 'dry_run'; touser: string; content: string }
  | { status: 'sent'; touser: string; content: string; result: WecomSendResult }
  | { status: 'failed'; touser: string; content: string; error: string; result?: WecomSendResult }

export type AdminGrantedSendItemResult = NotifyAdminGrantedResult & { userId: string }

function logSkip(reason: string, detail?: Record<string, unknown>): void {
  if (detail) {
    console.info(`[wecom/message] skip: ${reason}`, detail)
  } else {
    console.info(`[wecom/message] skip: ${reason}`)
  }
}

export function buildWorkspaceAdminGrantedCard(input: NotifyAdminGrantedInput): {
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
  if (!workspace || workspace.archivedAt) return null

  const appTitle = (getSettings().brand.title || '').trim() || 'waxfolio'
  const workspaceName = workspace.name || workspaceId
  const workspaceUrl = buildWorkspaceAdminUrl(workspaceId)
  const actionUrl = buildOpenBrowserBridgeUrl(workspaceUrl)
  const displayName = user.displayName || userId
  const template = resolveWorkspaceAdminTemplate(config.wecomMessage.templateWorkspaceAdmin)
  const mainDesc = renderTemplate(template, {
    workspaceName,
    workspaceUrl,
    appTitle,
    displayName,
    userId,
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
      title: '工作区管理员',
      desc: mainDesc,
    },
    emphasis_content: {
      title: workspaceName,
      desc: '管理权限已生效',
    },
    horizontal_content_list: [
      { keyname: '工作区', value: workspaceName },
      { keyname: '角色', value: '工作区管理员' },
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

export function buildWorkspaceAdminGrantedMessage(input: NotifyAdminGrantedInput): {
  touser: string
  content: string
  displayName: string
  workspaceName: string
} | null {
  const built = buildWorkspaceAdminGrantedCard(input)
  if (!built) return null
  return {
    touser: built.touser,
    content: built.content,
    displayName: built.displayName,
    workspaceName: built.workspaceName,
  }
}

export async function notifyWorkspaceAdminGranted(
  input: NotifyAdminGrantedInput,
): Promise<NotifyAdminGrantedResult> {
  try {
    if (!config.wecomMessage.enabled) {
      return { status: 'skipped', reason: 'disabled' }
    }
    if (!config.wecomMessage.ready) {
      logSkip('not_ready')
      return { status: 'skipped', reason: 'not_ready' }
    }

    const built = buildWorkspaceAdminGrantedCard(input)
    if (!built) {
      logSkip('invalid_recipient_or_workspace', {
        workspaceId: input.workspaceId,
        userId: input.userId,
      })
      return { status: 'skipped', reason: 'invalid_recipient_or_workspace' }
    }

    if (config.wecomMessage.dryRun) {
      console.info('[wecom/message] dry-run', {
        event: 'workspace_admin_granted',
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
        event: 'workspace_admin_granted',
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
      event: 'workspace_admin_granted',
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
    return { status: 'failed', touser: String(input.userId || ''), content: '', error: message }
  }
}

export async function sendAdminGrantedToUsers(input: {
  workspaceId: string
  userIds: string[]
}): Promise<AdminGrantedSendItemResult[]> {
  const workspaceId = String(input.workspaceId || '').trim()
  const seen = new Set<string>()
  const ordered: string[] = []
  for (const raw of input.userIds || []) {
    const id = String(raw || '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    ordered.push(id)
    if (ordered.length >= ADMIN_GRANTED_MAX_RECIPIENTS) break
  }
  const out: AdminGrantedSendItemResult[] = []
  for (const userId of ordered) {
    const result = await notifyWorkspaceAdminGranted({ workspaceId, userId })
    out.push({ userId, ...result })
  }
  return out
}
