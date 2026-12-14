// real devnet run of the jar with the app's own code: lock, break early, then lock for 2 minutes and take it back.
// uses the faucet key as the user. usage: node scripts/devnet-jar-run.ts
import fs from 'node:fs'
import {
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  addSignersToTransactionMessage,
  type Instruction,
  type KeyPairSigner,
} from '@solana/kit'
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getMintToCheckedInstruction,
} from '@solana-program/token'
import {
  breakInstruction,
  decodeJar,
  escrowFor,
  lockInstructions,
  takeBackInstruction,
  TOKEN_PROGRAM,
} from '../src/features/gullak/jar/jupiter-lock.ts'

const rpc = createSolanaRpc('https://api.devnet.solana.com')
const user = await createKeyPairSignerFromBytes(
  new Uint8Array(JSON.parse(fs.readFileSync('keys/devnet-faucet.json', 'utf8'))),
)
const mint = address(fs.readFileSync('keys/devnet-usdc-mint.txt', 'utf8').trim())
const [ata] = await findAssociatedTokenPda({ owner: user.address, mint, tokenProgram: TOKEN_PROGRAM })

async function send(label: string, ixs: Instruction[], extra: KeyPairSigner[] = []) {
  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(user, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
    (m) => addSignersToTransactionMessage(extra, m),
  )
  const signed = await signTransactionMessageWithSigners(msg)
  const sig = getSignatureFromTransaction(signed)
  await rpc
    .sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: 'base64', preflightCommitment: 'confirmed' })
    .send()
  for (let i = 0; i < 40; i++) {
    const { value } = await rpc.getSignatureStatuses([sig]).send()
    if (value[0]?.err) throw new Error(`${label} failed: ${JSON.stringify(value[0].err)}`)
    if (value[0]?.confirmationStatus === 'confirmed' || value[0]?.confirmationStatus === 'finalized') break
    await new Promise((r) => setTimeout(r, 1000))
  }
  const bal = await rpc.getTokenAccountBalance(ata).send()
  console.log(`${label}: ${sig}\n  wallet usdc ${bal.value.uiAmountString}`)
  return sig
}

// make sure the user has test usdc
await send('mint 20 test usdc to self', [
  getCreateAssociatedTokenIdempotentInstruction({
    payer: user,
    ata,
    owner: user.address,
    mint,
    tokenProgram: TOKEN_PROGRAM,
  }),
  getMintToCheckedInstruction({ mint, token: ata, mintAuthority: user, amount: 20_000_000n, decimals: 6 }),
])

const now = Math.floor(Date.now() / 1000)
const b1 = await generateKeyPairSigner()
await send(
  'lock 5 usdc for 1 hour',
  await lockInstructions({
    user: user.address,
    base: b1.address,
    mint,
    amount: 5_000_000n,
    unlockAt: now + 3600,
    canBreak: true,
  }),
  [b1],
)
const e1 = await escrowFor(b1.address)
const info = await rpc.getAccountInfo(e1, { encoding: 'base64' }).send()
console.log('  jar read back:', decodeJar(e1, new Uint8Array(Buffer.from(info.value!.data[0], 'base64'))))
await send('break early', [await breakInstruction(user.address, e1, mint)])

const b2 = await generateKeyPairSigner()
await send(
  'lock 3 usdc for 2 minutes',
  await lockInstructions({
    user: user.address,
    base: b2.address,
    mint,
    amount: 3_000_000n,
    unlockAt: now + 120,
    canBreak: true,
  }),
  [b2],
)
const e2 = await escrowFor(b2.address)
console.log('  waiting for the unlock...')
await new Promise((r) => setTimeout(r, Math.max(0, (now + 125) * 1000 - Date.now())))
await send('take back after unlock', [await takeBackInstruction(user.address, e2, mint)])
