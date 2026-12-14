import type { Currency } from '../gullak/contract.ts'

export type CountryCode = 'us' | 'in' | 'jp' | 'gb' | 'de' | 'ca' | 'au' | 'kr' | 'hk' | 'sg' | 'ae' | 'other'
export type Group = 'flat' | 'bracket' | 'none' | 'custom'
export type CostMethod = 'fifo' | 'average'
// income: taxed when you get it. depends: only in some cases, we still set aside to be safe
// unsettled: no rule yet, we show the value only. none: not taxed
export type IncomeRule = 'income' | 'depends' | 'unsettled' | 'none'

// rates are fractions. short = gains with no long-term break (or all gains where holding time doesn't matter)
export type Bracket = { id: string; label: string; detail: string; short: number; long: number; income: number }

// date is the local calendar day. year is the tax year it belongs to. pay = money is due that day
export type KeyDate = { date: string; until?: string; label: string; year: string; pay: boolean }

export type Source = { title: string; url: string }

export type Country = {
  code: CountryCode
  name: string
  currency: Currency
  group: Group
  brackets: Bracket[]
  bracketHint: string | null
  defaultBracket: string | null
  flatRate?: number
  tds?: number
  // sold after more than this many days = long-term
  longAfterDays: number | null
  method: CostMethod
  // per-sale: every winning sale is taxed alone, losses never help (india)
  losses: 'per-sale' | 'net'
  // us: short and long are netted apart first. au: losses go on short gains first. else one pot
  netting?: 'us' | 'au'
  allowance?: number
  // germany's freigrenze: under it nothing is taxed, at or over it all of it is
  freeBelow?: number
  longExempt?: boolean
  inclusion?: number
  longDiscount?: number
  yearStart: { month: number; day: number }
  // one fixed offset for the year edges, dst ignored
  utcOffsetMin: number
  dates: KeyDate[]
  rule: string
  notes: string[]
  sources: Source[]
  income: {
    staking: IncomeRule
    airdrop: IncomeRule
    stakingNote: string
    airdropNote: string
    freeBelow?: number
  }
}

const same = (id: string, label: string, detail: string, rate: number): Bracket => ({
  id,
  label,
  detail,
  short: rate,
  long: rate,
  income: rate,
})

// 2026 federal brackets: rev. proc. 2025-32 sec 4.01 (tables 1 and 3)
// long-term rates: sec 4.03. 0% up to $49,450 single / $98,900 joint, 15% up to $545,500 / $613,700, then 20%
// the top $950 (single) of the 12% band is already in the 15% long-term band. we keep 0% for the whole band
// https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
const usBrackets: Bracket[] = [
  {
    id: '10',
    label: '10%',
    detail: 'Taxable income up to $12,400 single, $24,800 joint',
    short: 0.1,
    long: 0,
    income: 0.1,
  },
  {
    id: '12',
    label: '12%',
    detail: '$12,401 to $50,400 single, $24,801 to $100,800 joint',
    short: 0.12,
    long: 0,
    income: 0.12,
  },
  {
    id: '22',
    label: '22%',
    detail: '$50,401 to $105,700 single, $100,801 to $211,400 joint',
    short: 0.22,
    long: 0.15,
    income: 0.22,
  },
  {
    id: '24',
    label: '24%',
    detail: '$105,701 to $201,775 single, $211,401 to $403,550 joint',
    short: 0.24,
    long: 0.15,
    income: 0.24,
  },
  {
    id: '32',
    label: '32%',
    detail: '$201,776 to $256,225 single, $403,551 to $512,450 joint',
    short: 0.32,
    long: 0.15,
    income: 0.32,
  },
  {
    id: '35',
    label: '35%',
    detail: '$256,226 to $545,500 single, $512,451 to $613,700 joint',
    short: 0.35,
    long: 0.15,
    income: 0.35,
  },
  {
    id: '35-top',
    label: '35%',
    detail: '$545,501 to $640,600 single, $613,701 to $768,700 joint',
    short: 0.35,
    long: 0.2,
    income: 0.35,
  },
  { id: '37', label: '37%', detail: 'Over $640,600 single, over $768,700 joint', short: 0.37, long: 0.2, income: 0.37 },
]

// 2026-27 bands for england, wales and northern ireland: https://www.gov.uk/income-tax-rates
// cgt 18% / 24% from 6 apr 2026: https://www.gov.uk/capital-gains-tax/rates
const gbBrackets: Bracket[] = [
  { id: 'basic', label: 'Basic rate', detail: 'Taxable income up to £50,270', short: 0.18, long: 0.18, income: 0.2 },
  { id: 'higher', label: 'Higher rate', detail: '£50,271 to £125,140', short: 0.24, long: 0.24, income: 0.4 },
  { id: 'additional', label: 'Additional rate', detail: 'Over £125,140', short: 0.24, long: 0.24, income: 0.45 },
]

// income tax band + 2.1% reconstruction tax on it + 10% resident tax
// bands: https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm
// resident tax 10%: https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/150790_06.html
const jp = (r: number) => r * 1.021 + 0.1
const jpBrackets: Bracket[] = [
  same('15.1', '15.1%', 'Taxable income up to ¥1,949,000', jp(0.05)),
  same('20.2', '20.2%', '¥1,950,000 to ¥3,299,000', jp(0.1)),
  same('30.4', '30.4%', '¥3,300,000 to ¥6,949,000', jp(0.2)),
  same('33.5', '33.5%', '¥6,950,000 to ¥8,999,000', jp(0.23)),
  same('43.7', '43.7%', '¥9,000,000 to ¥17,999,000', jp(0.33)),
  same('50.8', '50.8%', '¥18,000,000 to ¥39,999,000', jp(0.4)),
  same('55.9', '55.9%', '¥40,000,000 and up', jp(0.45)),
]

// § 32a estg 2026: https://www.gesetze-im-internet.de/estg/__32a.html
// the marginal rate climbs 14 -> 24% (12,349 to 17,799), 24 -> 42% (17,800 to 69,878), then 42%, 45% from 277,826.
// 30% and 35% points worked out from the zone 3 formula: d/dx = (346.2z + 2397) / 10000
// each option uses the top rate of its range, so it may over-save a bit
const de = (id: string, detail: string, rate: number): Bracket => ({
  id,
  label: `${id}%`,
  detail,
  short: rate,
  long: 0,
  income: rate,
})
const deBrackets: Bracket[] = [
  de('0', 'Taxable income up to €12,348', 0),
  de('24', '€12,349 to €17,799 (rate climbs from 14% to 24%)', 0.24),
  de('30', '€17,800 to about €35,200 (24% to 30%)', 0.3),
  de('35', 'About €35,200 to €49,700 (30% to 35%)', 0.35),
  de('42', 'About €49,700 to €277,825 (35% up to 42%)', 0.42),
  de('45', 'From €277,826', 0.45),
]

// the user picks a combined federal + provincial rate. federal 2026 is 14 / 20.5 / 26 / 29 / 33%
// https://www.canada.ca/en/revenue-agency/services/tax/individuals/tax-rates-brackets/current-year.html
// these are round picks, not a table
const caBrackets: Bracket[] = [20, 25, 30, 35, 40, 45, 50, 54].map((p) => same(String(p), `${p}%`, '', p / 100))
caBrackets[0].detail = 'Lowest band. Ontario 19.05%, BC 19.6%, Alberta 22%'
caBrackets[2].detail = 'Ontario at $60,000 is 29.65% (20.5% + 9.15%)'
caBrackets[7].detail = 'Top band in some provinces. BC is 53.5%'

// 2026-27 resident rates (16% band cut to 15% from 1 jul 2026) + 2% medicare levy
// https://www.legislation.gov.au/C2025A00028/latest
const auBrackets: Bracket[] = [
  same('0', '0%', 'Taxable income up to $18,200', 0),
  same('17', '17%', '$18,201 to $45,000 (15% plus 2% Medicare)', 0.17),
  same('32', '32%', '$45,001 to $135,000 (30% plus 2%)', 0.32),
  same('39', '39%', '$135,001 to $190,000 (37% plus 2%)', 0.39),
  same('47', '47%', 'Over $190,000 (45% plus 2%)', 0.47),
]

const calendar = { month: 1, day: 1 }

const zero = (
  code: CountryCode,
  name: string,
  currency: Currency,
  rule: string,
  utcOffsetMin: number,
  sources: Source[],
  yearStart = calendar,
): Country => ({
  code,
  name,
  currency,
  group: 'none',
  brackets: [],
  bracketHint: null,
  defaultBracket: null,
  longAfterDays: null,
  method: 'fifo',
  losses: 'net',
  yearStart,
  utcOffsetMin,
  dates: [],
  rule,
  notes: [],
  sources,
  income: { staking: 'none', airdrop: 'none', stakingNote: rule, airdropNote: rule },
})

export const COUNTRIES: Record<CountryCode, Country> = {
  us: {
    code: 'us',
    name: 'United States',
    currency: 'usd',
    group: 'bracket',
    brackets: usBrackets,
    bracketHint: 'Your federal income tax bracket for 2026.',
    defaultBracket: '22',
    longAfterDays: 365,
    method: 'fifo',
    losses: 'net',
    netting: 'us',
    yearStart: calendar,
    utcOffsetMin: -300,
    dates: [
      { date: '2027-01-15', label: 'Q4 estimated tax for 2026', year: '2026', pay: true },
      { date: '2027-04-15', label: 'File and pay the rest of your 2026 tax', year: '2026', pay: true },
      { date: '2027-04-15', label: 'Q1 estimated tax for 2027', year: '2027', pay: true },
      { date: '2027-06-15', label: 'Q2 estimated tax for 2027', year: '2027', pay: true },
      { date: '2027-09-15', label: 'Q3 estimated tax for 2027', year: '2027', pay: true },
    ],
    rule: 'Coins held a year or less are taxed like income at your bracket. Held longer, the rate is 0%, 15% or 20%. Losses in the same year cut your gains, and a short-term loss can cut a long-term gain.',
    notes: [
      'Federal tax only. State tax and the 3.8% net investment income tax are left out.',
      'A net loss can also take up to $3,000 off your other income. We leave that out.',
      'Cost is first in, first out.',
      'Brackets are for single and joint filers. Head of household is different.',
    ],
    sources: [
      {
        title: 'IRS Rev. Proc. 2025-32 (2026 brackets and capital gains rates)',
        url: 'https://www.irs.gov/pub/irs-drop/rp-25-32.pdf',
      },
      { title: 'IRS: Digital assets', url: 'https://www.irs.gov/filing/digital-assets' },
      { title: 'IRS Rev. Rul. 2023-14 (staking rewards)', url: 'https://www.irs.gov/pub/irs-drop/rr-23-14.pdf' },
      {
        title: 'IRS Rev. Rul. 2019-24 (airdrops after a hard fork)',
        url: 'https://www.irs.gov/pub/irs-drop/rr-19-24.pdf',
      },
      {
        title: 'IRS: Estimated taxes',
        url: 'https://www.irs.gov/businesses/small-businesses-self-employed/estimated-taxes',
      },
    ],
    income: {
      staking: 'income',
      airdrop: 'income',
      stakingNote: 'Staking rewards are income at their value when you can sell them.',
      airdropNote: 'Airdrops are income at their value when you get them.',
    },
  },

  in: {
    code: 'in',
    name: 'India',
    currency: 'inr',
    group: 'flat',
    brackets: [],
    bracketHint: null,
    defaultBracket: null,
    flatRate: 0.312,
    tds: 0.01,
    longAfterDays: null,
    method: 'fifo',
    losses: 'per-sale',
    yearStart: { month: 4, day: 1 },
    utcOffsetMin: 330,
    dates: [
      { date: '2026-12-15', label: "Advance tax: 75% of this year's tax due", year: '2026-27', pay: true },
      { date: '2027-03-15', label: "Advance tax: all of this year's tax due", year: '2026-27', pay: true },
      { date: '2027-06-15', label: "Advance tax: 15% of this year's tax due", year: '2027-28', pay: true },
      { date: '2027-07-31', label: 'File your 2026-27 return', year: '2026-27', pay: false },
      { date: '2027-09-15', label: "Advance tax: 45% of this year's tax due", year: '2027-28', pay: true },
      { date: '2027-12-15', label: "Advance tax: 75% of this year's tax due", year: '2027-28', pay: true },
    ],
    rule: "Each winning sale is taxed at 31.2% (30% plus 4% cess) on its own. A loss on one coin can't cut the tax on another. Only what you paid counts as cost, not fees. The 1% TDS on sales comes back when you file.",
    notes: [
      'Surcharge on incomes over ₹50 lakh is left out.',
      'Advance tax is due only if your tax for the year, after TDS, is ₹10,000 or more.',
      'Cost is first in, first out.',
    ],
    sources: [
      {
        title: 'Income Tax Department: Taxation of virtual digital assets',
        url: 'https://incometaxindia.gov.in/w/taxation-of-virtual-digital-asset-vda-',
      },
      {
        title: 'Income Tax Department: FAQ on advance tax',
        url: 'https://www.incometaxindia.gov.in/documents/d/guest/faq-on-advance-tax',
      },
    ],
    income: {
      staking: 'unsettled',
      airdrop: 'unsettled',
      stakingNote: 'India has no clear rule for staking rewards yet',
      airdropNote: 'India has no rule for airdrops yet',
    },
  },

  jp: {
    code: 'jp',
    name: 'Japan',
    currency: 'jpy',
    group: 'bracket',
    brackets: jpBrackets,
    bracketHint: 'Your top rate: income tax band plus 2.1% of it, plus 10% resident tax.',
    defaultBracket: '20.2',
    longAfterDays: null,
    method: 'average',
    losses: 'net',
    yearStart: calendar,
    utcOffsetMin: 540,
    dates: [{ date: '2027-02-16', until: '2027-03-15', label: 'File and pay for 2026', year: '2026', pay: true }],
    rule: 'Crypto gains are miscellaneous income. They are added to your other income and taxed at your top rate: income tax plus 2.1% of it, plus 10% resident tax. Losses only cut other crypto gains in the same year. Cost is the moving average; if you never filed to choose it, Japan uses the yearly total average.',
    notes: [
      'A separate 20% rate for crypto is planned but not in force yet.',
      'Resident tax is billed later, from June the next year.',
    ],
    sources: [
      {
        title: 'NTA No.2260: income tax rates',
        url: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm',
      },
      {
        title: 'NTA: Crypto asset tax FAQ (Dec 2025)',
        url: 'https://www.nta.go.jp/publication/pamph/pdf/virtual_currency_faq_03.pdf',
      },
      {
        title: 'MIC: Individual resident tax',
        url: 'https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/150790_06.html',
      },
    ],
    income: {
      staking: 'income',
      airdrop: 'depends',
      stakingNote: 'Staking rewards are income at their value when you get them.',
      airdropNote: "Japan's crypto FAQ has no airdrop rule. We set it aside at your rate to be safe.",
    },
  },

  gb: {
    code: 'gb',
    name: 'United Kingdom',
    currency: 'gbp',
    group: 'bracket',
    brackets: gbBrackets,
    bracketHint: 'Your income tax band. If your gains push you past the basic band, pick higher rate.',
    defaultBracket: 'higher',
    longAfterDays: null,
    method: 'average',
    losses: 'net',
    allowance: 3000,
    yearStart: { month: 4, day: 6 },
    utcOffsetMin: 0,
    dates: [
      {
        date: '2027-01-31',
        label: 'Pay tax on 2025-26 gains (sales 6 Apr 2025 to 5 Apr 2026)',
        year: '2025-26',
        pay: true,
      },
      { date: '2027-04-05', label: 'Tax year 2026-27 ends', year: '2026-27', pay: false },
      { date: '2028-01-31', label: 'File and pay tax on 2026-27 gains', year: '2026-27', pay: true },
    ],
    rule: 'Gains are taxed at 18% for basic rate taxpayers and 24% above that, after the £3,000 yearly allowance. Losses in the same tax year (6 Apr to 5 Apr) come off first. Cost is the average for each coin; the same-day and 30-day rules are not applied.',
    notes: [
      'If your gains go past the basic rate band, that part is taxed at 24%.',
      'Scottish income tax bands are different. That only changes staking income here.',
    ],
    sources: [
      { title: 'GOV.UK: Capital Gains Tax rates', url: 'https://www.gov.uk/capital-gains-tax/rates' },
      { title: 'GOV.UK: Capital Gains Tax allowances', url: 'https://www.gov.uk/capital-gains-tax/allowances' },
      { title: 'GOV.UK: Income Tax rates and bands', url: 'https://www.gov.uk/income-tax-rates' },
      {
        title: 'HMRC CRYPTO22200: pooling',
        url: 'https://www.gov.uk/hmrc-internal-manuals/cryptoassets-manual/crypto22200',
      },
      {
        title: 'HMRC CRYPTO21200: staking',
        url: 'https://www.gov.uk/hmrc-internal-manuals/cryptoassets-manual/crypto21200',
      },
      {
        title: 'HMRC CRYPTO21250: airdrops',
        url: 'https://www.gov.uk/hmrc-internal-manuals/cryptoassets-manual/crypto21250',
      },
    ],
    income: {
      staking: 'income',
      airdrop: 'depends',
      stakingNote: 'Staking rewards are income at their value when you get them.',
      airdropNote: 'Only income if you did something to get it. We set it aside to be safe.',
    },
  },

  de: {
    code: 'de',
    name: 'Germany',
    currency: 'eur',
    group: 'bracket',
    brackets: deBrackets,
    bracketHint:
      'Your marginal rate (Grenzsteuersatz). Income ranges are for single filers; for joint filing they double.',
    defaultBracket: '35',
    longAfterDays: 365,
    method: 'fifo',
    losses: 'net',
    longExempt: true,
    freeBelow: 1000,
    yearStart: calendar,
    utcOffsetMin: 60,
    dates: [
      { date: '2027-03-10', label: 'Tax prepayment, if your Finanzamt set one', year: '2027', pay: false },
      { date: '2027-06-10', label: 'Tax prepayment, if your Finanzamt set one', year: '2027', pay: false },
      {
        date: '2027-08-02',
        label: 'File your 2026 return. The bill is due a month after your notice',
        year: '2026',
        pay: true,
      },
      { date: '2027-09-10', label: 'Tax prepayment, if your Finanzamt set one', year: '2027', pay: false },
      { date: '2027-12-10', label: 'Tax prepayment, if your Finanzamt set one', year: '2027', pay: false },
    ],
    rule: "Coins held 1 year or less: the year's net gain is taxed at your marginal rate if it reaches €1,000. Under €1,000 it is all tax free; at €1,000 or more, all of it is taxed. Coins held over 1 year are tax free.",
    notes: [
      'Solidarity surcharge and church tax are left out.',
      'Cost is first in, first out.',
      'The 2026 return is due 31 Jul 2027, a Saturday, so it moves to 2 Aug.',
    ],
    sources: [
      { title: '§ 32a EStG (2026 tariff)', url: 'https://www.gesetze-im-internet.de/estg/__32a.html' },
      { title: '§ 23 EStG (private sales, €1,000 limit)', url: 'https://www.gesetze-im-internet.de/estg/__23.html' },
      { title: '§ 22 EStG (other income, €256 limit)', url: 'https://www.gesetze-im-internet.de/estg/__22.html' },
      {
        title: 'BMF letter on crypto assets, 6 Mar 2025',
        url: 'https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte.html',
      },
      { title: '§ 37 EStG (prepayment dates)', url: 'https://www.gesetze-im-internet.de/estg/__37.html' },
      {
        title: 'VLH: Deadline for the 2026 return',
        url: 'https://www.vlh.de/wissen-service/steuer-abc/steuererklaerung-2026-frist.html',
      },
    ],
    income: {
      staking: 'income',
      airdrop: 'depends',
      stakingNote: 'Staking income under €256 in the year is tax free. At €256 or more, all of it is taxed.',
      airdropNote:
        'Only income if you did something to get it, like posting about the project. We set it aside to be safe.',
      freeBelow: 256,
    },
  },

  ca: {
    code: 'ca',
    name: 'Canada',
    currency: 'cad',
    group: 'bracket',
    brackets: caBrackets,
    bracketHint: 'Your federal plus provincial rate on your last dollar of income.',
    defaultBracket: '30',
    longAfterDays: null,
    method: 'average',
    losses: 'net',
    inclusion: 0.5,
    yearStart: calendar,
    utcOffsetMin: -300,
    dates: [
      { date: '2026-12-15', label: 'Instalment, if CRA asked you to pay them', year: '2026', pay: false },
      { date: '2027-03-15', label: 'Instalment, if CRA asked you to pay them', year: '2027', pay: false },
      { date: '2027-04-30', label: 'File and pay what you owe for 2026', year: '2026', pay: true },
      { date: '2027-06-15', label: 'Instalment, if CRA asked you to pay them', year: '2027', pay: false },
      { date: '2027-09-15', label: 'Instalment, if CRA asked you to pay them', year: '2027', pay: false },
      { date: '2027-12-15', label: 'Instalment, if CRA asked you to pay them', year: '2027', pay: false },
    ],
    rule: 'Half of your net gain for the year is added to your income and taxed at your marginal rate. Losses in the same year come off first. Cost is the average cost of each coin (ACB). The superficial loss rule is not applied.',
    notes: ['If you trade a lot, CRA can treat it as business income, which is taxed in full.'],
    sources: [
      {
        title: 'CRA: 2026 tax rates and brackets',
        url: 'https://www.canada.ca/en/revenue-agency/services/tax/individuals/tax-rates-brackets/current-year.html',
      },
      {
        title: 'Prime Minister: capital gains inclusion rate stays at one half',
        url: 'https://www.pm.gc.ca/en/news/news-releases/2025/03/21/prime-minister-mark-carney-cancels-proposed-capital-gains-tax-increase',
      },
      {
        title: 'CRA: Guide for crypto-asset users',
        url: 'https://www.canada.ca/en/revenue-agency/programs/about-canada-revenue-agency-cra/compliance/digital-currency/cryptocurrency-guide.html',
      },
      {
        title: 'CRA: Instalment due dates',
        url: 'https://www.canada.ca/en/revenue-agency/services/payments/payments-cra/individual-payments/income-tax-instalments/due-dates.html',
      },
    ],
    income: {
      staking: 'income',
      airdrop: 'depends',
      stakingNote: 'Staking rewards are income at their value when you get them.',
      airdropNote: 'Canada has no clear airdrop rule. We set it aside at your rate to be safe.',
    },
  },

  au: {
    code: 'au',
    name: 'Australia',
    currency: 'aud',
    group: 'bracket',
    brackets: auBrackets,
    bracketHint: 'Your 2026-27 resident rate, with the 2% Medicare levy added.',
    defaultBracket: '32',
    longAfterDays: 365,
    method: 'fifo',
    losses: 'net',
    netting: 'au',
    longDiscount: 0.5,
    yearStart: { month: 7, day: 1 },
    utcOffsetMin: 600,
    dates: [
      { date: '2027-06-30', label: 'Tax year 2026-27 ends', year: '2026-27', pay: false },
      { date: '2027-11-01', label: 'Lodge your own 2026-27 return (31 Oct is a Sunday)', year: '2026-27', pay: false },
      {
        date: '2027-11-22',
        label: 'Pay your 2026-27 tax if you lodged yourself (21 Nov is a Sunday)',
        year: '2026-27',
        pay: true,
      },
    ],
    rule: 'Gains are added to your income and taxed at your marginal rate plus the 2% Medicare levy. Coins held 12 months or more get a 50% discount. Losses are used on gains with no discount first. The year runs 1 Jul to 30 Jun.',
    notes: [
      "From 1 Jul 2027 the 50% discount is replaced by cost base indexation and a 30% minimum tax. Gullak doesn't work that out yet.",
      'The Medicare levy cut for low incomes is left out.',
      'Cost is first in, first out.',
    ],
    sources: [
      {
        title: 'ATO: New tax cuts for every Australian taxpayer',
        url: 'https://www.ato.gov.au/about-ato/new-legislation/in-detail/individuals/personal-income-tax-new-tax-cuts-for-every-australian-taxpayer',
      },
      {
        title: 'Treasury Laws Amendment (More Cost of Living Relief) Act 2025',
        url: 'https://www.legislation.gov.au/C2025A00028/latest',
      },
      {
        title: 'ATO: Staking rewards and airdrops',
        url: 'https://www.ato.gov.au/individuals-and-families/investments-and-assets/crypto-asset-investments/transactions-acquiring-and-disposing-of-crypto-assets/staking-rewards-and-airdrops',
      },
      {
        title: 'ATO: Capital gains tax reform',
        url: 'https://www.ato.gov.au/individuals-and-families/investments-and-assets/capital-gains-tax/capital-gains-tax-reform',
      },
      {
        title: 'ATO: Lodge with myTax',
        url: 'https://www.ato.gov.au/individuals-and-families/your-tax-return/how-to-lodge-your-tax-return/lodge-your-tax-return-online-with-mytax',
      },
    ],
    income: {
      staking: 'income',
      airdrop: 'depends',
      stakingNote: 'Staking rewards are income at their value when you get them.',
      airdropNote:
        "Airdrops of a token that already trades are income. A new token's first airdrop is not, and its cost is zero.",
    },
  },

  kr: zero('kr', 'South Korea', 'krw', "South Korea doesn't tax crypto gains for individuals until 2029.", 540, [
    {
      title: 'Cointelegraph: Korea delays crypto tax to 2029',
      url: 'https://cointelegraph.com/news/south-korean-parliament-passes-bill-delaying-crypto-tax-until-2029',
    },
  ]),

  hk: zero(
    'hk',
    'Hong Kong',
    'hkd',
    'No tax on crypto gains for individual investors. Trading as a business is different.',
    480,
    [
      { title: 'IRD: Profits tax', url: 'https://www.ird.gov.hk/eng/tax/bus_pft.htm' },
      { title: 'IRD: DIPN 39', url: 'https://www.ird.gov.hk/eng/pdf/dipn39.pdf' },
    ],
    { month: 4, day: 1 },
  ),

  sg: zero(
    'sg',
    'Singapore',
    'sgd',
    'No tax on crypto gains for individual investors. Trading as a business is different.',
    480,
    [
      {
        title: 'IRAS: Gains from sale of property, shares and financial instruments',
        url: 'https://www.iras.gov.sg/taxes/individual-income-tax/basics-of-individual-income-tax/what-is-taxable-what-is-not/gains-from-sale-of-property-shares-and-financial-instruments',
      },
    ],
  ),

  ae: zero('ae', 'United Arab Emirates', 'aed', 'No personal tax on crypto gains.', 240, [
    { title: 'u.ae: Taxation', url: 'https://u.ae/en/information-and-services/finance-and-investment/taxation' },
  ]),

  other: {
    code: 'other',
    name: 'Somewhere else',
    currency: 'usd',
    group: 'custom',
    brackets: [],
    bracketHint: 'Type the % you want to set aside on gains.',
    defaultBracket: null,
    longAfterDays: null,
    method: 'fifo',
    losses: 'net',
    yearStart: calendar,
    utcOffsetMin: 0,
    dates: [],
    rule: 'We take your losses off your gains for the calendar year and set aside the % you typed.',
    notes: ['Cost is first in, first out.'],
    sources: [],
    income: {
      staking: 'depends',
      airdrop: 'depends',
      stakingNote: 'We set aside your % to be safe.',
      airdropNote: 'We set aside your % to be safe.',
    },
  },
}

export const DEFAULT_COUNTRY: CountryCode = 'us'
export const COUNTRY_LIST: Country[] = (
  ['us', 'in', 'jp', 'gb', 'de', 'ca', 'au', 'kr', 'hk', 'sg', 'ae', 'other'] as const
).map((c) => COUNTRIES[c])
