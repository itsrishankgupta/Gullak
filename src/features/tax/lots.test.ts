import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SOL_MINT, USDC_MINT, USDT_MINT, type FxPoint, type Holding, type Trade } from '../gullak/contract.ts'
import { buildDisposals, fxAt } from './lots.ts'

const T = (iso: string) => Date.parse(iso) / 1000
const USD: FxPoint[] = [{ t: 0, rate: 1 }]
const close = (a: number | null, b: number, eps = 1e-6) => assert.ok(a != null && Math.abs(a - b) < eps, `${a} != ${b}`)

let n = 0
const swap = (
  iso: string,
  sold: string,
  soldAmount: number,
  soldUsd: number,
  bought: string,
  boughtAmount: number,
  boughtUsd: number,
): Trade => ({
  t: T(iso),
  tx: `tx${++n}`,
  soldMint: sold,
  soldAmount,
  soldUsd,
  boughtMint: bought,
  boughtAmount,
  boughtUsd,
})
const buy = (iso: string, mint: string, amount: number, usd: number) =>
  swap(iso, USDC_MINT, amount * usd, 1, mint, amount, usd)
const sell = (iso: string, mint: string, amount: number, usd: number) =>
  swap(iso, mint, amount, usd, USDC_MINT, amount * usd, 1)
const hold = (mint: string, avgBuyUsd: number | null): Holding => ({
  mint,
  amount: 0,
  priceUsd: null,
  valueUsd: null,
  avgBuyUsd,
})

const SOL = SOL_MINT
const BONK = 'bonk'
const WIF = 'wif'
const JUP = 'jup'

const twoBuysTwoSells = [
  buy('2026-01-01', SOL, 10, 100),
  buy('2026-02-01', SOL, 10, 150),
  sell('2026-03-01', SOL, 15, 200),
  sell('2026-04-01', SOL, 5, 120),
]

test('fifo takes the oldest lot first and splits partial lots', () => {
  const { disposals } = buildDisposals({ trades: twoBuysTwoSells, method: 'fifo', fx: USD })
  // 15 sold: 10 @100 + 5 @150 = 1,750 cost, 15 x 200 = 3,000 in, gain 1,250
  const [a, b] = disposals
  close(a.proceeds, 3000)
  close(a.cost, 1750)
  close(a.gain, 1250)
  assert.equal(a.parts.length, 2)
  assert.equal(a.source, 'matched')
  // last 5 come from the @150 lot: 600 in, 750 cost, loss 150
  close(b.cost, 750)
  close(b.gain, -150)
})

test('average cost pools every buy of a coin', () => {
  const { disposals } = buildDisposals({ trades: twoBuysTwoSells, method: 'average', fx: USD })
  // pool 20 for 2,500 = 125 each. 15 x 125 = 1,875, gain 3,000 - 1,875 = 1,125
  close(disposals[0].cost, 1875)
  close(disposals[0].gain, 1125)
  // 5 left at 125 = 625. 600 in, loss 25
  close(disposals[1].cost, 625)
  close(disposals[1].gain, -25)
})

test('average cost matches the NTA FAQ 2-4 example (moving average 3,080,200 yen)', () => {
  // fx 1, prices read as yen
  const trades = [
    buy('2026-03-01', 'btc', 4, 1_845_000 / 4),
    buy('2026-06-20', 'btc', 2, 1_650_000 / 2),
    sell('2026-07-10', 'btc', 2, 2_400_000 / 2),
    buy('2026-09-15', 'btc', 0.5, 542_800 / 0.5),
    sell('2026-11-30', 'btc', 3, 2_895_000 / 3),
  ]
  const { disposals } = buildDisposals({ trades, method: 'average', fx: USD })
  // 3,495,000 x 2/6 = 1,165,000. then (2,330,000 + 542,800) x 3/4.5 = 1,915,200
  close(disposals[0].cost, 1_165_000)
  close(disposals[1].cost, 1_915_200)
  close(disposals[0].cost! + disposals[1].cost!, 3_080_200)
})

test('selling sol for a token is a sale of sol and a buy of the token', () => {
  const trades = [
    buy('2026-01-01', SOL, 10, 100),
    swap('2026-03-01', SOL, 10, 200, BONK, 1_000_000, 0.002),
    sell('2026-04-01', BONK, 500_000, 0.004),
  ]
  const { disposals } = buildDisposals({ trades, method: 'fifo', fx: USD })
  assert.equal(disposals.length, 2)
  // sol: 2,000 in, 1,000 cost
  assert.equal(disposals[0].mint, SOL)
  close(disposals[0].gain, 1000)
  // bonk cost is what it was worth at the swap: 500k x 0.002 = 1,000. sold for 2,000
  assert.equal(disposals[1].mint, BONK)
  close(disposals[1].cost, 1000)
  close(disposals[1].gain, 1000)
})

test('stablecoins never make lots or gains', () => {
  const trades = [
    swap('2026-01-01', USDC_MINT, 100, 1, USDT_MINT, 100, 1),
    buy('2026-01-02', SOL, 1, 100),
    sell('2026-01-03', SOL, 1, 110),
  ]
  const { disposals } = buildDisposals({ trades, method: 'fifo', fx: USD })
  assert.equal(disposals.length, 1)
  assert.equal(disposals[0].mint, SOL)
})

test('no buy and no avg price: gain stays null, never 0', () => {
  const { disposals } = buildDisposals({ trades: [sell('2026-05-01', WIF, 100, 2)], method: 'fifo', fx: USD })
  assert.equal(disposals[0].source, 'unknown')
  assert.equal(disposals[0].cost, null)
  assert.equal(disposals[0].gain, null)
  close(disposals[0].proceeds, 200)
})

test('falls back to the avg buy price from holdings and marks it', () => {
  const { disposals } = buildDisposals({
    trades: [sell('2026-05-01', WIF, 100, 2)],
    method: 'fifo',
    fx: USD,
    holdings: [hold(WIF, 1.5)],
  })
  assert.equal(disposals[0].source, 'avg-buy')
  close(disposals[0].cost, 150)
  close(disposals[0].gain, 50)
})

test('some units matched, the rest from avg buy', () => {
  const trades = [buy('2026-01-01', JUP, 5, 1), sell('2026-02-01', JUP, 8, 2)]
  const { disposals } = buildDisposals({ trades, method: 'fifo', fx: USD, holdings: [hold(JUP, 0.8)] })
  const d = disposals[0]
  // 5 x 1 = 5 matched, 3 x 0.8 = 2.4 from avg. 16 in, gain 8.6
  close(d.cost, 7.4)
  close(d.gain, 8.6)
  assert.equal(d.source, 'avg-buy')
  assert.equal(d.parts[1].days, null)
})

test('a sale with no price is skipped and counted, but still uses up its lots', () => {
  const trades = [
    buy('2026-01-01', SOL, 5, 100),
    buy('2026-02-01', SOL, 5, 150),
    sell('2026-03-01', SOL, 5, 0),
    sell('2026-03-02', SOL, 1, NaN),
    sell('2026-04-01', SOL, 4, 200),
  ]
  const { disposals, skipped } = buildDisposals({ trades, method: 'fifo', fx: USD })
  assert.equal(skipped.length, 2)
  assert.equal(skipped[0].reason, 'no-price')
  // the @100 lot went with the unpriced sale, so this one is 4 @150 = 600
  assert.equal(disposals.length, 1)
  close(disposals[0].cost, 600)
})

test('a buy with no price makes a lot with unknown cost, which falls back to avg buy', () => {
  const trades = [buy('2026-01-01', JUP, 10, 0), sell('2026-01-11', JUP, 10, 2)]
  const a = buildDisposals({ trades, method: 'fifo', fx: USD }).disposals[0]
  assert.equal(a.gain, null)
  assert.equal(a.parts[0].days, 10)
  const b = buildDisposals({ trades, method: 'fifo', fx: USD, holdings: [hold(JUP, 1)] }).disposals[0]
  close(b.gain, 10)
  assert.equal(b.source, 'avg-buy')
})

test('bad amounts are skipped', () => {
  const { disposals, skipped } = buildDisposals({ trades: [sell('2026-01-01', SOL, 0, 100)], method: 'fifo', fx: USD })
  assert.equal(disposals.length, 0)
  assert.equal(skipped[0].reason, 'bad-amount')
})

test('float dust after selling a lot in pieces is not an unmatched part', () => {
  const trades = [
    buy('2026-01-01', SOL, 0.3, 10),
    sell('2026-01-02', SOL, 0.1, 20),
    sell('2026-01-03', SOL, 0.1, 20),
    sell('2026-01-04', SOL, 0.1, 20),
  ]
  for (const method of ['fifo', 'average'] as const) {
    const { disposals } = buildDisposals({ trades, method, fx: USD })
    assert.equal(disposals[2].source, 'matched')
    assert.equal(disposals[2].parts.length, 1)
    close(disposals[2].gain, 1)
  }
})

test('cost uses the buy-day fx and proceeds the sale-day fx', () => {
  const fx: FxPoint[] = [
    { t: T('2026-01-01'), rate: 85 },
    { t: T('2026-03-01'), rate: 90 },
  ]
  const trades = [
    buy('2026-01-01T10:00:00Z', SOL, 10, 100),
    sell('2026-03-02', SOL, 10, 120),
    sell('2026-03-02', WIF, 1, 60),
  ]
  const { disposals } = buildDisposals({ trades, method: 'fifo', fx, holdings: [hold(WIF, 50)] })
  // cost 10 x 100 x 85 = 85,000. in 10 x 120 x 90 = 108,000
  close(disposals[0].cost, 85_000)
  close(disposals[0].proceeds, 108_000)
  close(disposals[0].gain, 23_000)
  // avg buy fallback is valued at the sale day's rate: 50 x 90
  close(disposals[1].cost, 4_500)
})

test('holding days per lot when lots straddle a year', () => {
  const trades = [buy('2025-01-01', SOL, 10, 100), buy('2025-06-01', SOL, 10, 150), sell('2026-03-01', SOL, 15, 200)]
  const d = buildDisposals({ trades, method: 'fifo', fx: USD }).disposals[0]
  assert.deepEqual(
    d.parts.map((p) => [p.amount, p.days]),
    [
      [10, 424],
      [5, 273],
    ],
  )
})

test('extra buys (like an airdrop valued at receipt) count as lots', () => {
  const { disposals } = buildDisposals({
    trades: [sell('2026-06-01', 'skr', 1000, 0.03)],
    buys: [{ t: T('2026-05-01'), tx: 'drop', mint: 'skr', amount: 1000, usd: 0.02 }],
    method: 'fifo',
    fx: USD,
  })
  close(disposals[0].cost, 20)
  close(disposals[0].gain, 10)
  assert.equal(disposals[0].source, 'matched')
})

test('fx lookup', () => {
  const fx: FxPoint[] = [
    { t: T('2026-01-10'), rate: 85 },
    { t: T('2026-01-11'), rate: 86 },
  ]
  assert.equal(fxAt(fx, T('2026-01-11T15:00:00Z')), 86)
  assert.equal(fxAt(fx, T('2026-01-30')), 86)
  // a few days before the series: use the first point. months before: no rate
  assert.equal(fxAt(fx, T('2026-01-08')), 85)
  assert.equal(fxAt(fx, T('2025-11-01')), null)
  assert.equal(fxAt([], T('2026-01-10')), null)
})

test('no fx for the sale day means the sale is skipped', () => {
  const { disposals, skipped } = buildDisposals({ trades: [sell('2026-01-01', SOL, 1, 100)], method: 'fifo', fx: [] })
  assert.equal(disposals.length, 0)
  assert.equal(skipped[0].reason, 'no-fx')
})
