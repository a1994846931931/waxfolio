import { config } from '../config.js'

export type WecomSendResult = {
  ok: boolean
  errcode: number
  errmsg: string
  dryRun?: boolean
  msgid?: string
}

export type WecomTextCard = {
  title: string
  description: string
  url: string
  btntxt?: string
}

/** WeCom template_card payload (text_notice). */
export type WecomTemplateCard = {
  card_type: 'text_notice'
  source?: {
    icon_url?: string
    desc?: string
    desc_color?: 0 | 1 | 2
  }
  main_title: {
    title: string
    desc?: string
  }
  emphasis_content?: {
    title: string
    desc?: string
  }
  sub_title_text?: string
  horizontal_content_list?: Array<{
    keyname: string
    value: string
  }>
  jump_list?: Array<{
    type: 1
    url: string
    title: string
  }>
  card_action: {
    type: 1
    url: string
  }
}

type TokenCache = {
  accessToken: string
  expiresAtMs: number
}

type FetchLike = typeof fetch

type WecomCredentials = {
  corpId: string
  agentId: number
  agentSecret: string
}

const TOKEN_SKEW_MS = 5 * 60 * 1000

let tokenCache: TokenCache | null = null
let fetchImpl: FetchLike = globalThis.fetch.bind(globalThis)
let credsOverride: WecomCredentials | null = null

function resolveCredentials(): WecomCredentials {
  if (credsOverride) return credsOverride
  return {
    corpId: config.wecomMessage.corpId,
    agentId: config.wecomMessage.agentId,
    agentSecret: config.wecomMessage.agentSecret,
  }
}

/** Test hook: inject fetch, credentials, and/or clear token cache. */
export function configureWecomClientForTests(opts: {
  fetch?: FetchLike
  resetToken?: boolean
  credentials?: WecomCredentials | null
}): void {
  if (opts.fetch) fetchImpl = opts.fetch
  if (opts.resetToken) tokenCache = null
  if (opts.credentials !== undefined) credsOverride = opts.credentials
}

export function resetWecomClientForTests(): void {
  tokenCache = null
  fetchImpl = globalThis.fetch.bind(globalThis)
  credsOverride = null
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>
  } catch {
    return {}
  }
}

async function getAccessToken(): Promise<string> {
  const now = Date.now()
  if (tokenCache && tokenCache.expiresAtMs > now) {
    return tokenCache.accessToken
  }
  const { corpId, agentSecret } = resolveCredentials()
  const url =
    `https://qyapi.weixin.qq.com/cgi-bin/gettoken` +
    `?corpid=${encodeURIComponent(corpId)}` +
    `&corpsecret=${encodeURIComponent(agentSecret)}`
  const res = await fetchImpl(url)
  const body = await readJson(res)
  const errcode = Number(body.errcode ?? (res.ok ? 0 : -1))
  const accessToken = typeof body.access_token === 'string' ? body.access_token : ''
  if (errcode !== 0 || !accessToken) {
    const errmsg = typeof body.errmsg === 'string' ? body.errmsg : `http_${res.status}`
    throw Object.assign(new Error(`wecom gettoken failed: ${errcode} ${errmsg}`), {
      code: 'WECOM_TOKEN',
      errcode,
      errmsg,
    })
  }
  const expiresInSec = Number(body.expires_in ?? 7200)
  tokenCache = {
    accessToken,
    expiresAtMs: now + Math.max(60, expiresInSec) * 1000 - TOKEN_SKEW_MS,
  }
  return accessToken
}

async function postMessage(payload: Record<string, unknown>): Promise<WecomSendResult> {
  const accessToken = await getAccessToken()
  const url = `https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${encodeURIComponent(accessToken)}`
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const body = await readJson(res)
  const errcode = Number(body.errcode ?? (res.ok ? 0 : -1))
  const errmsg = typeof body.errmsg === 'string' ? body.errmsg : `http_${res.status}`
  const msgid = typeof body.msgid === 'string' ? body.msgid : undefined
  if (errcode !== 0) {
    if (errcode === 40014 || errcode === 42001) {
      tokenCache = null
    }
    return { ok: false, errcode, errmsg, msgid }
  }
  return { ok: true, errcode: 0, errmsg: errmsg || 'ok', msgid }
}

export async function sendTextMessage(input: {
  touser: string
  content: string
}): Promise<WecomSendResult> {
  const touser = String(input.touser || '').trim()
  const content = String(input.content || '')
  if (!touser) return { ok: false, errcode: -1, errmsg: 'empty_touser' }
  if (!content.trim()) return { ok: false, errcode: -1, errmsg: 'empty_content' }

  const { agentId } = resolveCredentials()
  return postMessage({
    touser,
    msgtype: 'text',
    agentid: agentId,
    text: { content },
    safe: 0,
  })
}

export async function sendTextCardMessage(input: {
  touser: string
  card: WecomTextCard
}): Promise<WecomSendResult> {
  const touser = String(input.touser || '').trim()
  const title = String(input.card?.title || '').trim()
  const description = String(input.card?.description || '').trim()
  const cardUrl = String(input.card?.url || '').trim()
  const btntxt = String(input.card?.btntxt || '详情').trim() || '详情'
  if (!touser) return { ok: false, errcode: -1, errmsg: 'empty_touser' }
  if (!title || !description || !cardUrl) {
    return { ok: false, errcode: -1, errmsg: 'invalid_textcard' }
  }

  const { agentId } = resolveCredentials()
  return postMessage({
    touser,
    msgtype: 'textcard',
    agentid: agentId,
    textcard: { title, description, url: cardUrl, btntxt },
    enable_id_trans: 0,
    enable_duplicate_check: 0,
  })
}

/** Prefer this for richer layout (source / emphasis / key-value rows). */
export async function sendTemplateCardMessage(input: {
  touser: string
  card: WecomTemplateCard
}): Promise<WecomSendResult> {
  const touser = String(input.touser || '').trim()
  if (!touser) return { ok: false, errcode: -1, errmsg: 'empty_touser' }
  if (!input.card?.main_title?.title || !input.card?.card_action?.url) {
    return { ok: false, errcode: -1, errmsg: 'invalid_template_card' }
  }

  const { agentId } = resolveCredentials()
  return postMessage({
    touser,
    msgtype: 'template_card',
    agentid: agentId,
    template_card: input.card,
    enable_id_trans: 0,
    enable_duplicate_check: 0,
  })
}

export function formatTextCardSummary(card: WecomTextCard): string {
  const plain = String(card.description || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return `${card.title} · ${plain} · ${card.url}`
}

export function formatTemplateCardSummary(card: WecomTemplateCard): string {
  const title = card.main_title?.title || ''
  const desc = card.main_title?.desc || card.emphasis_content?.title || ''
  const url = card.card_action?.url || ''
  return `${title}${desc ? ` · ${desc}` : ''} · ${url}`
}
