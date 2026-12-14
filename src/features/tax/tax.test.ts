import { test } from 'node:test'
import assert from 'node:assert/strict'
import { USDC_MINT, type FxPoint, type Trade } from '../gullak/contract.ts'
import { COUNTRIES, COUNTRY_LIST } from './countries.ts'
import { buildDisposals, type Disposal } from './lots.ts'
import { incomeTax, nextKeyDate, payBy, ratesFor, taxYearOf, yearTax, type IncomeIn } from './tax.ts'

const T = (iso: string) => Date.parse(iso) / 1000
const NOW = T('2026-12-14T12:00:00Z')
const USD: FxPoint[] = [{ t: 0, rate: 1 }]
const close = (a: number | null | undefined, b: number, eps = 1e-6) =>
  assert.ok(a != null && Math.abs(a - b) < eps, `${a} != ${b}`)

// one sale with one lot. days = how long that lot was held
const sale = (iso: string, proceeds: number, cost: number | null, days: number | null = 30): Disposal => {
  const source = cost == null ? 'unknown' : 'matched'
  return {
    t: T(iso),
    tx: iso,
    mint: 'm',
    amount: 1,
    proceeds,
    cost,
    gain: cost == null ? null : proceeds - cost,
    source,
    parts: [{ amount: 1, proceeds, cost, days, source }],
  }
}

const { us, in: india, jp, gb, de, ca, au, kr, hk, sg, ae, other } = COUNTRIES

test('us: a short-term loss cuts a long-term gain', () => {
  // st: -1,000. lt: +5,000. net lt 4,000 at 15% (22% bracket) = 600
  const y = yearTax(
    us,
    { bracket: '22' },
    [sale('2026-03-01', 1000, 2000, 30), sale('2026-06-01', 6000, 1000, 400)],
    NOW,
  )
  close(y.tax, 600)
  close(y.taxable, 4000)
  close(y.sales[0].setAside, 0)
  close(y.sales[1].setAside, 600)
  // without the loss: 5,000 x 15% = 750
  close(y.lossSaved, 150)
  close(y.net, 4000)
  assert.equal(y.year.label, '2026')
})

test('us: short-term at the bracket, long-term at the mapped rate', () => {
  // 24% bracket: 2,000 short x 24% = 480, 2,000 long x 15% = 300
  const y = yearTax(
    us,
    { bracket: '24' },
    [sale('2026-02-01', 3000, 1000, 365), sale('2026-02-02', 3000, 1000, 366)],
    NOW,
  )
  close(y.sales[0].setAside, 480)
  close(y.sales[1].setAside, 300)
  close(y.tax, 780)
  // 10% bracket pays 0% long-term, 37% pays 20%
  assert.equal(ratesFor(us, { bracket: '10' }).long, 0)
  assert.equal(ratesFor(us, { bracket: '37' }).long, 0.2)
  assert.equal(ratesFor(us, { bracket: '35-top' }).long, 0.2)
})

test('us: one sale whose lots straddle the 1 year mark is split', () => {
  const buy = (iso: string, amount: number, usd: number): Trade => ({
    t: T(iso),
    tx: iso,
    soldMint: USDC_MINT,
    soldAmount: amount * usd,
    soldUsd: 1,
    boughtMint: 'sol',
    boughtAmount: amount,
    boughtUsd: usd,
  })
  const trades = [
    buy('2025-01-01', 10, 100),
    buy('2025-06-01', 10, 150),
    {
      t: T('2026-03-01'),
      tx: 's',
      soldMint: 'sol',
      soldAmount: 15,
      soldUsd: 200,
      boughtMint: USDC_MINT,
      boughtAmount: 3000,
      boughtUsd: 1,
    },
  ]
  const { disposals } = buildDisposals({ trades, method: 'fifo', fx: USD })
  const y = yearTax(us, { bracket: '22' }, disposals, NOW)
  // 10 held 424 days: 10 x (200 - 100) = 1,000 long. 5 held 273 days: 5 x 50 = 250 short
  close(y.sales[0].long, 1000)
  close(y.sales[0].short, 250)
  // 250 x 22% + 1,000 x 15% = 55 + 150
  close(y.tax, 205)
})

test('running set-aside: an earlier loss shrinks the next suggestion', () => {
  // us 22%, all short. loss 800 first, then gain 1,000. net 200 x 22% = 44, not 220
  const y = yearTax(us, { bracket: '22' }, [sale('2026-04-01', 200, 1000), sale('2026-05-01', 2000, 1000)], NOW)
  close(y.sales[0].setAside, 0)
  close(y.sales[1].setAside, 44)
  close(y.sales[1].taxAfter, 44)
})

test('unknown cost: no suggestion, counted, and it changes nothing else', () => {
  const y = yearTax(us, { bracket: '22' }, [sale('2026-04-01', 500, null), sale('2026-05-01', 2000, 1000)], NOW)
  assert.equal(y.sales[0].setAside, null)
  assert.equal(y.sales[0].short, null)
  assert.equal(y.unknownCost, 1)
  close(y.tax, 220)
})

test('india: down overall but still owes on the winner', () => {
  // win +3,000, lose -7,000. net -4,000, tax 3,000 x 31.2% = 936. tds 1% of 12,000 = 120
  const y = yearTax(india, {}, [sale('2026-05-01', 2000, 9000), sale('2026-06-01', 10000, 7000)], NOW)
  close(y.net, -4000)
  close(y.tax, 936)
  close(y.sales[0].setAside, 0)
  close(y.sales[1].setAside, 936)
  close(y.tds, 120)
  close(y.sales[1].tds, 100)
  assert.equal(y.lossSaved, null)
  assert.equal(y.year.label, '2026-27')
})

test('india: tax year starts 1 april (IST)', () => {
  // 23:00 IST on 31 mar vs 00:30 IST on 1 apr
  assert.equal(taxYearOf(india, T('2027-03-31T17:30:00Z')).label, '2026-27')
  assert.equal(taxYearOf(india, T('2027-03-31T19:00:00Z')).label, '2027-28')
  // last year's sale stays out of this year's total
  const y = yearTax(
    india,
    {},
    [sale('2026-03-31T12:00:00Z', 5000, 1000), sale('2026-04-01T12:00:00Z', 2000, 1000)],
    NOW,
  )
  assert.equal(y.sales.length, 1)
  close(y.tax, 312)
})

test('uk: £3,000 allowance after losses', () => {
  // gain 10,000, loss 2,000. net 8,000 - 3,000 = 5,000. higher 24% = 1,200, basic 18% = 900
  const ds = [sale('2026-05-01', 12000, 2000), sale('2026-06-01', 1000, 3000)]
  close(yearTax(gb, { bracket: 'higher' }, ds, NOW).tax, 1200)
  const basic = yearTax(gb, { bracket: 'basic' }, ds, NOW)
  close(basic.tax, 900)
  close(basic.taxable, 5000)
  // without the loss: 7,000 x 18% = 1,260
  close(basic.lossSaved, 360)
})

test('uk: running set-aside with the allowance and a loss', () => {
  // +2,000 (under 3,000, nothing). -1,000. +4,000: net 5,000 - 3,000 = 2,000 x 24% = 480 (720 without the loss)
  const y = yearTax(
    gb,
    { bracket: 'higher' },
    [sale('2026-05-01', 3000, 1000), sale('2026-06-01', 1000, 2000), sale('2026-07-01', 5000, 1000)],
    NOW,
  )
  assert.deepEqual(
    y.sales.map((s) => s.setAside),
    [0, 0, 480],
  )
})

test('uk: tax year starts 6 april', () => {
  assert.equal(taxYearOf(gb, T('2027-04-05T23:00:00Z')).label, '2026-27')
  assert.equal(taxYearOf(gb, T('2027-04-06T00:30:00Z')).label, '2027-28')
})

test('japan: nta example gain at the 20.2% band', () => {
  // proceeds 5,295,000 - moving average cost 3,080,200 = 2,214,800. x (10% x 1.021 + 10%) = 447,611.08
  const buy = (iso: string, amount: number, total: number): Trade => ({
    t: T(iso),
    tx: iso,
    soldMint: USDC_MINT,
    soldAmount: total,
    soldUsd: 1,
    boughtMint: 'btc',
    boughtAmount: amount,
    boughtUsd: total / amount,
  })
  const sell = (iso: string, amount: number, total: number): Trade => ({
    t: T(iso),
    tx: iso,
    soldMint: 'btc',
    soldAmount: amount,
    soldUsd: total / amount,
    boughtMint: USDC_MINT,
    boughtAmount: total,
    boughtUsd: 1,
  })
  const trades = [
    buy('2026-03-01', 4, 1_845_000),
    buy('2026-06-20', 2, 1_650_000),
    sell('2026-07-10', 2, 2_400_000),
    buy('2026-09-15', 0.5, 542_800),
    sell('2026-11-30', 3, 2_895_000),
  ]
  const { disposals } = buildDisposals({ trades, method: jp.method, fx: USD })
  const y = yearTax(jp, { bracket: '20.2' }, disposals, NOW)
  close(y.net, 2_214_800, 1e-4)
  close(y.tax, 447_611.08, 1e-4)
})

test('japan: crypto losses cut crypto gains in the same year', () => {
  // 1,000,000 - 400,000 = 600,000 x (20% x 1.021 + 10%) = 182,520
  const y = yearTax(
    jp,
    { bracket: '30.4' },
    [sale('2026-02-01', 1_500_000, 500_000), sale('2026-03-01', 100_000, 500_000)],
    NOW,
  )
  close(y.tax, 182_520, 1e-4)
  close(ratesFor(jp, { bracket: '15.1' }).short, 0.15105)
})

test('germany: €1,000 freigrenze is a cliff', () => {
  // +600: under 1,000, nothing. +400: net 1,000, all of it at 35% = 350. -50: net 950, back to 0
  const y = yearTax(
    de,
    { bracket: '35' },
    [sale('2026-03-01', 1600, 1000, 100), sale('2026-04-01', 1400, 1000, 100), sale('2026-05-01', 950, 1000, 100)],
    NOW,
  )
  assert.deepEqual(
    y.sales.map((s) => s.setAside),
    [0, 350, 0],
  )
  assert.equal(y.sales[2].taxAfter, 0)
  assert.equal(y.tax, 0)
  // 999 net: nothing
  assert.equal(yearTax(de, { bracket: '35' }, [sale('2026-03-01', 1999, 1000, 10)], NOW).tax, 0)
})

test('germany: coins held over a year are tax free, and their losses do not count', () => {
  // short +2,000 at 35% = 700. long -3,000 and long +5,000 are ignored
  const y = yearTax(
    de,
    { bracket: '35' },
    [sale('2026-03-01', 3000, 1000, 100), sale('2026-04-01', 1000, 4000, 500), sale('2026-05-01', 6000, 1000, 400)],
    NOW,
  )
  close(y.tax, 700)
  // 365 days is still a year or less, 366 is over
  close(yearTax(de, { bracket: '35' }, [sale('2026-03-01', 3000, 1000, 365)], NOW).tax, 700)
  assert.equal(yearTax(de, { bracket: '35' }, [sale('2026-03-01', 3000, 1000, 366)], NOW).tax, 0)
})

test('canada: half the net gain is taxed', () => {
  // +10,000 -2,000 = 8,000. half = 4,000 x 30% = 1,200. without the loss 5,000 x 30% = 1,500
  const y = yearTax(ca, { bracket: '30' }, [sale('2026-03-01', 12000, 2000), sale('2026-04-01', 1000, 3000)], NOW)
  close(y.taxable, 4000)
  close(y.tax, 1200)
  close(y.lossSaved, 300)
})

test('australia: losses go on short gains first, then the 50% discount', () => {
  // long +10,000, short +2,000, loss -3,000. short 2,000 - 3,000 = -1,000, so long 9,000. half = 4,500 x 32% = 1,440
  const y = yearTax(
    au,
    { bracket: '32' },
    [sale('2026-08-01', 11000, 1000, 400), sale('2026-09-01', 3000, 1000, 100), sale('2026-10-01', 1000, 4000, 50)],
    NOW,
  )
  close(y.taxable, 4500)
  close(y.tax, 1440)
  // 365 days: no discount, 1,000 x 32% = 320. 366 days: half, 160
  close(yearTax(au, { bracket: '32' }, [sale('2026-08-01', 2000, 1000, 365)], NOW).tax, 320)
  close(yearTax(au, { bracket: '32' }, [sale('2026-08-01', 2000, 1000, 366)], NOW).tax, 160)
})

test('australia: tax year starts 1 july (AEST)', () => {
  assert.equal(taxYearOf(au, T('2027-06-30T13:00:00Z')).label, '2026-27')
  assert.equal(taxYearOf(au, T('2027-06-30T14:30:00Z')).label, '2027-28')
  // a sale in jun 2026 belongs to 2025-26 and stays out
  const y = yearTax(au, { bracket: '32' }, [sale('2026-06-15', 2000, 1000), sale('2026-07-15', 2000, 1000)], NOW)
  assert.equal(y.sales.length, 1)
})

test('calendar year elsewhere', () => {
  // 23:00 new york time on 31 dec vs 00:30 on 1 jan
  assert.equal(taxYearOf(us, T('2027-01-01T04:00:00Z')).label, '2026')
  assert.equal(taxYearOf(us, T('2027-01-01T05:30:00Z')).label, '2027')
  assert.equal(taxYearOf(jp, T('2026-12-31T16:00:00Z')).label, '2027')
  const y = taxYearOf(de, NOW)
  assert.equal(new Date((y.start + 3600) * 1000).toISOString().slice(0, 10), '2026-01-01')
})

test('zero-tax countries: always 0, with their line', () => {
  const lines: Record<string, string> = {
    kr: "South Korea doesn't tax crypto gains for individuals until 2029.",
    hk: 'No tax on crypto gains for individual investors. Trading as a business is different.',
    sg: 'No tax on crypto gains for individual investors. Trading as a business is different.',
    ae: 'No personal tax on crypto gains.',
  }
  for (const c of [kr, hk, sg, ae]) {
    const y = yearTax(c, {}, [sale('2026-05-01', 50000, 1000), sale('2026-06-01', 50000, null)], NOW)
    assert.equal(y.tax, 0)
    assert.deepEqual(
      y.sales.map((s) => s.setAside),
      [0, 0],
    )
    assert.equal(y.line, lines[c.code])
    assert.equal(nextKeyDate(c, NOW), null)
  }
})

test('somewhere else: the % you type, on the net', () => {
  // +1,000 -200 = 800 x 25% = 200
  const ds = [sale('2026-05-01', 2000, 1000), sale('2026-06-01', 800, 1000)]
  close(yearTax(other, { customPct: 25 }, ds, NOW).tax, 200)
  assert.equal(yearTax(other, {}, ds, NOW).tax, 0)
})

test('key dates and pay-by dates', () => {
  assert.equal(nextKeyDate(us, NOW)?.date, '2027-01-15')
  assert.equal(payBy(us, T('2026-12-10'))?.date, '2027-01-15')
  assert.equal(payBy(us, T('2027-02-01'))?.label, 'Q1 estimated tax for 2027')

  // india: tomorrow is the 75% advance tax date
  assert.equal(nextKeyDate(india, NOW)?.date, '2026-12-15')
  assert.equal(payBy(india, T('2026-12-20'))?.date, '2027-03-15')

  // uk: the jan 2027 date is for last year's gains, this year's tax is due jan 2028
  assert.equal(nextKeyDate(gb, NOW)?.date, '2027-01-31')
  assert.equal(payBy(gb, T('2026-12-10'))?.date, '2028-01-31')

  // japan: a window, still "next" until it closes
  assert.equal(nextKeyDate(jp, T('2027-03-01'))?.date, '2027-02-16')
  assert.equal(nextKeyDate(jp, T('2027-03-16')), null)

  assert.equal(payBy(ca, NOW)?.date, '2027-04-30')
  assert.equal(payBy(de, NOW)?.date, '2027-08-02')
  assert.equal(payBy(au, NOW)?.date, '2027-11-22')
  assert.equal(nextKeyDate(au, NOW)?.date, '2027-06-30')
})

const drop = (iso: string, amount: number, usd: number | null, kind: IncomeIn['kind'] = 'airdrop'): IncomeIn => ({
  t: T(iso),
  tx: iso,
  mint: 'skr',
  amount,
  usdAtReceipt: usd,
  kind,
})

test('income: us staking at the bracket rate', () => {
  // 100 x $2 = $200 x 22% = 44
  const r = incomeTax(us, { bracket: '22' }, [drop('2026-06-01', 100, 2, 'staking')], USD, NOW)
  close(r.items[0].value, 200)
  close(r.items[0].setAside, 44)
  assert.equal(r.items[0].rule, 'income')
})

test('income: germany €256 limit is a cliff too', () => {
  // 200 alone: nothing. +100 = 300, all of it x 35% = 105
  const r = incomeTax(
    de,
    { bracket: '35' },
    [drop('2026-03-01', 200, 1, 'staking'), drop('2026-04-01', 100, 1, 'staking')],
    USD,
    NOW,
  )
  assert.deepEqual(
    r.items.map((i) => i.setAside),
    [0, 105],
  )
})

test('income: india shows the value only', () => {
  const fx: FxPoint[] = [{ t: T('2026-01-01'), rate: 90 }]
  const r = incomeTax(india, {}, [drop('2026-06-01', 1000, 0.02)], fx, NOW)
  // 1,000 x 0.02 x 90 = 1,800
  close(r.items[0].value, 1800)
  assert.equal(r.items[0].setAside, null)
  assert.equal(r.items[0].note, 'India has no rule for airdrops yet')
})

test('income: uk airdrop depends, set aside at the income rate', () => {
  // 1,000 x 40% (higher rate income tax) = 400
  const r = incomeTax(gb, { bracket: 'higher' }, [drop('2026-06-01', 1000, 1)], USD, NOW)
  assert.equal(r.items[0].rule, 'depends')
  close(r.items[0].setAside, 400)
})

test('income: zero-tax countries and missing prices', () => {
  const k = incomeTax(kr, {}, [drop('2026-06-01', 1000, 1)], USD, NOW)
  assert.equal(k.items[0].setAside, 0)
  const u = incomeTax(us, { bracket: '22' }, [drop('2026-06-01', 1000, null)], USD, NOW)
  assert.equal(u.items[0].value, null)
  assert.equal(u.items[0].setAside, null)
  assert.equal(u.unknownValue, 1)
})

test('every country is complete', () => {
  assert.equal(COUNTRY_LIST.length, 12)
  for (const c of COUNTRY_LIST) {
    assert.ok(c.rule.length > 0, c.code)
    if (c.group === 'bracket')
      assert.ok(
        c.brackets.some((b) => b.id === c.defaultBracket),
        c.code,
      )
    if (c.code !== 'other') assert.ok(c.sources.length > 0, c.code)
    const days = c.dates.map((d) => d.date)
    assert.deepEqual(days, [...days].sort(), c.code)
  }
})
