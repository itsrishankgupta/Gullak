// saves every coingecko response for one wallet (usd, then inr) so the tests run offline
// node --env-file-if-exists=.env server/record.ts <address> [name]
import { writeFileSync } from 'node:fs'
import { handle } from './worker.ts'

const [wallet, name = 'sample-wallet'] = process.argv.slice(2)
const now = Date.now()
const responses: Record<string, unknown> = {}

const recording = async (url: string, init?: RequestInit) => {
  const res = await fetch(url, init)
  if (res.ok) responses[url.slice(url.indexOf('/api/v3') + 7)] = await res.clone().json()
  return res
}

for (const cur of ['usd', 'inr']) {
  const env = { COINGECKO_API_KEY: process.env.COINGECKO_API_KEY }
  const r = await handle(new Request(`http://local/v1/gullak/${wallet}?cur=${cur}`), env, {
    fetch: recording,
    now: () => now,
  })
  console.log(cur, r.status, r.headers.get('x-coingecko-calls'), 'calls')
}
writeFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), JSON.stringify({ wallet, now, responses }))
console.log(Object.keys(responses).length, 'responses saved')
