// seeker owner check, same flow as solana mobile's seeker genesis token guide:
// the server issues the whole sign-in message, checks the signature against the address it acts on,
// then reads that address for a genesis token on mainnet. the phone never decides it.
// no database here: the issued message is hmac-signed and expires in 5 minutes, and used nonces are
// remembered in memory, so a replay inside one worker instance fails. good enough for a badge, not for payouts
import { address, createSolanaRpc, getBase58Encoder } from '@solana/kit'
import { verifySignIn } from '@solana/wallet-standard-util'
import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token'
import { getPrimarySkrDomain } from '@solana-mobile/skr-domain'

export type SeekerEnv = { SIWS_SECRET?: string; MAINNET_RPC?: string }

type Issued = {
  chainId: 'solana:mainnet'
  domain: string
  expirationTime: string
  issuedAt: string
  nonce: string
  statement: string
  uri: string
  version: '1'
}

const used = new Map<string, number>()

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')

async function hmac(secret: string, text: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)))
}

export async function issue(env: SeekerEnv, host: string) {
  if (!env.SIWS_SECRET) throw new SeekerError(503, 'Seeker check is not set up on this server.')
  const now = new Date()
  const payload: Issued = {
    chainId: 'solana:mainnet',
    domain: host,
    expirationTime: new Date(now.getTime() + 300_000).toISOString(),
    issuedAt: now.toISOString(),
    nonce: hex(crypto.getRandomValues(new Uint8Array(16))),
    statement: 'Sign in to Gullak to check for a Seeker Genesis Token. This costs nothing.',
    uri: `https://${host}`,
    version: '1',
  }
  return { payload, token: await hmac(env.SIWS_SECRET, JSON.stringify(payload)) }
}

export async function verify(env: SeekerEnv, body: unknown) {
  if (!env.SIWS_SECRET) throw new SeekerError(503, 'Seeker check is not set up on this server.')
  const b = body as { payload?: Issued; token?: string; address?: string; signature?: unknown; signedMessage?: unknown }
  if (!b?.payload || typeof b.token !== 'string' || typeof b.address !== 'string')
    throw new SeekerError(400, 'Missing fields.')
  if ((await hmac(env.SIWS_SECRET, JSON.stringify(b.payload))) !== b.token)
    throw new SeekerError(400, 'This sign-in message was not issued by Gullak.')
  if (Date.parse(b.payload.expirationTime) < Date.now())
    throw new SeekerError(400, 'The sign-in message expired. Try again.')
  if (used.has(b.payload.nonce)) throw new SeekerError(400, 'This sign-in was already used.')
  used.set(b.payload.nonce, Date.now())
  for (const [n, at] of used) if (Date.now() - at > 600_000) used.delete(n)

  if (!Array.isArray(b.signature) || b.signature.length !== 64) throw new SeekerError(400, 'Malformed signature.')
  if (!Array.isArray(b.signedMessage)) throw new SeekerError(400, 'Malformed signed message.')
  // the key comes from the address we are about to check, never from the request
  const publicKey = getBase58Encoder().encode(b.address)
  if (publicKey.length !== 32) throw new SeekerError(400, 'Malformed address.')
  const ok = verifySignIn(
    { ...b.payload, address: b.address },
    {
      account: { address: b.address, chains: [], features: [], publicKey: new Uint8Array(publicKey) },
      signature: new Uint8Array(b.signature as number[]),
      signedMessage: new Uint8Array(b.signedMessage as number[]),
    },
  )
  if (!ok) throw new SeekerError(401, 'The signature does not match this wallet.')

  // sgts only exist on mainnet. rpc errors become a 503, never "you don't own a seeker"
  const rpc = createSolanaRpc(env.MAINNET_RPC ?? 'https://api.mainnet-beta.solana.com')
  let mints: string[]
  try {
    mints = (await getSeekerGenesisTokens(rpc, address(b.address))).map((t) => String(t.mint))
  } catch {
    throw new SeekerError(503, 'Could not reach Solana to check right now. Try again in a minute.')
  }
  const skr = await getPrimarySkrDomain(rpc, address(b.address)).catch(() => null)
  return { address: b.address, seeker: mints.length > 0, mints, skr }
}

export class SeekerError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
