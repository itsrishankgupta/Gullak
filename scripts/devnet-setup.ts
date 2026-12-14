// one-time devnet setup: make the test usdc mint (6 decimals) owned by the faucet key.
// usage: node scripts/devnet-setup.ts   (needs devnet sol in keys/devnet-faucet.json's wallet)
import fs from 'node:fs'
import {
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
} from '@solana/kit'
import { getCreateAccountInstruction } from '@solana-program/system'
import { getInitializeMint2Instruction, getMintSize, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'

const rpc = createSolanaRpc(process.env.DEVNET_RPC ?? 'https://api.devnet.solana.com')
const faucet = await createKeyPairSignerFromBytes(
  new Uint8Array(JSON.parse(fs.readFileSync('keys/devnet-faucet.json', 'utf8'))),
)
const { value: bal } = await rpc.getBalance(faucet.address).send()
console.log('faucet', faucet.address, 'balance', Number(bal) / 1e9, 'SOL')
if (bal < 10_000_000n) throw new Error('faucet needs devnet sol first: https://faucet.solana.com')

if (fs.existsSync('keys/devnet-usdc-mint.txt')) {
  console.log('mint already made:', fs.readFileSync('keys/devnet-usdc-mint.txt', 'utf8').trim())
  process.exit(0)
}

const mint = await generateKeyPairSigner()
const space = BigInt(getMintSize())
const rent = await rpc.getMinimumBalanceForRentExemption(space).send()
const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
const msg = pipe(
  createTransactionMessage({ version: 0 }),
  (m) => setTransactionMessageFeePayerSigner(faucet, m),
  (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
  (m) =>
    appendTransactionMessageInstructions(
      [
        getCreateAccountInstruction({
          payer: faucet,
          newAccount: mint,
          lamports: rent,
          space,
          programAddress: TOKEN_PROGRAM_ADDRESS,
        }),
        getInitializeMint2Instruction({ mint: mint.address, decimals: 6, mintAuthority: faucet.address }),
      ],
      m,
    ),
)
const signed = await signTransactionMessageWithSigners(msg)
await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: 'base64' }).send()
console.log('sent', getSignatureFromTransaction(signed))
for (let i = 0; i < 30; i++) {
  const { value } = await rpc.getSignatureStatuses([getSignatureFromTransaction(signed)]).send()
  if (value[0]?.confirmationStatus) break
  await new Promise((r) => setTimeout(r, 1000))
}
fs.writeFileSync('keys/devnet-usdc-mint.txt', mint.address + '\n')
console.log('test usdc mint:', mint.address)
