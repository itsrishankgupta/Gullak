import {
  SKR_MINT,
  SKR_STAKE_VAULT,
  SOL_MINT,
  STABLE_MINTS,
  type Received,
  type ReceivedKind,
} from '../src/features/gullak/contract.ts'
import type { Cg } from './cg.ts'
import { DAY, unix } from './history.ts'

export type Transfer = {
  id: string
  attributes: {
    block_timestamp: string
    tx_hash: string
    token_address: string
    amount: string
    from_address: string
    symbol?: string | null
    name?: string | null
  }
}

// the skr season 1 claims came in these sizes
const SKR_TIERS = new Set([5_000, 10_000, 40_000, 125_000, 750_000])
const MAX_OTHER = 25
const MAX_PRICED_OTHER = 8
const MAX_SKR_SPANS = 5

export function skrKind(amount: number, from: string): ReceivedKind {
  if (from === SKR_STAKE_VAULT) return 'skr-unstake'
  return SKR_TIERS.has(amount) ? 'skr-airdrop' : 'skr-other'
}

// transfers in that weren't one side of a swap. other tokens only when the wallet never bought them
// and they're worth something (still held with a price, or sold later), which leaves spam out.
// before swapsFrom we have no trades to check against, so only the sender can tell us what it was
export function pickReceived(
  wallet: string,
  transfers: Transfer[],
  swapsFrom: number,
  tradeTxs: Set<string>,
  bought: Set<string>,
  worth: Set<string>,
): Received[] {
  const skip = new Set([...STABLE_MINTS, SOL_MINT])
  const newest = transfers.map((x) => x.attributes).sort((a, b) => unix(b.block_timestamp) - unix(a.block_timestamp))
  const out: Received[] = []
  let other = 0
  for (const a of newest) {
    const amount = Number(a.amount)
    if (!(amount > 0) || tradeTxs.has(a.tx_hash) || a.from_address === wallet || skip.has(a.token_address)) continue
    const r = { t: unix(a.block_timestamp), tx: a.tx_hash, mint: a.token_address, amount, from: a.from_address }
    const sure = r.t >= swapsFrom
    if (a.token_address === SKR_MINT) {
      const kind = skrKind(amount, a.from_address)
      if (sure || kind !== 'skr-other') out.push({ ...r, kind, usdAtReceipt: null })
    } else if (sure && !bought.has(a.token_address) && worth.has(a.token_address) && other++ < MAX_OTHER)
      out.push({ ...r, kind: 'other', usdAtReceipt: null })
  }
  return out.reverse()
}

export function nearest(points: [number, number][], t: number, maxGap: number): number | null {
  let best: [number, number] | null = null
  for (const p of points) if (!best || Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p
  return best && Math.abs(best[0] - t) <= maxGap ? best[1] : null
}

// fills usdAtReceipt in place. a price we can't find stays null
export async function priceReceipts(cg: Cg, items: Received[]) {
  // the seeker chart is hourly when the range is 90 days or less, so ask in short spans
  const spans: Received[][] = []
  for (const r of items.filter((x) => x.mint === SKR_MINT).sort((a, b) => a.t - b.t)) {
    const span = spans.at(-1)
    if (span && r.t - span[0].t <= 85 * DAY) span.push(r)
    else spans.push([r])
  }
  const skr = spans.slice(-MAX_SKR_SPANS).map(async (span) => {
    const from = span[0].t - DAY
    const to = span[span.length - 1].t + DAY
    const ch = await cg
      .get<{ prices: [number, number][] }>(`/coins/seeker/market_chart/range?vs_currency=usd&from=${from}&to=${to}`)
      .catch(() => null)
    const points = (ch?.prices ?? []).map(([ms, p]) => [ms / 1000, p] as [number, number])
    for (const r of span) r.usdAtReceipt = nearest(points, r.t, 2 * 3600)
  })

  // long tail tokens: the hourly candle the transfer landed in, newest few only
  const others = items
    .filter((x) => x.kind === 'other')
    .sort((a, b) => b.t - a.t)
    .slice(0, MAX_PRICED_OTHER)
    .map(async (r) => {
      const res = await cg
        .get<{ data: { attributes: { ohlcv_list: number[][] } } }>(
          `/onchain/networks/solana/tokens/${r.mint}/ohlcv/hour?before_timestamp=${r.t + 3600}&limit=24&currency=usd`,
        )
        .catch(() => null)
      const candle = (res?.data?.attributes?.ohlcv_list ?? [])
        .filter((c) => c[0] <= r.t && r.t - c[0] < DAY)
        .sort((a, b) => b[0] - a[0])[0]
      if (candle && candle[4] > 0) r.usdAtReceipt = candle[4]
    })

  await Promise.all([...skr, ...others])
}
