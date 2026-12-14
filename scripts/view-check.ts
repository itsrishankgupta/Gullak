// prints what home would show for a saved wallet response, per country. usage: node scripts/view-check.ts <walletdata.json> [country] [bracket]
import fs from 'node:fs'
import { buildView } from '../src/features/gullak/view.ts'
import { money } from '../src/features/gullak/format.ts'

const data = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const countries = process.argv[3] ? [process.argv[3]] : ['us', 'in', 'gb', 'jp', 'de', 'ca', 'au', 'kr']
for (const country of countries) {
  const v = buildView(data, { country, bracket: process.argv[4] ?? null, customRate: null } as never)!
  const cur = v.currency
  console.log(`\n== ${v.countryName} (${cur}), tax year ${v.yearLabel}${v.zeroTax ? ' [no tax]' : ''}`)
  console.log(
    `set aside ${money(v.setAside, cur)} | gains ${money(v.gains, cur)} | losses ${money(v.losses, cur)} | unknown cost ${v.unknownCount}`,
  )
  if (v.lossNote) console.log('note:', v.lossNote)
  if (v.tds != null) console.log('tds:', money(v.tds, cur))
  console.log(
    'next:',
    v.nextDate ? `${v.nextDate.label} ${new Date(v.nextDate.at * 1000).toISOString().slice(0, 10)}` : 'none',
  )
  for (const s of v.sales.slice(0, 4))
    console.log(
      `  ${new Date(s.t * 1000).toISOString().slice(0, 10)} ${s.symbol.padEnd(8)} gain ${money(s.gain, cur, { sign: true }).padStart(12)} set aside ${money(s.setAside, cur).padStart(10)} | ${s.rateLabel} | held ${s.held} | ${s.costSource}`,
    )
  for (const i of v.income)
    console.log(
      `  income: ${i.label} ${i.amount} then ${money(i.valueThen, cur)} now ${money(i.valueNow, cur)} set aside ${i.setAside == null ? '-' : money(i.setAside, cur)} | ${i.note ?? ''}`,
    )
}
