// india's crypto tax, as simply as we can put it:
// - 30% + 4% cess on the gain of each coin you sell. surcharge left out (most people don't hit it)
// - a loss on one coin can't cancel a gain on another. every winner is taxed on its own
// - only what you paid for the coin counts as cost. fees don't reduce the tax
// - 1% tds is held back on the sale, but you get it back when you file, so it's not a cost
// rough numbers for planning, not tax advice

export const TAX_RATE = 0.312
export const TDS_RATE = 0.01
// swap on jupiter + selling on an indian exchange, roughly
export const DEFAULT_FEE_RATE = 0.006

export type Holding = {
  mint: string
  symbol: string
  name?: string
  amount: number
  priceInr: number
  // what you paid for all of it, in rupees. null when we don't know yet
  costInr: number | null
  // rupees lost because selling pushes the price down (from a jupiter quote)
  exitLossInr?: number
  feeRate?: number
}

export type Sold = Holding & {
  valueInr: number
  proceedsInr: number
  feeInr: number
  exitLossInr: number
  gainInr: number | null
  taxInr: number | null
  tdsInr: number
  keepInr: number
}

export function sell(h: Holding, fraction = 1): Sold {
  const f = Math.min(1, Math.max(0, fraction))
  const valueInr = h.amount * f * h.priceInr
  const exitLossInr = (h.exitLossInr ?? 0) * f
  const proceedsInr = valueInr - exitLossInr
  const feeInr = valueInr * (h.feeRate ?? DEFAULT_FEE_RATE)
  const costInr = h.costInr == null ? null : h.costInr * f
  const gainInr = costInr == null ? null : proceedsInr - costInr
  const taxInr = gainInr == null ? null : Math.max(0, gainInr) * TAX_RATE
  return {
    ...h,
    amount: h.amount * f,
    costInr,
    valueInr,
    proceedsInr,
    feeInr,
    exitLossInr,
    gainInr,
    taxInr,
    tdsInr: proceedsInr * TDS_RATE,
    // if we don't know the cost yet we can't guess the tax, so keep shows before tax
    keepInr: proceedsInr - feeInr - (taxInr ?? 0),
  }
}

export type Summary = {
  items: Sold[]
  paperInr: number
  taxInr: number
  exitLossInr: number
  feeInr: number
  keepInr: number
  tdsInr: number
  // overall profit or loss on coins where we know the cost
  netGainInr: number
  // losses india won't let you use against gains
  unusedLossInr: number
  winners: number
  missingCost: number
}

export function sellEverything(holdings: Holding[]): Summary {
  const items = holdings.map((h) => sell(h)).sort((a, b) => b.valueInr - a.valueInr)
  const sum = (pick: (s: Sold) => number) => items.reduce((acc, s) => acc + pick(s), 0)
  const known = items.filter((s) => s.gainInr != null)
  return {
    items,
    paperInr: sum((s) => s.valueInr),
    taxInr: sum((s) => s.taxInr ?? 0),
    exitLossInr: sum((s) => s.exitLossInr),
    feeInr: sum((s) => s.feeInr),
    keepInr: sum((s) => s.keepInr),
    tdsInr: sum((s) => s.tdsInr),
    netGainInr: known.reduce((acc, s) => acc + (s.gainInr ?? 0), 0),
    unusedLossInr: known.reduce((acc, s) => acc + Math.max(0, -(s.gainInr ?? 0)), 0),
    winners: known.filter((s) => (s.gainInr ?? 0) > 0).length,
    missingCost: items.length - known.length,
  }
}

// the indian tax year runs 1 apr to 31 mar
export function taxYear(d = new Date()) {
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1
  return {
    start: new Date(Date.UTC(y, 3, 1)),
    end: new Date(Date.UTC(y + 1, 2, 31, 23, 59, 59)),
    label: `${y}-${String(y + 1).slice(2)}`,
  }
}

// advance tax dates (cumulative share due by each date). only matters if the year's total tax is 10,000 or more
export const ADVANCE_TAX = [
  { month: 5, day: 15, share: 0.15 },
  { month: 8, day: 15, share: 0.45 },
  { month: 11, day: 15, share: 0.75 },
  { month: 2, day: 15, share: 1 },
]

export function nextAdvanceTaxDate(now = new Date()) {
  const { start } = taxYear(now)
  const y = start.getUTCFullYear()
  const dates = ADVANCE_TAX.map((a) => ({ ...a, date: new Date(Date.UTC(a.month >= 3 ? y : y + 1, a.month, a.day)) }))
  return dates.find((d) => d.date.getTime() >= now.getTime() - 86_400_000) ?? null
}
