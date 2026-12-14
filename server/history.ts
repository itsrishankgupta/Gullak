// the wallet trades and transfers endpoints take unix seconds and at most 30 days per call
export const DAY = 86_400
export const WINDOW = 30 * DAY
const WINDOWS_AT_ONCE = 6

export type Win = { from: number; to: number }
export type Item = { id: string; attributes: { block_timestamp: string } }
type Page<T> = { data: T[]; meta?: { next_cursor?: string | null } }

export const unix = (iso: string) => Math.floor(Date.parse(iso) / 1000)

// newest first. from and to are both inclusive and the api accepts exactly 30 days
export function windows(from: number, to: number): Win[] {
  const out: Win[] = []
  for (let end = to; end >= from; end -= WINDOW + 1) out.push({ from: Math.max(from, end - WINDOW), to: end })
  return out
}

// reads every window, newest first, a few side by side. once maxPages is spent it keeps only the
// part with no gaps, so whatever comes back is complete from `from` up to the newest window's end
export async function readWindows<T extends Item>(
  get: (path: string) => Promise<Page<T>>,
  path: string,
  ws: Win[],
  maxPages: number,
  deadline = Infinity,
) {
  const sep = path.includes('?') ? '&' : '?'
  const url = (w: Win, cursor: string | null) =>
    `${path}${sep}from=${w.from}&to=${w.to}` + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '')
  const state = ws.map(() => ({ items: [] as T[], done: false }))
  let pages = 0
  const more = () => pages < maxPages && Date.now() < deadline

  let next = 0
  const worker = async () => {
    while (next < ws.length && more()) {
      const i = next++
      let cursor: string | null = null
      do {
        pages++
        const page: Page<T> = await get(url(ws[i], cursor))
        state[i].items.push(...page.data)
        cursor = page.meta?.next_cursor ?? null
      } while (cursor && more())
      state[i].done = !cursor
    }
  }
  await Promise.all(Array.from({ length: WINDOWS_AT_ONCE }, worker))

  const seen = new Set<string>()
  const fresh = (x: T) => {
    if (seen.has(x.id)) return false
    seen.add(x.id)
    return true
  }
  const cut = state.findIndex((s) => !s.done)
  if (cut < 0)
    return { items: state.flatMap((s) => s.items).filter(fresh), from: ws.at(-1)?.from ?? 0, truncated: false, pages }

  // pages come newest first, so the last item of the unfinished window is where the gap starts.
  // drop that second too, the next page might have had more from it
  const last = state[cut].items.at(-1)
  const from = last ? unix(last.attributes.block_timestamp) + 1 : ws[cut].to + 1
  const items = state
    .flatMap((s) => s.items)
    .filter((x) => unix(x.attributes.block_timestamp) >= from)
    .filter(fresh)
  return { items, from, truncated: true, pages }
}
