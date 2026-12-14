// coingecko client. the key only ever goes in a header, never in a url or an error
export type Fetch = (input: string, init?: RequestInit) => Promise<Response>
export type Cg = { get: <T>(path: string) => Promise<T>; calls: () => number }
export type HttpError = Error & { status: number }

const BASE = 'https://pro-api.coingecko.com/api/v3'
const TIMEOUT_MS = 15_000
const AT_ONCE = 12
// the analyst plan allows 500 a minute, leave room for retries and other requests
const PER_MINUTE = 400

export const httpError = (status: number, message: string) => Object.assign(new Error(message), { status }) as HttpError

// shared by every request in this isolate
const recent: number[] = []
export const forgetCalls = () => void (recent.length = 0)

function take() {
  const now = Date.now()
  while (recent.length && now - recent[0] > 60_000) recent.shift()
  if (recent.length >= PER_MINUTE) throw httpError(503, 'too many people right now, try again in a minute')
  recent.push(now)
}

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

export function makeCg(key: string | undefined, fetchFn: Fetch): Cg {
  let calls = 0
  let running = 0
  const queue: (() => void)[] = []

  async function once<T>(path: string): Promise<T> {
    if (!key) throw httpError(500, 'server has no COINGECKO_API_KEY')
    const where = path.split('?')[0]
    for (let attempt = 0; ; attempt++) {
      take()
      calls++
      let res: Response
      try {
        res = await fetchFn(BASE + path, {
          headers: { 'x-cg-pro-api-key': key, accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
      } catch (e) {
        if (attempt === 0) {
          await wait(500)
          continue
        }
        const slow = (e as Error).name === 'TimeoutError'
        throw httpError(slow ? 504 : 502, slow ? 'CoinGecko took too long, try again' : `couldn't reach CoinGecko`)
      }
      if (res.ok) return (await res.json()) as T
      // one more go for rate limits and server hiccups
      if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
        await wait(res.status === 429 ? 2000 : 500)
        continue
      }
      if (res.status === 429) throw httpError(503, 'CoinGecko is busy, try again in a minute')
      throw httpError(502, `coingecko ${res.status} on ${where}`)
    }
  }

  return {
    calls: () => calls,
    async get<T>(path: string) {
      if (running < AT_ONCE) running++
      else await new Promise<void>((go) => queue.push(go)) // the finishing call hands its slot over
      try {
        return await once<T>(path)
      } finally {
        const next = queue.shift()
        if (next) next()
        else running--
      }
    },
  }
}
