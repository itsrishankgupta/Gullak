import { COUNTRIES, type Country, type CountryCode } from '../tax/countries.ts'
import { buildDisposals, type Buy } from '../tax/lots.ts'
import { incomeTax, localDay, payBy, taxYearOf, yearTax, type Choice, type IncomeIn } from '../tax/tax.ts'
import { withRollingDates } from '../tax/dates.ts'
import { SKR_MINT, type FxPoint, type WalletData } from './contract.ts'
import { money } from './format.ts'
import type { HomeView, IncomeView, SaleView } from './model-types.ts'
import type { Settings } from './store.ts'

export const countryOf = (code: string | null | undefined): Country =>
  COUNTRIES[(code ?? 'us') as CountryCode] ?? COUNTRIES.us
export const currencyFor = (code: string | null | undefined) => countryOf(code).currency
export const choiceOf = (s: Pick<Settings, 'bracket' | 'customRate'>, c: Country): Choice => ({
  bracket: s.bracket ?? c.defaultBracket ?? undefined,
  customPct: s.customRate ?? undefined,
})

const dateToUnix = (d: string) => Math.floor(Date.parse(d + 'T00:00:00Z') / 1000)

function heldLabel(days: (number | null)[], longAfter: number | null) {
  const known = days.filter((d): d is number => d != null)
  if (known.length === 0) return null
  const max = Math.max(...known)
  const min = Math.min(...known)
  if (longAfter != null && min <= longAfter && max > longAfter) return 'some under a year, some over'
  if (max < 1) return 'under a day'
  if (max < 45) return `${max} day${max === 1 ? '' : 's'}`
  if (max < 365) return `${Math.round(max / 30.4)} months`
  return `${(max / 365).toFixed(1)} years`
}

export function buildView(data: WalletData, s: Settings, now = Math.floor(Date.now() / 1000)): HomeView | null {
  // dates roll forward each year, so next dates and jar unlocks never run out
  const c = withRollingDates(countryOf(s.country))
  const choice = choiceOf(s, c)
  const fx: FxPoint[] = data.fx?.length ? data.fx : [{ t: 0, rate: data.fxNow || 1 }]

  // airdrops are acquisitions too: where they count as income, their value on the day is the cost later
  const airdropsAsCost = c.income.airdrop === 'income' || c.income.airdrop === 'depends'
  const buys: Buy[] = airdropsAsCost
    ? data.received
        .filter((r) => r.kind === 'skr-airdrop' || r.kind === 'other')
        .map((r) => ({ t: r.t, tx: r.tx, mint: r.mint, amount: r.amount, usd: r.usdAtReceipt }))
    : []
  const { disposals } = buildDisposals({ trades: data.trades, method: c.method, fx, holdings: data.holdings, buys })
  const y = yearTax(c, choice, disposals, now)

  // until last year's tax is due, keep showing it next to this year's
  let previous: HomeView['previous'] = null
  if (c.group !== 'none') {
    const prevAt = y.year.start - 1
    const prevLabel = taxYearOf(c, prevAt).label
    // shown until that year's last date: a payment, or the return where any shortfall is paid
    const last = c.dates.filter((d) => d.year === prevLabel).pop()
    if (last && (last.until ?? last.date) >= localDay(c, now)) {
      const yp = yearTax(c, choice, disposals, prevAt)
      if (yp.sales.length)
        previous = { yearLabel: prevLabel, setAside: yp.tax, due: { label: last.label, at: dateToUnix(last.date) } }
    }
  }

  // one transaction can sell the same coin twice (routed swaps), so number them
  const seen = new Map<string, number>()
  const sales: SaleView[] = y.sales
    .map((st) => {
      const d = st.disposal
      const k = `${d.tx}:${d.mint}`
      const n = seen.get(k) ?? 0
      seen.set(k, n + 1)
      const tok = data.tokens[d.mint]
      const setAside = st.setAside ?? 0
      return {
        id: n ? `${k}:${n}` : k,
        t: d.t,
        tx: d.tx,
        mint: d.mint,
        symbol: tok?.symbol ?? d.mint.slice(0, 4),
        logo: tok?.logo ?? null,
        amount: d.amount,
        proceeds: d.proceeds,
        cost: d.cost,
        gain: d.gain,
        costSource: d.source,
        held: heldLabel(
          d.parts.map((p) => p.days),
          c.longAfterDays,
        ),
        rateLabel:
          c.group === 'none'
            ? '0%'
            : d.gain == null
              ? 'cost unknown'
              : d.gain <= 0
                ? 'no tax on a loss'
                : setAside === 0
                  ? '0% so far: covered by losses or the allowance'
                  : `${((setAside / d.gain) * 100).toFixed(1)}% of this gain`,
        setAside,
        payBy:
          st.payBy && dateToUnix(st.payBy.date) > now + 2 * 86_400
            ? { label: st.payBy.label, at: dateToUnix(st.payBy.date) }
            : null,
      }
    })
    .sort((a, b) => b.t - a.t)

  const skrNow = data.holdings.find((h) => h.mint === SKR_MINT)?.priceUsd ?? null
  const incomeIn: IncomeIn[] = data.received
    .filter((r) => r.kind === 'skr-airdrop')
    .map((r) => ({
      t: r.t,
      tx: r.tx,
      mint: r.mint,
      amount: r.amount,
      usdAtReceipt: r.usdAtReceipt,
      kind: 'airdrop' as const,
    }))
  const inc = incomeTax(c, choice, incomeIn, fx, now)
  const incomeThisYear = inc.items.filter((x) => x.t >= inc.year.start && x.t < inc.year.end)
  const income: IncomeView[] = data.received
    .filter((r) => r.kind.startsWith('skr'))
    .map((r) => {
      const item = inc.items.find((x) => x.tx === r.tx && x.mint === r.mint)
      const fxThen = fx.reduce((best, p) => (p.t <= r.t ? p : best), fx[0]).rate
      const inYear = r.t >= inc.year.start && r.t < inc.year.end
      const end = (x: string) => (x.endsWith('.') ? x : x + '.')
      return {
        id: `${r.tx}:${r.mint}`,
        t: r.t,
        kind: r.kind,
        label: r.kind === 'skr-airdrop' ? 'SKR airdrop' : r.kind === 'skr-unstake' ? 'SKR unstaked' : 'SKR received',
        amount: r.amount,
        valueThen: item?.value ?? (r.usdAtReceipt != null ? r.amount * r.usdAtReceipt * fxThen : null),
        valueNow: skrNow != null ? r.amount * skrNow * (data.fxNow || 1) : null,
        setAside: inYear ? (item?.setAside ?? null) : null,
        note:
          r.kind === 'skr-unstake'
            ? 'This is your own stake coming back, with any rewards in it. Gullak cannot split the two yet.'
            : r.kind === 'skr-airdrop'
              ? inYear
                ? end(item?.note || c.income.airdropNote)
                : `It landed in an earlier tax year, not ${inc.year.label}. ${end(c.income.airdropNote)}`
              : null,
      }
    })
    .sort((a, b) => b.t - a.t)
  const incomeSetAside = incomeThisYear.reduce((sum, x) => sum + (x.setAside ?? 0), 0)

  // a jar that unlocks today or tomorrow is no use, so look from the day after tomorrow
  // the first payment date for this tax year at least two days away; at the very end of a year, the next one
  const soon = localDay(c, now + 2 * 86_400)
  const yearPay = c.dates.find((d) => d.pay && d.year === y.year.label && d.date >= soon) ?? payBy(c, now + 2 * 86_400)
  const jarUnlock = yearPay ? { label: yearPay.label, at: dateToUnix(yearPay.date) } : null

  const lossNote =
    c.losses === 'per-sale' && y.losses > 0
      ? `Your ${money(y.losses, c.currency)} of losses don't lower this in ${c.name}.`
      : y.lossSaved && y.lossSaved >= 0.01
        ? `Losses this year lowered it by ${money(y.lossSaved, c.currency)}.`
        : null

  return {
    currency: c.currency,
    countryName: c.name,
    yearLabel: y.year.label,
    zeroTax: c.group === 'none',
    ruleLine: c.rule,
    setAside: y.tax + incomeSetAside,
    gains: y.gains,
    losses: y.losses,
    lossNote:
      incomeSetAside > 0
        ? [lossNote, `Includes ${money(incomeSetAside, c.currency)} on SKR income.`].filter(Boolean).join(' ')
        : lossNote,
    tds: y.tds,
    nextDate: y.next ? { label: y.next.label, at: dateToUnix(y.next.date) } : null,
    jarUnlock,
    previous,
    sales,
    income,
    unknownCount: y.unknownCost,
    truncated: data.truncated,
  }
}
