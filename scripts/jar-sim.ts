// dry run of the jar against the real program: builds the app's own instructions and simulates them.
// nothing is signed or sent. usage: node scripts/jar-sim.ts <wallet with usdc> [rpc]
import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Instruction,
} from '@solana/kit'
import {
  breakInstruction,
  closeInstruction,
  computeBudget,
  escrowFor,
  lockInstructions,
  takeBackInstruction,
  tokenAccount,
} from '../src/features/gullak/jar/jupiter-lock.ts'

const user = address(process.argv[2])
const RPC = process.argv[3] ?? 'https://api.mainnet-beta.solana.com'
const mint = address(process.env.MINT ?? 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
const rpc = async (method: string, params: unknown[]) => {
  const r = await (
    await fetch(RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
  ).json()
  if (r.error) throw new Error(JSON.stringify(r.error))
  return r.result
}

async function run(
  name: string,
  unlockAt: number,
  then: (escrow: ReturnType<typeof address>) => Promise<Instruction[]>,
) {
  const base = (await generateKeyPairSigner()).address
  const escrow = await escrowFor(base)
  const ixs = [
    ...computeBudget(150_000, 1_000),
    ...(await lockInstructions({ user, base, mint, amount: 1_000_000n, unlockAt, canBreak: true })),
    ...(await then(escrow)),
  ]
  const { value: bh } = await rpc('getLatestBlockhash', [{ commitment: 'finalized' }])
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(user, m),
    (m) =>
      setTransactionMessageLifetimeUsingBlockhash(
        { blockhash: bh.blockhash, lastValidBlockHeight: BigInt(bh.lastValidBlockHeight) },
        m,
      ),
    (m) => appendTransactionMessageInstructions(ixs, m),
  )
  const wire = getBase64EncodedWireTransaction(compileTransaction(msg))
  const userToken = await tokenAccount(user, mint)
  const sim = await rpc('simulateTransaction', [
    wire,
    {
      encoding: 'base64',
      sigVerify: false,
      replaceRecentBlockhash: true,
      accounts: { encoding: 'jsonParsed', addresses: [userToken, escrow] },
    },
  ])
  const v = sim.value
  const bal = v.accounts?.[0]?.data?.parsed?.info?.tokenAmount?.uiAmountString ?? '?'
  const esc = v.accounts?.[1] ? `${v.accounts[1].lamports} lamports` : 'closed'
  const err = v.err
    ? JSON.stringify(v.err) +
      ' ' +
      (v.logs ?? [])
        .filter((l: string) => /Error/.test(l))
        .slice(0, 1)
        .join('')
    : 'ok'
  console.log(
    `${name}: ${err}\n  wallet after ${bal}, escrow account ${esc}, ${v.unitsConsumed} compute units, ${Buffer.from(wire, 'base64').length} bytes`,
  )
}

const now = Math.floor(Date.now() / 1000)
await run('lock', now + 3600, async () => [])
await run('lock + break early + close', now + 3600, async (e) => [
  await breakInstruction(user, e, mint),
  await closeInstruction(user, e, mint),
])
await run('lock (already unlocked) + take back + close', now - 60, async (e) => [
  await takeBackInstruction(user, e, mint),
  await closeInstruction(user, e, mint),
])
