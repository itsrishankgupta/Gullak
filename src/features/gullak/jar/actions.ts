import {
  address,
  appendTransactionMessageInstructions,
  assertIsFullySignedTransaction,
  compileTransaction,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  partiallySignTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
  type Transaction,
} from '@solana/kit'
import type { SolanaClient } from '@/features/cluster/data-access/create-solana-client'
import {
  breakInstruction,
  closeInstruction,
  computeBudget,
  decodeJar,
  escrowFor,
  jarFilters,
  LOCK_PROGRAM,
  lockInstructions,
  takeBackInstruction,
  tokenAccount,
  type Jar,
} from './jupiter-lock'

type SignTransactions = <T extends Transaction | Transaction[]>(tx: T) => Promise<T>

// the wallet signs first (phantom asks for that when a tx has more than one signer),
// then we add the one-time lock key and send it ourselves
async function send(
  client: SolanaClient,
  user: Address,
  ixs: Instruction[],
  signTransactions: SignTransactions,
  extra: CryptoKeyPair[] = [],
  // a bit above what each action used on mainnet: lock about 45k, take back or break plus close about 60k
  units = 90_000,
) {
  const { value: blockhash } = await client.rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(user, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    // our own small fee: without it phantom adds a priority fee about 8 times bigger
    (m) => appendTransactionMessageInstructions([...computeBudget(units, 1_000), ...ixs], m),
  )
  const signed = await signTransactions(compileTransaction(message))
  const full = extra.length ? await partiallySignTransaction(extra, signed) : signed
  assertIsFullySignedTransaction(full)
  const signature = getSignatureFromTransaction(full)
  await client.rpc
    .sendTransaction(getBase64EncodedWireTransaction(full), { encoding: 'base64', preflightCommitment: 'confirmed' })
    .send()
  await confirm(client, signature, blockhash.lastValidBlockHeight)
  return signature as string
}

// poll until confirmed, failed, or the blockhash it was signed with has expired
async function confirm(client: SolanaClient, signature: string, lastValidBlockHeight: bigint) {
  let expired = false
  for (;;) {
    const { value } = await client.rpc.getSignatureStatuses([signature as never]).send()
    const s = value[0]
    if (s?.err) throw new Error('The network rejected the transaction.')
    if (s?.confirmationStatus === 'confirmed' || s?.confirmationStatus === 'finalized') return
    if (expired) throw new Error('The transaction expired before it landed. Nothing was moved. Try again.')
    expired = (await client.rpc.getBlockHeight({ commitment: 'confirmed' }).send()) > lastValidBlockHeight
    await new Promise((r) => setTimeout(r, 1000))
  }
}

// the user closing the wallet prompt is not an error
export function isCancel(e: unknown) {
  const code = typeof e === 'object' && e && 'code' in e ? String((e as { code: unknown }).code) : ''
  const msg = e instanceof Error ? e.message : String(e ?? '')
  return (
    code === 'ERROR_ASSOCIATION_CANCELLED' ||
    msg.includes('CancellationException') ||
    msg.includes('cancelled by user') ||
    msg.includes('declined')
  )
}

export async function lockJar(p: {
  client: SolanaClient
  user: Address
  mint: Address
  amount: bigint
  unlockAt: number
  canBreak: boolean
  signTransactions: SignTransactions
}) {
  const base = await generateKeyPairSigner()
  const ixs = await lockInstructions({
    user: p.user,
    base: base.address,
    mint: p.mint,
    amount: p.amount,
    unlockAt: p.unlockAt,
    canBreak: p.canBreak,
  })
  const signature = await send(p.client, p.user, ixs, p.signTransactions, [base.keyPair])
  return { signature, escrow: await escrowFor(base.address) }
}

export async function takeBack(p: {
  client: SolanaClient
  user: Address
  jar: Jar
  signTransactions: SignTransactions
}) {
  // take the money back and close the jar in one go, so its rent comes back too
  const ixs = [
    await takeBackInstruction(p.user, p.jar.escrow, p.jar.mint),
    await closeInstruction(p.user, p.jar.escrow, p.jar.mint),
  ]
  return send(p.client, p.user, ixs, p.signTransactions)
}

export async function breakJar(p: {
  client: SolanaClient
  user: Address
  jar: Jar
  signTransactions: SignTransactions
}) {
  const ixs = [
    await breakInstruction(p.user, p.jar.escrow, p.jar.mint),
    await closeInstruction(p.user, p.jar.escrow, p.jar.mint),
  ]
  return send(p.client, p.user, ixs, p.signTransactions)
}

export async function listJars(client: SolanaClient, user: Address, mint: Address) {
  const res = await client.rpc
    .getProgramAccounts(LOCK_PROGRAM, {
      encoding: 'base64',
      commitment: 'confirmed',
      filters: jarFilters(user) as never,
    })
    .send()
  return (res as unknown as { pubkey: string; account: { data: [string, string] } }[])
    .map((a) => decodeJar(address(a.pubkey), base64ToBytes(a.account.data[0])))
    .filter((j): j is Jar => j != null && j.mint === mint && j.creator === user)
    .sort((a, b) => a.unlockAt - b.unlockAt)
}

export async function usdcBalance(client: SolanaClient, user: Address, mint: Address) {
  try {
    const { value } = await client.rpc
      .getTokenAccountBalance(await tokenAccount(user, mint), { commitment: 'confirmed' })
      .send()
    return BigInt(value.amount)
  } catch {
    return 0n
  }
}

function base64ToBytes(s: string) {
  const bin = globalThis.atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

// what's still inside a jar
export const inside = (j: Jar) => (j.cancelledAt > 0 ? 0n : j.amount - j.claimed)
export const isOpen = (j: Jar, now = Date.now() / 1000) => now >= j.unlockAt
