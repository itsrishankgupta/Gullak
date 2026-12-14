// GET /v1/gullak/<address>?cur=inr builds WalletData (src/features/gullak/contract.ts)
import {
  SKR_MINT,
  SOL_MINT,
  type Currency,
  type FxPoint,
  type Holding,
  type TokenInfo,
  type Trade,
  type WalletData,
} from '../src/features/gullak/contract.ts'
import { httpError, makeCg, type Cg, type Fetch } from './cg.ts'
import { DAY, readWindows, unix, windows, type Item } from './history.ts'
import { pickReceived, priceReceipts, type Transfer } from './received.ts'

export const CURRENCIES: Currency[] = ['usd', 'inr', 'jpy', 'gbp', 'eur', 'cad', 'aud', 'krw', 'hkd', 'sgd', 'aed']
// coingecko's wallet history starts around oct 2025. read at most the last two years, enough for this tax year
// and last year's, so a request doesn't grow forever
export const HISTORY_FROM = Date.UTC(2025, 9, 1) / 1000
const TWO_YEARS = 730 * 86_400
export const historyFrom = (now: number) => Math.max(HISTORY_FROM, now - TWO_YEARS)
export const TRADE_PAGES = 60
export const TRANSFER_PAGES = 40
const SKR_PAGES = 15
// skr went live on 21 jan 2026
const SKR_FROM = Date.UTC(2026, 0, 20) / 1000
const TOKEN_BATCHES = 10
const PAGING_MS = 20_000
// kept short: new sales should show within a couple of minutes
const CACHE_MS = 2 * 60_000
const FRESH_GAP_MS = 20_000
const lastFresh = new Map<string, number>()
const NATIVE_SOL = '11111111111111111111111111111111'

type TradeItem = Item & {
  attributes: {
    tx_hash: string
    from_token_address: string
    to_token_address: string
    from_token_amount: string
    to_token_amount: string
    price_from_in_usd: string | null
    price_to_in_usd: string | null
  }
}
type Balance = {
  address: string
  name: string | null
  symbol: string | null
  balance: string
  price_usd: string | null
  value_usd: string | null
}
type TokenStat = { address: string; average_buy_price_usd: string | null; total_buy_count: number }
type MultiToken = {
  attributes: { address: string; name: string | null; symbol: string | null; image_url: string | null }
}
type Named = { symbol: string | null; name: string | null }
type Slow = Pick<
  WalletData,
  'wallet' | 'at' | 'tokens' | 'trades' | 'tradesFrom' | 'truncated' | 'holdings' | 'received'
>
type Fx = Pick<WalletData, 'fxNow' | 'fx'>

const num = (s: string | null | undefined) => (s == null || s === '' ? null : Number(s))

function toTrade(x: TradeItem): Trade | null {
  const a = x.attributes
  const t: Trade = {
    t: unix(a.block_timestamp),
    tx: a.tx_hash,
    soldMint: a.from_token_address,
    soldAmount: Number(a.from_token_amount),
    soldUsd: Number(a.price_from_in_usd),
    boughtMint: a.to_token_address,
    boughtAmount: Number(a.to_token_amount),
    boughtUsd: Number(a.price_to_in_usd),
  }
  // a trade without a price is useless for tax and we won't make one up
  const ok = [t.soldAmount, t.soldUsd, t.boughtAmount, t.boughtUsd].every((n) => Number.isFinite(n) && n > 0)
  return ok ? t : null
}

async function holdings(cg: Cg, wallet: string, names: Map<string, Named>): Promise<Holding[]> {
  const [bal, pnl] = await Promise.all([
    cg.get<{ data: { attributes: { balances: Balance[] } } }>(
      `/onchain/wallets/${wallet}/balances?networks=solana&per_page=100`,
    ),
    cg
      .get<{ data: { attributes: { token_stats: TokenStat[] } } }>(
        `/onchain/wallets/${wallet}/pnl?networks=solana&per_page=300`,
      )
      .catch(() => null),
  ])
  const stats = new Map((pnl?.data.attributes.token_stats ?? []).map((s) => [s.address, s]))
  const byMint = new Map<string, Holding>()
  for (const b of bal.data.attributes.balances) {
    // native sol and wrapped sol are one coin for us, under the wrapped mint like in trades
    const mint = b.address === NATIVE_SOL ? SOL_MINT : b.address
    names.set(mint, { symbol: b.symbol, name: b.name })
    const amount = Number(b.balance)
    const valueUsd = num(b.value_usd)
    const prev = byMint.get(mint)
    if (prev) {
      prev.amount += amount
      prev.valueUsd = prev.valueUsd == null || valueUsd == null ? null : prev.valueUsd + valueUsd
      continue
    }
    const s = stats.get(mint)
    // no buys on record (airdrop, sent from elsewhere) means we don't know the cost. never 0
    const avg = s && s.total_buy_count > 0 ? num(s.average_buy_price_usd) : null
    byMint.set(mint, { mint, amount, priceUsd: num(b.price_usd), valueUsd, avgBuyUsd: avg && avg > 0 ? avg : null })
  }
  // no price usually means spam, and dust isn't worth a row
  return [...byMint.values()]
    .filter((h) => h.priceUsd != null && (h.valueUsd ?? 0) >= 0.01)
    .sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))
}

async function tokenInfo(cg: Cg, mints: string[], names: Map<string, Named>) {
  const unique = [...new Set(mints)]
  const batches: string[][] = []
  for (let i = 0; i < unique.length && batches.length < TOKEN_BATCHES; i += 30) batches.push(unique.slice(i, i + 30))
  const res = await Promise.all(
    batches.map((b) =>
      cg.get<{ data: MultiToken[] }>(`/onchain/networks/solana/tokens/multi/${b.join(',')}`).catch(() => null),
    ),
  )
  const out: Record<string, TokenInfo> = {}
  for (const x of res.flatMap((r) => r?.data ?? [])) {
    const a = x.attributes
    const logo = a.image_url && !a.image_url.includes('missing') ? a.image_url : null
    out[a.address] = { mint: a.address, symbol: a.symbol ?? '', name: a.name ?? '', logo }
  }
  for (const mint of unique) {
    const known = out[mint]
    const n = names.get(mint)
    // unknown token: say so with its address rather than invent a name
    const symbol = known?.symbol || n?.symbol || mint.slice(0, 4)
    const name = known?.name || n?.name || mint
    out[mint] = { mint, symbol, name, logo: known?.logo ?? null }
  }
  if (out[SOL_MINT]) out[SOL_MINT].name = 'Solana'
  return out
}

async function slow(cg: Cg, wallet: string, now: number): Promise<Slow> {
  const ws = windows(historyFrom(now), now)
  const deadline = Date.now() + PAGING_MS
  const names = new Map<string, Named>()
  const [tr, tf, held] = await Promise.all([
    readWindows<TradeItem>(cg.get, `/onchain/networks/solana/wallets/${wallet}/trades`, ws, TRADE_PAGES, deadline),
    readWindows<Transfer>(
      cg.get,
      `/onchain/networks/solana/wallets/${wallet}/transfers?direction=in`,
      ws,
      TRANSFER_PAGES,
      deadline,
    ),
    holdings(cg, wallet, names),
  ])
  const trades = tr.items
    .map(toTrade)
    .filter((t) => t != null)
    .sort((a, b) => a.t - b.t)
  for (const { attributes: a } of tf.items)
    if (!names.has(a.token_address)) names.set(a.token_address, { symbol: a.symbol ?? null, name: a.name ?? null })

  // a busy wallet can run out of transfer pages before it gets back to the skr claims,
  // so look further back for skr alone
  const skrOld =
    tf.truncated && tf.from > SKR_FROM
      ? await readWindows<Transfer>(
          cg.get,
          `/onchain/networks/solana/wallets/${wallet}/transfers?direction=in&token=${SKR_MINT}`,
          windows(SKR_FROM, tf.from - 1),
          SKR_PAGES,
          Date.now() + PAGING_MS,
        )
      : null
  const received = pickReceived(
    wallet,
    [...tf.items, ...(skrOld?.items ?? [])],
    tr.from,
    new Set(trades.map((t) => t.tx)),
    new Set(trades.map((t) => t.boughtMint)),
    new Set([...held.map((h) => h.mint), ...trades.map((t) => t.soldMint)]),
  )
  const mints = [
    ...held.map((h) => h.mint),
    ...received.map((r) => r.mint),
    ...[...trades].reverse().flatMap((t) => [t.soldMint, t.boughtMint]),
  ]
  // skr that came in but was sold since still needs today's price for "worth today"
  const needSkr = received.some((r) => r.mint === SKR_MINT) && !held.some((h) => h.mint === SKR_MINT)
  const [tokens, , skrNow] = await Promise.all([
    tokenInfo(cg, mints, names),
    priceReceipts(cg, received),
    needSkr
      ? cg.get<{ seeker?: { usd?: number } }>('/simple/price?ids=seeker&vs_currencies=usd').catch(() => null)
      : null,
  ])
  if (skrNow?.seeker?.usd)
    held.push({ mint: SKR_MINT, amount: 0, priceUsd: skrNow.seeker.usd, valueUsd: 0, avgBuyUsd: null })
  return {
    wallet,
    at: new Date(now * 1000).toISOString(),
    tokens,
    trades,
    tradesFrom: tr.from,
    truncated: tr.truncated || tf.truncated,
    holdings: held,
    received,
  }
}

async function fx(cg: Cg, cur: Currency, now: number): Promise<Fx> {
  const first = Math.floor(historyFrom(now) / DAY) * DAY
  if (cur === 'usd') {
    const fx: FxPoint[] = []
    for (let t = first; t <= now; t += DAY) fx.push({ t, rate: 1 })
    return { fxNow: 1, fx }
  }
  // usdc's price in the currency stands in for the dollar rate, one point a day at 00:00 utc
  const [range, spot] = await Promise.all([
    cg.get<{ prices: [number, number][] }>(
      `/coins/usd-coin/market_chart/range?vs_currency=${cur}&from=${historyFrom(now)}&to=${now}`,
    ),
    cg.get<Record<string, Record<string, number>>>(`/simple/price?ids=usd-coin&vs_currencies=${cur}&precision=full`),
  ])
  const byDay = new Map<number, number>()
  for (const [ms, rate] of range.prices) {
    const t = Math.floor(ms / 1000 / DAY) * DAY
    if (!byDay.has(t) && rate > 0) byDay.set(t, rate)
  }
  const fxNow = spot['usd-coin']?.[cur]
  if (!(fxNow > 0)) throw httpError(502, `CoinGecko sent no ${cur} rate`)
  return { fxNow, fx: [...byDay].map(([t, rate]) => ({ t, rate })).sort((a, b) => a.t - b.t) }
}

type Entry<T> = { at: number; p: Promise<T> }
const slowCache = new Map<string, Entry<Slow>>()
const fxCache = new Map<string, Entry<Fx>>()
const bodyCache = new Map<string, Entry<string>>()

export function clearCaches() {
  slowCache.clear()
  fxCache.clear()
  bodyCache.clear()
}

// keeps the promise, so two requests for the same wallet share one fetch
function cached<T>(map: Map<string, Entry<T>>, key: string, make: () => Promise<T>): Promise<T> {
  const hit = map.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.p
  const p = make()
  map.delete(key)
  map.set(key, { at: Date.now(), p })
  p.catch(() => map.get(key)?.p === p && map.delete(key))
  if (map.size > 300) map.delete(map.keys().next().value!)
  return p
}

export async function gullak(
  key: string | undefined,
  fetchFn: Fetch,
  wallet: string,
  cur: Currency,
  now: number,
  fresh = false,
) {
  const cg = makeCg(key, fetchFn)
  // pull-to-refresh asks for fresh data: drop this wallet's cached copy, but not more than once every 20 s
  if (fresh && Date.now() - (lastFresh.get(wallet) ?? 0) > FRESH_GAP_MS) {
    lastFresh.set(wallet, Date.now())
    slowCache.delete(wallet)
    for (const k of [...bodyCache.keys()]) if (k.startsWith(wallet + ':')) bodyCache.delete(k)
  }
  const body = await cached(bodyCache, `${wallet}:${cur}`, async () => {
    const [s, f] = await Promise.all([
      cached(slowCache, wallet, () => slow(cg, wallet, now)),
      cached(fxCache, cur, () => fx(cg, cur, now)),
    ])
    const data: WalletData = {
      wallet: s.wallet,
      at: s.at,
      currency: cur,
      fxNow: f.fxNow,
      fx: f.fx,
      tokens: s.tokens,
      trades: s.trades,
      tradesFrom: s.tradesFrom,
      truncated: s.truncated,
      holdings: s.holdings,
      received: s.received,
      source: 'Data by CoinGecko API',
    }
    return JSON.stringify(data)
  })
  return { body, calls: cg.calls() }
}
