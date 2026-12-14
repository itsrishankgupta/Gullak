// tiny proxy between the app and coingecko, so the api key never ships inside the apk.
// plain fetch handler: runs on cloudflare workers as is, and locally through server/dev.ts
//
//   GET /v1/gullak/<solana address>?cur=inr   trades, holdings, received tokens, fx (WalletData)
//   GET /v1/wallet/<solana address>           holdings + average buy price + rupee rate (older screen)
//   GET /v1/health
//   POST /v1/devnet/faucet {address}          test sol + test usdc on devnet
//   POST /v1/seeker/nonce, /v1/seeker/verify  sign in with solana, then a genesis token check
import type { Currency } from '../src/features/gullak/contract.ts'
import { makeCg, type Cg, type Fetch, type HttpError } from './cg.ts'
import { CURRENCIES, gullak } from './gullak.ts'
import { faucet, FaucetError, isAddress, type FaucetEnv } from './faucet.ts'
import { issue, verify, SeekerError, type SeekerEnv } from './seeker.ts'

type Env = { COINGECKO_API_KEY?: string } & FaucetEnv & SeekerEnv
type Deps = { fetch: Fetch; now: () => number }

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const cache = new Map<string, { at: number; body: string }>()
const CACHE_MS = 60_000

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'cache-control': status === 200 ? 'public, max-age=60' : 'no-store',
      ...extra,
    },
  })

function fail(e: unknown) {
  const status = (e as HttpError).status
  if (status) return json({ error: (e as Error).message }, status)
  console.error(e)
  return json({ error: 'something went wrong reading CoinGecko data' }, 500)
}

type Balance = {
  address: string
  name: string
  symbol: string
  decimals: number
  coingecko_coin_id: string | null
  balance: string
  price_usd: string | null
  value_usd: string | null
  h24_price_change_percentage: string | null
  total_reserve_in_usd: string | null
}
type TokenStat = {
  address: string
  average_buy_price_usd: string | null
  total_buy_count: number
  realized_pnl_usd: string | null
  unrealized_pnl_usd: string | null
  total_buy_token_amount: string
  total_buy_usd: string
  total_sell_token_amount: string
  total_sell_usd: string
}

const num = (s: string | null | undefined) => (s == null || s === '' ? null : Number(s))

async function wallet(cg: Cg, address: string) {
  const [bal, pnl, fx] = await Promise.all([
    cg.get<{ data: { attributes: { balances: Balance[]; total_value_usd: string } } }>(
      `/onchain/wallets/${address}/balances?networks=solana&per_page=100`,
    ),
    cg
      .get<{ data: { attributes: { token_stats: TokenStat[]; total_realized_pnl_usd: string } } }>(
        `/onchain/wallets/${address}/pnl?networks=solana&per_page=300`,
      )
      .catch(() => null),
    cg.get<{ tether: { inr: number; usd: number } }>('/simple/price?ids=tether&vs_currencies=inr,usd&precision=full'),
  ])
  const stats = new Map((pnl?.data.attributes.token_stats ?? []).map((t) => [t.address, t]))
  const inrPerUsd = fx.tether.inr / fx.tether.usd
  const holdings = bal.data.attributes.balances
    .map((b) => {
      const s = stats.get(b.address)
      // no buys on record (airdrop, transfer in) means we don't know the cost. never treat it as free
      const avgBuyUsd = s && s.total_buy_count > 0 ? num(s.average_buy_price_usd) : null
      return {
        mint: b.address,
        symbol: b.symbol,
        name: b.name,
        coingeckoId: b.coingecko_coin_id,
        amount: Number(b.balance),
        priceUsd: num(b.price_usd),
        valueUsd: num(b.value_usd),
        reserveUsd: num(b.total_reserve_in_usd),
        change24h: num(b.h24_price_change_percentage),
        avgBuyUsd,
        realizedUsd: num(s?.realized_pnl_usd),
        sellCount: s ? Number(s.total_sell_token_amount) > 0 : false,
      }
    })
    .filter((h) => h.priceUsd != null && (h.valueUsd ?? 0) >= 0.01)
  return {
    wallet: address,
    at: new Date().toISOString(),
    inrPerUsd,
    totalValueUsd: num(bal.data.attributes.total_value_usd),
    realizedUsd: num(pnl?.data.attributes.total_realized_pnl_usd),
    pnlAvailable: pnl != null,
    holdings,
    source: 'Data by CoinGecko API',
  }
}

export async function handle(req: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(req.url)
  if (req.method === 'OPTIONS')
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST',
        'access-control-allow-headers': 'content-type',
      },
    })
  if (req.method === 'POST') return post(req, url, env)
  if (req.method !== 'GET') return json({ error: 'GET or POST only' }, 405)
  if (url.pathname === '/v1/health') return json({ ok: true, key: Boolean(env.COINGECKO_API_KEY) })

  const g = url.pathname.match(/^\/v1\/gullak\/([^/]+)$/)
  if (g) {
    if (!SOLANA_ADDRESS.test(g[1])) return json({ error: "that doesn't look like a Solana address" }, 400)
    const cur = (url.searchParams.get('cur') ?? 'usd').toLowerCase()
    if (!CURRENCIES.includes(cur as Currency))
      return json({ error: `currency must be one of ${CURRENCIES.join(', ')}` }, 400)
    try {
      const nowS = Math.floor(deps.now() / 1000)
      const r = await gullak(
        env.COINGECKO_API_KEY,
        deps.fetch,
        g[1],
        cur as Currency,
        nowS,
        url.searchParams.get('fresh') === '1',
      )
      return json(r.body, 200, { 'x-coingecko-calls': String(r.calls), 'cache-control': 'no-store' })
    } catch (e) {
      return fail(e)
    }
  }

  const m = url.pathname.match(/^\/v1\/wallet\/([^/]+)$/)
  if (!m) return json({ error: 'not found' }, 404)
  if (!SOLANA_ADDRESS.test(m[1])) return json({ error: "that doesn't look like a Solana address" }, 400)
  const hit = cache.get(m[1])
  if (hit && Date.now() - hit.at < CACHE_MS) return json(hit.body)
  try {
    const body = JSON.stringify(await wallet(makeCg(env.COINGECKO_API_KEY, deps.fetch), m[1]))
    cache.set(m[1], { at: Date.now(), body })
    if (cache.size > 500) cache.delete(cache.keys().next().value!)
    return json(body)
  } catch (e) {
    return fail(e)
  }
}

async function post(req: Request, url: URL, env: Env) {
  const body = await req.json().catch(() => null)
  try {
    if (url.pathname === '/v1/devnet/faucet') {
      const to = (body as { address?: unknown } | null)?.address
      if (!isAddress(to)) return json({ error: "that doesn't look like a Solana address" }, 400)
      return json(
        await faucet(env, to, req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for') ?? ''),
        200,
        { 'cache-control': 'no-store' },
      )
    }
    if (url.pathname === '/v1/seeker/nonce')
      return json(await issue(env, url.host), 200, { 'cache-control': 'no-store' })
    if (url.pathname === '/v1/seeker/verify') return json(await verify(env, body), 200, { 'cache-control': 'no-store' })
  } catch (e) {
    if (e instanceof FaucetError || e instanceof SeekerError) return json({ error: e.message }, e.status)
    console.error(e)
    return json({ error: 'something went wrong' }, 500)
  }
  return json({ error: 'not found' }, 404)
}

export default {
  fetch: (req: Request, env: Env) => handle(req, env, { fetch: (input, init) => fetch(input, init), now: Date.now }),
}
