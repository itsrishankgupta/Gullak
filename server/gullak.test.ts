import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SKR_MINT, SOL_MINT, type WalletData } from '../src/features/gullak/contract.ts'
import { forgetCalls } from './cg.ts'
import { HISTORY_FROM, TRADE_PAGES, clearCaches } from './gullak.ts'
import { WINDOW } from './history.ts'
import { handle } from './worker.ts'

// every coingecko response for one real wallet, recorded with server/record.ts
const fx = JSON.parse(readFileSync(new URL('./fixtures/sample-wallet.json', import.meta.url), 'utf8')) as {
  wallet: string
  now: number
  responses: Record<string, any>
}
const KEY = 'test-key-not-real'
const env = { COINGECKO_API_KEY: KEY }

type Answer = (path: string) => { status: number; body: unknown } | undefined
function fake(answer: Answer = () => undefined) {
  const log: string[] = []
  const fetch = async (url: string, init?: RequestInit) => {
    assert.equal(new Headers(init?.headers).get('x-cg-pro-api-key'), KEY)
    const path = url.slice(url.indexOf('/api/v3') + 7)
    log.push(path)
    const a = answer(path) ?? (path in fx.responses ? { status: 200, body: fx.responses[path] } : undefined)
    return Response.json(a?.body ?? { error: 'not recorded' }, { status: a?.status ?? 404 })
  }
  return { fetch, log }
}

async function get(path: string, f = fake()) {
  const res = await handle(new Request(`http://local${path}`), env, { fetch: f.fetch, now: () => fx.now })
  return { res, body: await res.json(), log: f.log }
}

const kinds = (log: string[]) =>
  log.map((p) =>
    p
      .split('?')[0]
      .replace(fx.wallet, 'W')
      .replace(/\/multi\/.*/, '/multi'),
  )

beforeEach(() => {
  clearCaches()
  forgetCalls()
})

test('builds WalletData from the recorded responses', async () => {
  const { res, body, log } = await get(`/v1/gullak/${fx.wallet}?cur=usd`)
  const d = body as WalletData
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('access-control-allow-origin'), '*')
  assert.equal(res.headers.get('x-coingecko-calls'), String(log.length))
  assert.equal(d.source, 'Data by CoinGecko API')
  assert.equal(d.wallet, fx.wallet)
  assert.equal(d.currency, 'usd')
  assert.equal(d.truncated, false)
  assert.equal(d.tradesFrom, HISTORY_FROM)

  const recorded = Object.entries(fx.responses)
    .filter(([p]) => p.includes('/trades?'))
    .flatMap(([, r]) => r.data)
  assert.equal(d.trades.length, recorded.length)
  assert.ok(d.trades.every((t, i) => i === 0 || d.trades[i - 1].t <= t.t))
  assert.ok(d.trades.every((t) => t.soldUsd > 0 && t.boughtUsd > 0 && t.soldAmount > 0 && t.boughtAmount > 0))
  const first = recorded.find((x) => x.attributes.tx_hash === d.trades[0].tx).attributes
  assert.equal(d.trades[0].soldMint, first.from_token_address)
  assert.equal(d.trades[0].boughtUsd, Number(first.price_to_in_usd))

  // usd needs no fx calls, every day is 1
  assert.equal(d.fxNow, 1)
  assert.ok(d.fx.every((p) => p.rate === 1 && p.t % 86400 === 0))
  assert.ok(!log.some((p) => p.includes('usd-coin')))

  const airdrop = d.received.find((r) => r.mint === SKR_MINT)!
  assert.equal(airdrop.kind, 'skr-airdrop')
  assert.equal(airdrop.amount, 10_000)
  assert.ok(airdrop.usdAtReceipt! > 0)

  for (const m of [...d.holdings.map((h) => h.mint), ...d.trades.map((t) => t.boughtMint)]) assert.ok(d.tokens[m], m)
  assert.equal(d.tokens[SKR_MINT].symbol, 'SKR')
})

test('trade windows are unix seconds, 30 days at most, newest first', async () => {
  const { log } = await get(`/v1/gullak/${fx.wallet}`)
  const trades = log.filter((p) => p.includes('/trades?'))
  assert.equal(trades.length, 15)
  const ws = trades.map((p) => {
    const m = p.match(/from=(\d{10})&to=(\d{10})/)!
    return { from: Number(m[1]), to: Number(m[2]) }
  })
  assert.equal(ws[0].to, Math.floor(fx.now / 1000))
  assert.equal(ws.at(-1)!.from, HISTORY_FROM)
  assert.ok(ws.every((w) => w.to - w.from <= WINDOW))
})

test('average buy price is null unless coingecko saw a buy', async () => {
  const { body } = await get(`/v1/gullak/${fx.wallet}`)
  const d = body as WalletData
  const pnlPath = Object.keys(fx.responses).find((p) => p.includes('/pnl'))!
  const stats = new Map<string, any>(fx.responses[pnlPath].data.attributes.token_stats.map((s: any) => [s.address, s]))
  let known = 0
  let unknown = 0
  for (const h of d.holdings) {
    const s = stats.get(h.mint)
    if (s && s.total_buy_count > 0) {
      assert.equal(h.avgBuyUsd, Number(s.average_buy_price_usd))
      known++
    } else {
      assert.equal(h.avgBuyUsd, null, h.mint)
      unknown++
    }
  }
  assert.ok(known > 0 && unknown > 0)
  // native sol is filed under the wrapped mint, like in trades
  assert.ok(d.holdings.some((h) => h.mint === SOL_MINT))
  assert.ok(d.holdings.every((h) => h.priceUsd != null && h.valueUsd! >= 0.01))
})

test('if the pnl call fails every cost is unknown, not zero', async () => {
  const { res, body } = await get(
    `/v1/gullak/${fx.wallet}`,
    fake((p) => (p.includes('/pnl') ? { status: 400, body: { error: 'nope' } } : undefined)),
  )
  assert.equal(res.status, 200)
  assert.ok((body as WalletData).holdings.length > 0)
  assert.ok((body as WalletData).holdings.every((h) => h.avgBuyUsd === null))
})

test('switching currency reuses the trades and only fetches fx', async () => {
  const usd = await get(`/v1/gullak/${fx.wallet}?cur=usd`)
  const f = fake()
  const inr = await get(`/v1/gullak/${fx.wallet}?cur=INR`, f)
  assert.equal(inr.res.status, 200)
  assert.deepEqual(kinds(inr.log).sort(), ['/coins/usd-coin/market_chart/range', '/simple/price'])
  const d = inr.body as WalletData
  assert.equal(d.currency, 'inr')
  assert.equal(d.fxNow, fx.responses['/simple/price?ids=usd-coin&vs_currencies=inr&precision=full']['usd-coin'].inr)
  assert.ok(d.fx.length > 400 && d.fx.every((p) => p.rate > 80 && p.rate < 100))
  assert.deepEqual(d.trades, (usd.body as WalletData).trades)
  assert.equal(inr.res.headers.get('x-coingecko-calls'), '2')

  const again = await get(`/v1/gullak/${fx.wallet}?cur=inr`)
  assert.equal(again.log.length, 0)
})

test('page cap stops a busy wallet and keeps the newest trades whole', async () => {
  const sample = Object.entries(fx.responses).find(([p, r]) => p.includes('/trades?') && r.data.length)![1].data[0]
  // every window says there's another page, forever
  const busy = fake((p) => {
    const q = new URL(p, 'http://x').searchParams
    if (p.includes('/transfers?')) return { status: 200, body: { data: [], meta: { next_cursor: null } } }
    if (!p.includes('/trades?')) return undefined
    const to = Number(q.get('to'))
    const k = Number(q.get('cursor') ?? 0)
    const data = Array.from({ length: 100 }, (_, i) => {
      const t = to - (k * 100 + i) * 30
      const at = new Date(t * 1000).toISOString().replace('.000Z', 'Z')
      return { ...sample, id: `${to}-${k}-${i}`, attributes: { ...sample.attributes, block_timestamp: at } }
    })
    return { status: 200, body: { data, meta: { next_cursor: String(k + 1) } } }
  })
  const { res, body, log } = await get(`/v1/gullak/${fx.wallet}`, busy)
  const d = body as WalletData
  assert.equal(res.status, 200)
  assert.equal(log.filter((p) => p.includes('/trades?')).length, TRADE_PAGES)
  assert.equal(d.truncated, true)
  assert.ok(d.tradesFrom > Math.floor(fx.now / 1000) - WINDOW)
  assert.ok(d.trades.length > 0 && d.trades.every((t) => t.t >= d.tradesFrom))
  assert.equal(d.trades.at(-1)!.t, Math.floor(fx.now / 1000))
})

test('bad address or currency gets a 400 and no coingecko call', async () => {
  for (const path of [
    '/v1/gullak/not-an-address',
    '/v1/gullak/0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl',
    '/v1/gullak/abc',
    `/v1/gullak/${fx.wallet}?cur=btc`,
    `/v1/gullak/${fx.wallet}?cur=`,
  ]) {
    const { res, body, log } = await get(path)
    assert.equal(res.status, 400, path)
    assert.equal(typeof body.error, 'string')
    assert.equal(log.length, 0)
  }
  assert.equal((await get('/v1/nope')).res.status, 404)
})

test('coingecko errors come back as json and never carry the key', async () => {
  const denied = await get(
    `/v1/gullak/${fx.wallet}`,
    fake(() => ({ status: 401, body: { status: { error_message: 'bad key' } } })),
  )
  assert.equal(denied.res.status, 502)
  assert.match(denied.body.error, /coingecko 401/)
  assert.ok(!JSON.stringify(denied.body).includes(KEY))
  assert.equal(denied.res.headers.get('access-control-allow-origin'), '*')

  clearCaches()
  const res = await handle(
    new Request(`http://local/v1/gullak/${fx.wallet}`),
    {},
    { fetch: fake().fetch, now: () => fx.now },
  )
  assert.equal(res.status, 500)
  assert.deepEqual(await res.json(), { error: 'server has no COINGECKO_API_KEY' })
})

test('the old wallet route and health still work', async () => {
  const health = await get('/v1/health')
  assert.deepEqual(health.body, { ok: true, key: true })
  const tether = { tether: { inr: 92.4, usd: 1 } }
  const old = await get(
    `/v1/wallet/${fx.wallet}`,
    fake((p) => (p.startsWith('/simple/price?ids=tether') ? { status: 200, body: tether } : undefined)),
  )
  assert.equal(old.res.status, 200)
  assert.equal(old.body.inrPerUsd, 92.4)
  assert.ok(old.body.holdings.length > 0)
  assert.equal(old.body.source, 'Data by CoinGecko API')
})
