import { getUser } from '../auth/userStore.js'
import { config } from '../config.js'
import { getSettings } from '../storage/settingsStore.js'
import {
  buildOpenBrowserBridgeUrl,
  buildProductMarkUrl,
  buildPublicUrl,
} from './publicUrl.js'
import { renderTemplate, resolveWelcomeTemplate } from './templates.js'
import {
  formatTemplateCardSummary,
  sendTemplateCardMessage,
  type WecomSendResult,
  type WecomTemplateCard,
} from './wecomClient.js'

export type WelcomeSendItemResult =
  | { userId: string; status: 'skipped'; reason: string }
  | { userId: string; status: 'dry_run'; touser: string; content: string }
  | { userId: string; status: 'sent'; touser: string; content: string; result: WecomSendResult }
  | {
      userId: string
      status: 'failed'
      touser: string
      content: string
      error: string
      result?: WecomSendResult
    }

export function buildWelcomeCard(userId: string): {
  touser: string
  card: WecomTemplateCard
  content: string
  displayName: string
} | null {
  const uid = String(userId || '').trim()
  if (!uid) return null
  const user = getUser(uid)
  if (!user || user.disabled) return null

  const appTitle = (getSettings().brand.title || '').trim() || 'waxfolio'
  const displayName = user.displayName || uid
  const homeUrl = buildPublicUrl('/')
  const actionUrl = buildOpenBrowserBridgeUrl(homeUrl)
  const template = resolveWelcomeTemplate(config.wecomMessage.templateWelcome)
  const mainDesc = renderTemplate(template, {
    displayName,
    appTitle,
    homeUrl,
    userId: uid,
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
      title: '欢迎加入',
      desc: mainDesc,
    },
    emphasis_content: {
      title: appTitle,
      desc: '受控文件阅读',
    },
    horizontal_content_list: [
      { keyname: '收件人', value: displayName },
      { keyname: '操作', value: '打开阅读器' },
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
    touser: uid,
    card,
    content: formatTemplateCardSummary(card),
    displayName,
  }
}

export function buildWelcomeMessage(userId: string): {
  touser: string
  content: string
  displayName: string
} | null {
  const built = buildWelcomeCard(userId)
  if (!built) return null
  return { touser: built.touser, content: built.content, displayName: built.displayName }
}

export async function sendWelcomeToUser(userId: string): Promise<WelcomeSendItemResult> {
  const uid = String(userId || '').trim()
  try {
    if (!config.wecomMessage.enabled) {
      return { userId: uid, status: 'skipped', reason: 'disabled' }
    }
    if (!config.wecomMessage.ready) {
      return { userId: uid, status: 'skipped', reason: 'not_ready' }
    }

    const built = buildWelcomeCard(uid)
    if (!built) {
      return { userId: uid, status: 'skipped', reason: 'invalid_recipient' }
    }

    if (config.wecomMessage.dryRun) {
      console.info('[wecom/message] dry-run', {
        event: 'welcome',
        touser: built.touser,
        card: built.card,
        content: built.content,
      })
      return {
        userId: uid,
        status: 'dry_run',
        touser: built.touser,
        content: built.content,
      }
    }

    const result = await sendTemplateCardMessage({
      touser: built.touser,
      card: built.card,
    })
    if (!result.ok) {
      console.error('[wecom/message] send failed', {
        event: 'welcome',
        touser: built.touser,
        errcode: result.errcode,
        errmsg: result.errmsg,
      })
      return {
        userId: uid,
        status: 'failed',
        touser: built.touser,
        content: built.content,
        error: `${result.errcode} ${result.errmsg}`,
        result,
      }
    }
    console.info('[wecom/message] sent', {
      event: 'welcome',
      touser: built.touser,
      msgid: result.msgid,
      msgtype: 'template_card',
    })
    return {
      userId: uid,
      status: 'sent',
      touser: built.touser,
      content: built.content,
      result,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[wecom/message] welcome unexpected error', message)
    return { userId: uid, status: 'failed', touser: uid, content: '', error: message }
  }
}

export const WELCOME_MAX_RECIPIENTS = 20

export async function sendWelcomeToUsers(userIds: string[]): Promise<WelcomeSendItemResult[]> {
  const seen = new Set<string>()
  const ordered: string[] = []
  for (const raw of userIds) {
    const id = String(raw || '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    ordered.push(id)
    if (ordered.length >= WELCOME_MAX_RECIPIENTS) break
  }
  const out: WelcomeSendItemResult[] = []
  for (const id of ordered) {
    out.push(await sendWelcomeToUser(id))
  }
  return out
}
