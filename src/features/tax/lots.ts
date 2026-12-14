import { STABLE_MINTS, type FxPoint, type Holding, type Trade } from '../gullak/contract.ts'
import type { CostMethod } from './countries.ts'

// all money here is in the user's currency. nothing is rounded

export type CostSource = 'matched' | 'avg-buy' | 'unknown'

export type Part = {
  amount: number
  proceeds: number
  cost: number | null
  // whole days held. null when we never saw the buy
  days: number | null
  source: CostSource
}

export type Disposal = {
  t: number
  tx: string
  mint: string
  amount: number
  proceeds: number
  cost: number | null
  gain: number | null
  source: CostSource
  parts: Part[]
}

export type Skipped = { t: number; tx: string; mint: string; reason: 'no-price' | 'no-fx' | 'bad-amount' }

// extra acquisitions the caller vouches for, e.g. an airdrop valued at receipt
export type Buy = { t: number; tx: string; mint: string; amount: number; usd: number | null }

export type LotsInput = {
  trades: Trade[]
  method: CostMethod
  fx: FxPoint[]
  holdings?: Holding[]
  buys?: Buy[]
}

export type LotsResult = { disposals: Disposal[]; skipped: Skipped[] }

const DAY = 86_400
const DUST = 1e-9
const FX_GAP = 7 * DAY

export const isStable = (mint: string) => STABLE_MINTS.includes(mint)
const okPrice = (p: number | null | undefined): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0
const okAmount = (a: number) => Number.isFinite(a) && a > 0

// latest point on or before t. before the series starts we allow a week, then give up
export function fxAt(fx: FxPoint[], t: number): number | null {
  if (!fx.length) return null
  let lo = 0
  let hi = fx.length - 1
  if (t < fx[0].t) return fx[0].t - t <= FX_GAP && okPrice(fx[0].rate) ? fx[0].rate : null
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (fx[mid].t <= t) lo = mid
    else hi = mid - 1
  }
  return okPrice(fx[lo].rate) ? fx[lo].rate : null
}

export const daysHeld = (from: number, to: number) => Math.floor(to / DAY) - Math.floor(from / DAY)

type Chunk = { amount: number; cost: number | null; t: number | null }

type Lot = { t: number; amount: number; size: number; unit: number | null }

// fifo: oldest lot first
function takeFifo(lots: Lot[], amount: number): Chunk[] {
  const out: Chunk[] = []
  let left = amount
  while (left > amount * DUST && lots.length) {
    const lot = lots[0]
    const used = Math.min(lot.amount, left)
    out.push({ amount: used, cost: lot.unit == null ? null : used * lot.unit, t: lot.t })
    lot.amount -= used
    left -= used
    if (lot.amount <= lot.size * DUST) lots.shift()
  }
  if (left > amount * DUST) out.push({ amount: left, cost: null, t: null })
  return out
}

// average: one pool per coin. buys with no price sit in their own bucket and leave pro rata.
// the pool keeps a weighted mean buy time; no average-cost country splits by holding time, so it's only shown
type Pool = { amount: number; cost: number; tw: number; blind: number; blindTw: number }

function takeAverage(p: Pool, amount: number): Chunk[] {
  const out: Chunk[] = []
  const total = p.amount + p.blind
  const used = Math.min(amount, total)
  if (used > 0) {
    const f = used / total
    if (p.amount > 0) out.push({ amount: p.amount * f, cost: p.cost * f, t: p.tw / p.amount })
    if (p.blind > 0) out.push({ amount: p.blind * f, cost: null, t: p.blindTw / p.blind })
    const keep = 1 - f <= DUST ? 0 : 1 - f
    p.amount *= keep
    p.cost *= keep
    p.tw *= keep
    p.blind *= keep
    p.blindTw *= keep
  }
  const left = amount - used
  if (left > amount * DUST) out.push({ amount: left, cost: null, t: null })
  return out
}

type Event = { t: number; tx: string; side: 'buy' | 'sell'; mint: string; amount: number; usd: number }

export function buildDisposals(input: LotsInput): LotsResult {
  const { method, fx } = input
  const avgBuy = new Map<string, number>()
  for (const h of input.holdings ?? []) if (okPrice(h.avgBuyUsd)) avgBuy.set(h.mint, h.avgBuyUsd)

  const events: Event[] = []
  for (const tr of input.trades) {
    if (tr.soldMint === tr.boughtMint) continue
    // selling sol for a token is a disposal of sol and a buy of the token
    if (!isStable(tr.soldMint))
      events.push({ t: tr.t, tx: tr.tx, side: 'sell', mint: tr.soldMint, amount: tr.soldAmount, usd: tr.soldUsd })
    if (!isStable(tr.boughtMint))
      events.push({ t: tr.t, tx: tr.tx, side: 'buy', mint: tr.boughtMint, amount: tr.boughtAmount, usd: tr.boughtUsd })
  }
  for (const b of input.buys ?? []) {
    if (!isStable(b.mint))
      events.push({ t: b.t, tx: b.tx, side: 'buy', mint: b.mint, amount: b.amount, usd: b.usd ?? NaN })
  }
  // stable sort keeps trade order inside the same second
  events.sort((a, b) => a.t - b.t)

  const fifo = new Map<string, Lot[]>()
  const pools = new Map<string, Pool>()
  const disposals: Disposal[] = []
  const skipped: Skipped[] = []

  for (const ev of events) {
    const rate = fxAt(fx, ev.t)

    if (ev.side === 'buy') {
      if (!okAmount(ev.amount)) continue
      // no price or no fx: we still keep the coins, just with an unknown cost
      const unit = okPrice(ev.usd) && rate != null ? ev.usd * rate : null
      if (method === 'fifo') {
        const lots = fifo.get(ev.mint) ?? []
        lots.push({ t: ev.t, amount: ev.amount, size: ev.amount, unit })
        fifo.set(ev.mint, lots)
      } else {
        const p = pools.get(ev.mint) ?? { amount: 0, cost: 0, tw: 0, blind: 0, blindTw: 0 }
        if (unit == null) {
          p.blind += ev.amount
          p.blindTw += ev.amount * ev.t
        } else {
          p.amount += ev.amount
          p.cost += ev.amount * unit
          p.tw += ev.amount * ev.t
        }
        pools.set(ev.mint, p)
      }
      continue
    }

    if (!okAmount(ev.amount)) {
      skipped.push({ t: ev.t, tx: ev.tx, mint: ev.mint, reason: 'bad-amount' })
      continue
    }
    // take the coins out first so later sales match the right lots, even if we can't price this one
    const chunks =
      method === 'fifo'
        ? takeFifo(fifo.get(ev.mint) ?? [], ev.amount)
        : takeAverage(pools.get(ev.mint) ?? { amount: 0, cost: 0, tw: 0, blind: 0, blindTw: 0 }, ev.amount)
    if (!okPrice(ev.usd)) {
      skipped.push({ t: ev.t, tx: ev.tx, mint: ev.mint, reason: 'no-price' })
      continue
    }
    if (rate == null) {
      skipped.push({ t: ev.t, tx: ev.tx, mint: ev.mint, reason: 'no-fx' })
      continue
    }

    const fallback = avgBuy.get(ev.mint)
    const parts: Part[] = chunks.map((c) => {
      let cost = c.cost
      let source: CostSource = 'matched'
      if (cost == null) {
        // holdings avg buy price, valued at the sale day's fx
        if (fallback != null) {
          cost = c.amount * fallback * rate
          source = 'avg-buy'
        } else source = 'unknown'
      }
      return {
        amount: c.amount,
        proceeds: c.amount * ev.usd * rate,
        cost,
        days: c.t == null ? null : daysHeld(c.t, ev.t),
        source,
      }
    })

    const proceeds = parts.reduce((s, p) => s + p.proceeds, 0)
    const unknown = parts.some((p) => p.cost == null)
    const cost = unknown ? null : parts.reduce((s, p) => s + (p.cost ?? 0), 0)
    disposals.push({
      t: ev.t,
      tx: ev.tx,
      mint: ev.mint,
      amount: ev.amount,
      proceeds,
      cost,
      gain: cost == null ? null : proceeds - cost,
      source: unknown ? 'unknown' : parts.some((p) => p.source === 'avg-buy') ? 'avg-buy' : 'matched',
      parts,
    })
  }

  return { disposals, skipped }
}
