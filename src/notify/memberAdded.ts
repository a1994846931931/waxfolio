import type { WorkspaceRole } from '../auth/types.js'
import { getUser } from '../auth/userStore.js'
import { config } from '../config.js'
import { getSettings } from '../storage/settingsStore.js'
import { getWorkspace } from '../storage/workspaceStore.js'
import {
  buildOpenBrowserBridgeUrl,
  buildProductMarkUrl,
  buildWorkspaceAdminUrl,
  buildWorkspaceReaderUrl,
} from './publicUrl.js'
import { renderTemplate, resolveMemberAddedTemplate } from './templates.js'
import {
  formatTemplateCardSummary,
  sendTemplateCardMessage,
  type WecomSendResult,
  type WecomTemplateCard,
} from './wecomClient.js'

export type NotifyMemberAddedInput = {
  workspaceId: string
  userId: string
  role: WorkspaceRole
}

export type NotifyMemberAddedResult =
  | { status: 'skipped'; reason: string }
  | { status: 'dry_run'; touser: string; content: string }
  | { status: 'sent'; touser: string; content: string; result: WecomSendResult }
  | { status: 'failed'; touser: string; content: string; error: string; result?: WecomSendResult }

export type MemberAddedSendItemResult = NotifyMemberAddedResult & { userId: string }

function roleLabel(role: WorkspaceRole): string {
  return role === 'workspace_admin' ? '工作区管理员' : '工作区读者'
}

function logSkip(reason: string, detail?: Record<string, unknown>): void {
  if (detail) {
    console.info(`[wecom/message] skip: ${reason}`, detail)
  } else {
    console.info(`[wecom/message] skip: ${reason}`)
  }
}

export function buildMemberAddedCard(input: NotifyMemberAddedInput): {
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
  const role = input.role === 'workspace_admin' ? 'workspace_admin' : 'reader'
  const workspaceUrl =
    role === 'workspace_admin'
      ? buildWorkspaceAdminUrl(workspaceId)
      : buildWorkspaceReaderUrl(workspaceId)
  const actionUrl = buildOpenBrowserBridgeUrl(workspaceUrl)
  const displayName = user.displayName || userId
  const template = resolveMemberAddedTemplate(config.wecomMessage.templateMemberAdded)
  const mainDesc = renderTemplate(template, {
    workspaceName,
    workspaceUrl,
    appTitle,
    displayName,
    userId,
    role: roleLabel(role),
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
      title: '加入工作区',
      desc: mainDesc,
    },
    emphasis_content: {
      title: workspaceName,
      desc: roleLabel(role),
    },
    horizontal_content_list: [
      { keyname: '工作区', value: workspaceName },
      { keyname: '角色', value: roleLabel(role) },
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

export async function notifyMemberAdded(
  input: NotifyMemberAddedInput,
): Promise<NotifyMemberAddedResult> {
  try {
    if (!config.wecomMessage.enabled) {
      return { status: 'skipped', reason: 'disabled' }
    }
    if (!config.wecomMessage.ready) {
      logSkip('not_ready')
      return { status: 'skipped', reason: 'not_ready' }
    }

    const built = buildMemberAddedCard(input)
    if (!built) {
      logSkip('invalid_recipient_or_workspace', {
        workspaceId: input.workspaceId,
        userId: input.userId,
      })
      return { status: 'skipped', reason: 'invalid_recipient_or_workspace' }
    }

    if (config.wecomMessage.dryRun) {
      console.info('[wecom/message] dry-run', {
        event: 'member_added',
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
        event: 'member_added',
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
      event: 'member_added',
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

/** Fire-and-forget after membership write; failures never roll back roster. */
export function scheduleMemberAddedNotify(input: NotifyMemberAddedInput): void {
  void notifyMemberAdded(input).catch((err) => {
    console.error('[wecom/message] member_added schedule failed', err)
  })
}
