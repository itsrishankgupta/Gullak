import type { FxPoint } from '../gullak/contract.ts'
import type { Country, CountryCode, IncomeRule, KeyDate } from './countries.ts'
import { fxAt, type Disposal } from './lots.ts'

// rough numbers for planning, not tax advice. money is in the user's currency and never rounded here

export type Choice = { bracket?: string; customPct?: number }
export type Rates = { short: number; long: number; income: number }
export type TaxYear = { start: number; end: number; label: string }
export type Buckets = { stGain: number; stLoss: number; ltGain: number; ltLoss: number }

export function ratesFor(c: Country, choice: Choice = {}): Rates {
  if (c.group === 'none') return { short: 0, long: 0, income: 0 }
  if (c.group === 'flat') {
    const r = c.flatRate ?? 0
    return { short: r, long: r, income: r }
  }
  if (c.group === 'custom') {
    // no % typed yet = 0. the ui should ask before showing anything
    const p = choice.customPct
    const r = typeof p === 'number' && Number.isFinite(p) ? Math.min(100, Math.max(0, p)) / 100 : 0
    return { short: r, long: r, income: r }
  }
  const b =
    c.brackets.find((x) => x.id === choice.bracket) ??
    c.brackets.find((x) => x.id === c.defaultBracket) ??
    c.brackets[0]
  return { short: b.short, long: b.long, income: b.income }
}

const offset = (c: Country) => c.utcOffsetMin * 60

// local calendar day as yyyy-mm-dd
export const localDay = (c: Country, t: number) => new Date((t + offset(c)) * 1000).toISOString().slice(0, 10)

export function taxYearOf(c: Country, at: number): TaxYear {
  const off = offset(c)
  const d = new Date((at + off) * 1000)
  const { month, day } = c.yearStart
  const m = d.getUTCMonth() + 1
  let y = d.getUTCFullYear()
  if (m < month || (m === month && d.getUTCDate() < day)) y -= 1
  return {
    start: Date.UTC(y, month - 1, day) / 1000 - off,
    end: Date.UTC(y + 1, month - 1, day) / 1000 - off,
    label: month === 1 && day === 1 ? String(y) : `${y}-${String(y + 1).slice(2)}`,
  }
}

export function nextKeyDate(c: Country, at: number): KeyDate | null {
  const today = localDay(c, at)
  return c.dates.find((d) => (d.until ?? d.date) >= today) ?? null
}

// first payment date for the tax year this sale falls in
export function payBy(c: Country, t: number): KeyDate | null {
  const day = localDay(c, t)
  const year = taxYearOf(c, t).label
  return c.dates.find((d) => d.pay && d.year === year && (d.until ?? d.date) >= day) ?? null
}

// gain on the short-held and long-held parts of a sale. parts with no buy date count as short
export function splitTerm(c: Country, d: Disposal): { short: number; long: number } | null {
  if (d.gain == null) return null
  let short = 0
  let long = 0
  for (const p of d.parts) {
    const g = p.proceeds - (p.cost ?? 0)
    if (c.longAfterDays != null && p.days != null && p.days > c.longAfterDays) long += g
    else short += g
  }
  return { short, long }
}

export const emptyBuckets = (): Buckets => ({ stGain: 0, stLoss: 0, ltGain: 0, ltLoss: 0 })

function addTo(b: Buckets, short: number, long: number) {
  if (short > 0) b.stGain += short
  else b.stLoss -= short
  if (long > 0) b.ltGain += long
  else b.ltLoss -= long
}

export function taxOn(c: Country, r: Rates, b: Buckets): { taxable: number; tax: number } {
  if (c.group === 'none') return { taxable: 0, tax: 0 }
  // india: every winner on its own, losses ignored
  if (c.losses === 'per-sale') return { taxable: b.stGain + b.ltGain, tax: b.stGain * r.short + b.ltGain * r.long }

  let st: number
  let lt: number
  if (c.longExempt) {
    // germany: long-held sales are out, and so are their losses
    st = b.stGain - b.stLoss
    lt = 0
  } else if (c.netting === 'us') {
    st = b.stGain - b.stLoss
    lt = b.ltGain - b.ltLoss
    if (st < 0) {
      lt += st
      st = 0
    } else if (lt < 0) {
      st += lt
      lt = 0
    }
  } else if (c.netting === 'au') {
    st = b.stGain - b.stLoss - b.ltLoss
    lt = b.ltGain
    if (st < 0) {
      lt += st
      st = 0
    }
  } else {
    st = b.stGain + b.ltGain - b.stLoss - b.ltLoss
    lt = 0
  }
  st = Math.max(0, st)
  lt = Math.max(0, lt)

  if (c.allowance) {
    const used = Math.min(st, c.allowance)
    st -= used
    lt = Math.max(0, lt - (c.allowance - used))
  }
  if (c.freeBelow != null && st < c.freeBelow) st = 0
  if (c.longDiscount) lt *= 1 - c.longDiscount
  if (c.inclusion) {
    st *= c.inclusion
    lt *= c.inclusion
  }
  return { taxable: st + lt, tax: st * r.short + lt * r.long }
}

export type SaleTax = {
  disposal: Disposal
  short: number | null
  long: number | null
  // tax(year so far with this sale) minus tax(without it), never below 0. null when the cost is unknown
  setAside: number | null
  taxAfter: number
  tds: number | null
  payBy: KeyDate | null
}

export type YearSummary = {
  country: CountryCode
  year: TaxYear
  rates: Rates
  sales: SaleTax[]
  gains: number
  losses: number
  net: number
  taxable: number
  tax: number
  // how much less tax because of losses. null where losses don't count
  lossSaved: number | null
  unknownCost: number
  tds: number | null
  line: string
  next: KeyDate | null
}

export function yearTax(c: Country, choice: Choice, disposals: Disposal[], at: number): YearSummary {
  const year = taxYearOf(c, at)
  const rates = ratesFor(c, choice)
  const inYear = disposals.filter((d) => d.t >= year.start && d.t < year.end).sort((a, b) => a.t - b.t)
  const b = emptyBuckets()
  const sales: SaleTax[] = []
  let unknownCost = 0

  for (const d of inYear) {
    const split = splitTerm(c, d)
    const before = taxOn(c, rates, b).tax
    let setAside: number | null = null
    if (split) {
      addTo(b, split.short, split.long)
      setAside = Math.max(0, taxOn(c, rates, b).tax - before)
    } else {
      unknownCost++
      if (c.group === 'none') setAside = 0
    }
    sales.push({
      disposal: d,
      short: split?.short ?? null,
      long: split?.long ?? null,
      setAside,
      taxAfter: taxOn(c, rates, b).tax,
      tds: c.tds ? d.proceeds * c.tds : null,
      payBy: payBy(c, d.t),
    })
  }

  const { taxable, tax } = taxOn(c, rates, b)
  const gains = b.stGain + b.ltGain
  const losses = b.stLoss + b.ltLoss
  const noLoss = taxOn(c, rates, { ...b, stLoss: 0, ltLoss: 0 }).tax
  const tdsRate = c.tds
  return {
    country: c.code,
    year,
    rates,
    sales,
    gains,
    losses,
    net: gains - losses,
    taxable,
    tax,
    lossSaved: c.losses === 'per-sale' ? null : noLoss - tax,
    unknownCost,
    tds: tdsRate ? inYear.reduce((s, d) => s + d.proceeds * tdsRate, 0) : null,
    line: c.rule,
    next: nextKeyDate(c, at),
  }
}

export type IncomeKind = 'staking' | 'airdrop'

export type IncomeIn = {
  t: number
  tx: string
  mint: string
  amount: number
  usdAtReceipt: number | null
  kind: IncomeKind
}

export type IncomeItem = IncomeIn & { value: number | null; rule: IncomeRule; setAside: number | null; note: string }

export type IncomeSummary = {
  year: TaxYear
  rate: number
  items: IncomeItem[]
  value: number
  setAside: number
  unknownValue: number
}

export function incomeTax(c: Country, choice: Choice, items: IncomeIn[], fx: FxPoint[], at: number): IncomeSummary {
  const year = taxYearOf(c, at)
  const rate = ratesFor(c, choice).income
  const free = c.income.freeBelow
  // germany: under €256 for the year nothing is taxed, at €256 or more all of it is
  const owed = (total: number) => (free != null && total < free ? 0 : total * rate)

  let total = 0
  let value = 0
  let setAsideSum = 0
  let unknownValue = 0
  const out: IncomeItem[] = []
  const inYear = items.filter((i) => i.t >= year.start && i.t < year.end).sort((a, b) => a.t - b.t)

  for (const it of inYear) {
    const rule = c.income[it.kind]
    const note = it.kind === 'staking' ? c.income.stakingNote : c.income.airdropNote
    const fxRate = fxAt(fx, it.t)
    const usd = it.usdAtReceipt
    const v =
      usd != null && usd > 0 && Number.isFinite(usd) && it.amount > 0 && fxRate != null
        ? it.amount * usd * fxRate
        : null
    let setAside: number | null = null
    if (v == null) unknownValue++
    else value += v
    if (rule === 'none') setAside = 0
    else if (rule !== 'unsettled' && v != null) {
      const before = owed(total)
      total += v
      setAside = Math.max(0, owed(total) - before)
      setAsideSum += setAside
    }
    out.push({ ...it, value: v, rule, setAside, note })
  }
  return { year, rate, items: out, value, setAside: setAsideSum, unknownValue }
}
