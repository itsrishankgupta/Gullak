import type { Country, KeyDate } from './countries.ts'

// the date tables cover the years we checked by hand. later years follow the same yearly pattern,
// so roll them forward instead of running out. weekends and holidays aren't moved
const shiftDay = (iso: string, k: number) => `${Number(iso.slice(0, 4)) + k}${iso.slice(4)}`

// "2026" -> "2027", "2026-27" -> "2027-28"
const shiftYears = (s: string, k: number) =>
  s.replace(/\b(\d{4})(?:-(\d{2}))?\b/g, (_m, y: string, yy?: string) =>
    yy ? `${Number(y) + k}-${String((Number(yy) + k) % 100).padStart(2, '0')}` : String(Number(y) + k),
  )

export function rollDates(dates: KeyDate[], years = 3): KeyDate[] {
  const seen = new Set(dates.map((d) => `${d.date}|${d.label}`))
  const out = [...dates]
  for (let k = 1; k <= years; k++) {
    for (const d of dates) {
      const next: KeyDate = {
        ...d,
        date: shiftDay(d.date, k),
        until: d.until ? shiftDay(d.until, k) : undefined,
        label: shiftYears(d.label, k),
        year: shiftYears(d.year, k),
      }
      const key = `${next.date}|${next.label}`
      if (!seen.has(key)) {
        seen.add(key)
        out.push(next)
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

export const withRollingDates = (c: Country): Country => ({ ...c, dates: rollDates(c.dates) })
