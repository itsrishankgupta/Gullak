import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AccountRole, address, getAddressEncoder } from '@solana/kit'
import {
  breakInstruction,
  CANCEL,
  decodeJar,
  escrowFor,
  LOCK_PROGRAM,
  lockInstructions,
  takeBackInstruction,
  tokenAccount,
} from './jupiter-lock.ts'

const user = address('4JhSiizhTCsJJPYR6WUpvkN5BcHgW8tsCJLHmJzWDxrM')
const base = address('ALdLR8kF1Sg3aXxF7SFH2u4Z7asDZjZBVbrSUNZURatJ')
const mint = address('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
const u64 = (b: { buffer: ArrayBufferLike; byteOffset: number }, at: number) =>
  new DataView(b.buffer, b.byteOffset).getBigUint64(at, true)

test('lock makes the escrow token account, then a cliff-only lock to yourself', async () => {
  const [ata, create] = await lockInstructions({
    user,
    base,
    mint,
    amount: 1_500_000n,
    unlockAt: 1_800_000_000,
    canBreak: true,
    now: 1_797_000_000,
  })
  const escrow = await escrowFor(base)
  assert.equal(ata.accounts?.[0].address, user)
  assert.equal(ata.accounts?.[0].role, AccountRole.WRITABLE_SIGNER)
  assert.equal(ata.accounts?.[1].address, await tokenAccount(escrow, mint))
  assert.equal(create.programAddress, LOCK_PROGRAM)
  const d = create.data!
  assert.equal(d.length, 8 + 6 * 8 + 2 + 1)
  assert.equal(u64(d, 8), 1_797_000_000n) // start
  assert.equal(u64(d, 16), 1_800_000_000n) // cliff = unlock date
  assert.equal(u64(d, 24), 1n) // frequency can't be 0
  assert.equal(u64(d, 32), 1_500_000n) // the whole amount opens at the cliff
  assert.equal(u64(d, 40), 0n)
  assert.equal(u64(d, 48), 0n)
  assert.equal(d[56], 0) // nobody can change the recipient
  assert.equal(d[57], CANCEL.creator)
  assert.equal(d[58], 0) // no extra accounts
  const a = create.accounts!
  assert.equal(a[0].address, base)
  assert.equal(a[0].role, AccountRole.WRITABLE_SIGNER)
  assert.equal(a[1].address, escrow)
  assert.equal(a[4].address, user) // sender signs
  assert.equal(a[6].address, user) // and is the recipient
})

test('a no-break jar sets cancel mode to never', async () => {
  const [, create] = await lockInstructions({
    user,
    base,
    mint,
    amount: 1n,
    unlockAt: 1_800_000_000,
    canBreak: false,
    now: 1_797_000_000,
  })
  assert.equal(create.data![57], CANCEL.never)
})

test('start never comes after the unlock date', async () => {
  const [, create] = await lockInstructions({
    user,
    base,
    mint,
    amount: 1n,
    unlockAt: 1_700_000_000,
    canBreak: true,
    now: 1_797_000_000,
  })
  assert.equal(u64(create.data!, 8), 1_700_000_000n)
})

test('take back and break are signed by the user only', async () => {
  const escrow = await escrowFor(base)
  const take = await takeBackInstruction(user, escrow, mint)
  const brk = await breakInstruction(user, escrow, mint)
  const signers = (ix: typeof take) =>
    ix
      .accounts!.filter((x) => x.role === AccountRole.WRITABLE_SIGNER || x.role === AccountRole.READONLY_SIGNER)
      .map((x) => x.address)
  assert.deepEqual(signers(take), [user])
  assert.deepEqual(signers(brk), [user])
  assert.equal(brk.accounts![5].address, user) // rent comes back to the user
})

test('decodes a jar account', async () => {
  const escrow = await escrowFor(base)
  const enc = getAddressEncoder()
  const data = new Uint8Array(8 + 32 * 4 + 1 + 1 + 1 + 1 + 4 + 8 * 8 + 8 + 80)
  data.set([244, 119, 183, 4, 73, 116, 135, 195], 0)
  data.set(enc.encode(user), 8) // recipient
  data.set(enc.encode(mint), 40)
  data.set(enc.encode(user), 72) // creator
  data.set(enc.encode(base), 104)
  let o = 136
  data[o++] = 255 // bump
  data[o++] = 0
  data[o++] = CANCEL.creator
  data[o++] = 0
  o += 4
  const dv = new DataView(data.buffer)
  for (const v of [1_800_000_000n, 1n, 2_000_000n, 0n, 0n, 500_000n, 1_797_000_000n, 0n]) {
    dv.setBigUint64(o, v, true)
    o += 8
  }
  const jar = decodeJar(escrow, data)!
  assert.equal(jar.recipient, user)
  assert.equal(jar.creator, user)
  assert.equal(jar.mint, mint)
  assert.equal(jar.amount, 2_000_000n)
  assert.equal(jar.claimed, 500_000n)
  assert.equal(jar.unlockAt, 1_800_000_000)
  assert.equal(jar.canBreak, true)
  assert.equal(decodeJar(escrow, new Uint8Array(40)), null)
})
