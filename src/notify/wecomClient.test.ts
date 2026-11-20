import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  configureWecomClientForTests,
  resetWecomClientForTests,
  sendTemplateCardMessage,
  sendTextCardMessage,
  sendTextMessage,
} from './wecomClient.js'

afterEach(() => {
  resetWecomClientForTests()
})

describe('sendTextMessage', () => {
  it('gets token once then sends message', async () => {
    const calls: Array<{ url: string; body?: string }> = []
    const fetchMock = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, body: typeof init?.body === 'string' ? init.body : undefined })
      if (url.includes('/gettoken')) {
        return new Response(
          JSON.stringify({ errcode: 0, errmsg: 'ok', access_token: 'tok-1', expires_in: 7200 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({ errcode: 0, errmsg: 'ok', msgid: 'm1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    configureWecomClientForTests({
      fetch: fetchMock as typeof fetch,
      resetToken: true,
      credentials: { corpId: 'corp', agentId: 1000002, agentSecret: 'secret' },
    })

    const first = await sendTextMessage({ touser: 'alice', content: 'hello' })
    assert.equal(first.ok, true)
    assert.equal(first.msgid, 'm1')

    const second = await sendTextMessage({ touser: 'bob', content: 'hi' })
    assert.equal(second.ok, true)

    const tokenCalls = calls.filter((c) => c.url.includes('/gettoken'))
    const sendCalls = calls.filter((c) => c.url.includes('/message/send'))
    assert.equal(tokenCalls.length, 1)
    assert.equal(sendCalls.length, 2)
    assert.match(tokenCalls[0].url, /corpid=corp/)
    assert.match(tokenCalls[0].url, /corpsecret=secret/)

    const payload = JSON.parse(sendCalls[0].body || '{}') as {
      touser: string
      agentid: number
      text: { content: string }
    }
    assert.equal(payload.touser, 'alice')
    assert.equal(payload.agentid, 1000002)
    assert.equal(payload.text.content, 'hello')
  })

  it('returns failure when WeCom errcode non-zero', async () => {
    const fetchMock = async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/gettoken')) {
        return new Response(
          JSON.stringify({ errcode: 0, errmsg: 'ok', access_token: 'tok', expires_in: 7200 }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ errcode: 81013, errmsg: 'user not in party' }), {
        status: 200,
      })
    }
    configureWecomClientForTests({
      fetch: fetchMock as typeof fetch,
      resetToken: true,
      credentials: { corpId: 'c', agentId: 1, agentSecret: 's' },
    })
    const result = await sendTextMessage({ touser: 'x', content: 'y' })
    assert.equal(result.ok, false)
    assert.equal(result.errcode, 81013)
  })

  it('rejects empty touser without calling network', async () => {
    let called = false
    configureWecomClientForTests({
      fetch: (async () => {
        called = true
        return new Response('{}')
      }) as typeof fetch,
      credentials: { corpId: 'c', agentId: 1, agentSecret: 's' },
    })
    const result = await sendTextMessage({ touser: '  ', content: 'hi' })
    assert.equal(result.ok, false)
    assert.equal(called, false)
  })
})

describe('sendTextCardMessage', () => {
  it('posts textcard payload', async () => {
    let body = ''
    configureWecomClientForTests({
      resetToken: true,
      credentials: { corpId: 'c', agentId: 9, agentSecret: 's' },
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.includes('/gettoken')) {
          return new Response(
            JSON.stringify({ errcode: 0, access_token: 't', expires_in: 7200 }),
            { status: 200 },
          )
        }
        body = typeof init?.body === 'string' ? init.body : ''
        return new Response(JSON.stringify({ errcode: 0, errmsg: 'ok', msgid: 'card1' }), {
          status: 200,
        })
      }) as typeof fetch,
    })

    const result = await sendTextCardMessage({
      touser: 'alice',
      card: {
        title: '欢迎使用 加密文件阅读器',
        description: '<div class="normal">你好</div>',
        url: 'https://example.com/',
        btntxt: '打开',
      },
    })
    assert.equal(result.ok, true)
    const payload = JSON.parse(body) as {
      msgtype: string
      textcard: { title: string; btntxt: string; url: string }
    }
    assert.equal(payload.msgtype, 'textcard')
    assert.equal(payload.textcard.title, '欢迎使用 加密文件阅读器')
    assert.equal(payload.textcard.btntxt, '打开')
    assert.equal(payload.textcard.url, 'https://example.com/')
  })
})

describe('sendTemplateCardMessage', () => {
  it('posts template_card text_notice payload', async () => {
    let body = ''
    configureWecomClientForTests({
      resetToken: true,
      credentials: { corpId: 'c', agentId: 9, agentSecret: 's' },
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.includes('/gettoken')) {
          return new Response(
            JSON.stringify({ errcode: 0, access_token: 't', expires_in: 7200 }),
            { status: 200 },
          )
        }
        body = typeof init?.body === 'string' ? init.body : ''
        return new Response(JSON.stringify({ errcode: 0, errmsg: 'ok', msgid: 'tpl1' }), {
          status: 200,
        })
      }) as typeof fetch,
    })

    const result = await sendTemplateCardMessage({
      touser: 'alice',
      card: {
        card_type: 'text_notice',
        main_title: { title: '欢迎加入', desc: '你好' },
        emphasis_content: { title: '加密文件阅读器', desc: '受控文件阅读' },
        card_action: { type: 1, url: 'https://example.com/open-browser?u=x' },
      },
    })
    assert.equal(result.ok, true)
    const payload = JSON.parse(body) as {
      msgtype: string
      template_card: { card_type: string; main_title: { title: string } }
    }
    assert.equal(payload.msgtype, 'template_card')
    assert.equal(payload.template_card.card_type, 'text_notice')
    assert.equal(payload.template_card.main_title.title, '欢迎加入')
  })
})
