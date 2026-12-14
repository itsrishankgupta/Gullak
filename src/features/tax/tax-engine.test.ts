import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextAdvanceTaxDate, sell, sellEverything, taxYear, type Holding } from './tax-engine.ts'

const r = Math.round

test('a winner is taxed 31.2% on its gain', () => {
  const s = sell({
    mint: 'w',
    symbol: 'WIF',
    amount: 100,
    priceInr: 79,
    costInr: 2900,
    exitLossInr: 120,
    feeRate: 0.006,
  })
  assert.equal(r(s.valueInr), 7900)
  assert.equal(r(s.proceedsInr), 7780)
  assert.equal(r(s.gainInr!), 4880)
  assert.equal(r(s.taxInr!), 1523)
  assert.equal(r(s.tdsInr), 78)
  assert.equal(r(s.keepInr), r(7780 - 47.4 - 1522.56))
})

test("a loser pays no tax, and its loss doesn't help the winner", () => {
  const hs: Holding[] = [
    { mint: 'a', symbol: 'WIN', amount: 1, priceInr: 10000, costInr: 7000, feeRate: 0 },
    { mint: 'b', symbol: 'LOSE', amount: 1, priceInr: 2000, costInr: 9000, feeRate: 0 },
  ]
  const s = sellEverything(hs)
  // overall down 4,000 but still owes tax on the 3,000 gain
  assert.equal(r(s.netGainInr), -4000)
  assert.equal(r(s.taxInr), r(3000 * 0.312))
  assert.equal(r(s.unusedLossInr), 7000)
  assert.equal(s.winners, 1)
  assert.equal(r(s.keepInr), 12000 - 936)
})

test('unknown cost means no tax guess, and we count it', () => {
  const s = sellEverything([{ mint: 'x', symbol: 'X', amount: 2, priceInr: 50, costInr: null, feeRate: 0 }])
  assert.equal(s.missingCost, 1)
  assert.equal(s.taxInr, 0)
  assert.equal(s.items[0].taxInr, null)
})

test('selling half scales cost and price drop', () => {
  const s = sell(
    { mint: 'j', symbol: 'JUP', amount: 10, priceInr: 980, costInr: 6200, exitLossInr: 40, feeRate: 0 },
    0.5,
  )
  assert.equal(r(s.valueInr), 4900)
  assert.equal(r(s.costInr!), 3100)
  assert.equal(r(s.exitLossInr), 20)
  assert.equal(r(s.gainInr!), 1780)
})

test('tax year runs 1 april to 31 march', () => {
  assert.equal(taxYear(new Date('2026-12-10')).label, '2026-27')
  assert.equal(taxYear(new Date('2027-02-01')).label, '2026-27')
  assert.equal(taxYear(new Date('2026-03-31')).label, '2025-26')
})

test('next advance tax date after 15 dec is 15 mar', () => {
  const d = nextAdvanceTaxDate(new Date('2026-12-20'))!
  assert.equal(d.date.toISOString().slice(0, 10), '2027-03-15')
  assert.equal(d.share, 1)
  assert.equal(nextAdvanceTaxDate(new Date('2026-12-10'))!.date.toISOString().slice(0, 10), '2026-12-15')
})
