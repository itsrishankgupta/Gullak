import type { Currency, ReceivedKind } from './contract'

export type CostSource = 'matched' | 'avg-buy' | 'unknown'

export type SaleView = {
  id: string
  t: number
  tx: string
  mint: string
  symbol: string
  logo: string | null
  amount: number
  proceeds: number
  cost: number | null
  gain: number | null
  costSource: CostSource
  held: string | null // "held 3 months" or null
  rateLabel: string // "24% (held under a year)"
  setAside: number
  // when the tax on this sale is due: the jar unlock date
  payBy: { label: string; at: number } | null
}

export type IncomeView = {
  id: string
  t: number
  kind: ReceivedKind
  label: string
  amount: number
  valueThen: number | null
  valueNow: number | null
  setAside: number | null
  note: string | null
}

export type HomeView = {
  currency: Currency
  countryName: string
  yearLabel: string
  zeroTax: boolean
  ruleLine: string
  setAside: number
  gains: number
  losses: number
  lossNote: string | null
  tds: number | null
  nextDate: { label: string; at: number } | null
  // first payment date for this tax year: where a tax jar should unlock
  jarUnlock: { label: string; at: number } | null
  // last tax year, while its tax is still due (us 2026 tax is paid by 15 apr 2027, uk 2026-27 by 31 jan 2028)
  previous: { yearLabel: string; setAside: number; due: { label: string; at: number } } | null
  sales: SaleView[]
  income: IncomeView[]
  unknownCount: number
  truncated: boolean
}
