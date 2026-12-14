import type { Currency } from './contract'

const LOCALE: Record<Currency, string> = {
  usd: 'en-US',
  inr: 'en-IN',
  jpy: 'ja-JP',
  gbp: 'en-GB',
  eur: 'de-DE',
  cad: 'en-CA',
  aud: 'en-AU',
  krw: 'ko-KR',
  hkd: 'en-HK',
  sgd: 'en-SG',
  aed: 'en-AE',
}

const NO_CENTS: Currency[] = ['jpy', 'krw']

// smallest amount worth showing: a cent, or 1 yen / 1 won
export const minUnit = (cur: Currency) => (NO_CENTS.includes(cur) ? 1 : 0.01)

export function money(
  v: number | null | undefined,
  cur: Currency,
  opts: { cents?: boolean; sign?: boolean } = {},
): string {
  if (v == null || !Number.isFinite(v)) return '-'
  // tiny amounts read as 'under 1 cent' instead of a misleading $0.00
  if (v !== 0 && Math.abs(v) < minUnit(cur))
    return `${v < 0 ? '-' : opts.sign ? '+' : ''}<${money(minUnit(cur), cur, { cents: !NO_CENTS.includes(cur) })}`
  const cents = opts.cents ?? (Math.abs(v) < 1000 && !NO_CENTS.includes(cur))
  const s = new Intl.NumberFormat(LOCALE[cur], {
    style: 'currency',
    currency: cur.toUpperCase(),
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(Math.abs(v))
  if (v < 0) return '-' + s
  return opts.sign && v > 0 ? '+' + s : s
}

export function usdc(units: bigint) {
  const whole = Number(units) / 1e6
  return '$' + whole.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function amount(v: number) {
  if (v === 0) return '0'
  if (Math.abs(v) >= 1000) return Math.round(v).toLocaleString('en-US')
  if (Math.abs(v) >= 1) return v.toLocaleString('en-US', { maximumFractionDigits: 2 })
  return v.toPrecision(3)
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function day(unixOrDate: number | Date) {
  const d = typeof unixOrDate === 'number' ? new Date(unixOrDate * 1000) : unixOrDate
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

// for tax dates kept as utc midnight: show that calendar day wherever the phone is
export function dateOnly(unix: number) {
  const d = new Date(unix * 1000)
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

// tax dates are calendar days (stored as utc midnight), so compare them with the phone's own date
export function daysUntil(unix: number, now = Date.now()) {
  const d = new Date(unix * 1000)
  const target = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime()
  const t = new Date(now)
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()
  return Math.round((target - today) / 86_400_000)
}

export const short = (a: string) => `${a.slice(0, 4)}...${a.slice(-4)}`

export function daysLeft(unix: number, now = Date.now()) {
  const n = daysUntil(unix, now)
  return n <= 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${n} days from today`
}
