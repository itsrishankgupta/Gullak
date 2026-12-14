// vercel entry. the app calls https://<project>.vercel.app/api/v1/..., we drop the /api part
// and hand the request to the same handler the local dev server uses
import { handle } from './worker.ts'

const env = () => ({
  COINGECKO_API_KEY: process.env.COINGECKO_API_KEY,
  DEVNET_FAUCET_KEY: process.env.DEVNET_FAUCET_KEY,
  DEVNET_USDC_MINT: process.env.DEVNET_USDC_MINT,
  SIWS_SECRET: process.env.SIWS_SECRET,
  MAINNET_RPC: process.env.MAINNET_RPC,
})

async function route(req: Request) {
  const url = new URL(req.url)
  // vercel.json rewrites /api/<path> to /api?__p=<path>, so the real path survives the rewrite
  const p = url.searchParams.get('__p')
  url.searchParams.delete('__p')
  url.pathname = p != null ? '/' + p.replace(/^\/+/, '') : url.pathname.replace(/^\/api(?=\/|$)/, '') || '/'
  const body = req.method === 'POST' ? await req.arrayBuffer() : undefined
  return handle(new Request(url, { method: req.method, headers: req.headers, body }), env(), {
    fetch: (i, o) => fetch(i, o),
    now: Date.now,
  })
}

export const GET = route
export const POST = route
export const OPTIONS = route
