// devnet only. a judge with an empty test wallet taps "get test funds" and gets a little sol for fees
// plus test usdc, so they can lock and open a jar. the faucet key and the test usdc mint live in env
import {
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
} from '@solana/kit'
import { getTransferSolInstruction } from '@solana-program/system'
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getMintToCheckedInstruction,
} from '@solana-program/token'

export type FaucetEnv = { DEVNET_FAUCET_KEY?: string; DEVNET_USDC_MINT?: string; DEVNET_RPC?: string }

const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const SOL_DROP = 20_000_000n // 0.02 sol, plenty for a few jars
const USDC_DROP = 50_000_000n // 50 test usdc
const last = new Map<string, number>()
const WAIT_MS = 6 * 3600_000

export async function faucet(env: FaucetEnv, to: string, ip = '') {
  if (!env.DEVNET_FAUCET_KEY || !env.DEVNET_USDC_MINT) throw new FaucetError(503, 'The test faucet is not set up yet.')
  const prev = Math.max(last.get(to) ?? 0, ip ? (last.get(ip) ?? 0) : 0)
  if (Date.now() - prev < WAIT_MS)
    throw new FaucetError(429, 'Test funds were sent to this wallet recently. Try again later.')
  const faucetSigner = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(env.DEVNET_FAUCET_KEY)))
  const rpc = createSolanaRpc(env.DEVNET_RPC ?? 'https://api.devnet.solana.com')
  const mint = address(env.DEVNET_USDC_MINT)
  const user = address(to)
  const [ata] = await findAssociatedTokenPda({ owner: user, mint, tokenProgram: TOKEN_PROGRAM })
  const { value: lamports } = await rpc.getBalance(user).send()
  const ixs = [
    ...(lamports < SOL_DROP / 2n
      ? [getTransferSolInstruction({ source: faucetSigner, destination: user, amount: SOL_DROP })]
      : []),
    getCreateAssociatedTokenIdempotentInstruction({
      payer: faucetSigner,
      ata,
      owner: user,
      mint,
      tokenProgram: TOKEN_PROGRAM,
    }),
    getMintToCheckedInstruction({ mint, token: ata, mintAuthority: faucetSigner, amount: USDC_DROP, decimals: 6 }),
  ]
  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(faucetSigner, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  )
  const signed = await signTransactionMessageWithSigners(message)
  await rpc
    .sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: 'base64', preflightCommitment: 'confirmed' })
    .send()
  last.set(to, Date.now())
  if (ip) last.set(ip, Date.now())
  return {
    signature: getSignatureFromTransaction(signed) as string,
    sol: lamports < SOL_DROP / 2n ? Number(SOL_DROP) / 1e9 : 0,
    usdc: Number(USDC_DROP) / 1e6,
  }
}

export class FaucetError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export const isAddress = (a: unknown): a is Address => typeof a === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)
