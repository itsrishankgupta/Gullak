// run the proxy on your laptop: node --env-file-if-exists=.env server/dev.ts
// the phone (same wifi) talks to http://<laptop ip>:8787
import { readFileSync, existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import worker from './worker.ts'

const PORT = Number(process.env.PORT ?? 8787)
// local only: read the devnet faucet key and test usdc mint from keys/ when env doesn't have them
const local = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8').trim() : undefined)
const env = {
  COINGECKO_API_KEY: process.env.COINGECKO_API_KEY,
  DEVNET_FAUCET_KEY: process.env.DEVNET_FAUCET_KEY ?? local('keys/devnet-faucet.json'),
  DEVNET_USDC_MINT: process.env.DEVNET_USDC_MINT ?? local('keys/devnet-usdc-mint.txt'),
  SIWS_SECRET: process.env.SIWS_SECRET ?? randomBytes(32).toString('hex'),
  MAINNET_RPC: process.env.MAINNET_RPC,
}

createServer(async (req, res) => {
  const t0 = Date.now()
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const r = await worker.fetch(
    new Request(`http://${req.headers.host ?? 'localhost'}${req.url}`, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
    }),
    env,
  )
  const body = await r.text()
  res.writeHead(r.status, Object.fromEntries(r.headers))
  res.end(body)
  const calls = r.headers.get('x-coingecko-calls')
  console.log(`${req.method} ${req.url} ${r.status} ${Date.now() - t0}ms${calls ? ` ${calls} calls` : ''}`)
}).listen(PORT, () => console.log(`proxy on http://localhost:${PORT}`))
