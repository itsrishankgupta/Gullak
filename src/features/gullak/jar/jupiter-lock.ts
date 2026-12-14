// the jar is a jupiter lock escrow: audited (ottersec + sec3, aug 2024), no fee, same program id on devnet.
// we lock to ourselves: recipient = creator = the user, whole amount unlocks at one date (the cliff),
// cancel mode 1 lets only the creator break it early. checked on mainnet by simulation, 14 dec 2026
import {
  AccountRole,
  address,
  createNoopSigner,
  getAddressEncoder,
  getBase58Decoder,
  getBase64Decoder,
  getProgramDerivedAddress,
  type Address,
  type Instruction,
} from '@solana/kit'
import { findAssociatedTokenPda, getCreateAssociatedTokenIdempotentInstruction } from '@solana-program/token'

export const LOCK_PROGRAM = address('LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn')
export const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const MEMO_PROGRAM = address('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
const SYSTEM_PROGRAM = address('11111111111111111111111111111111')

const DISC = {
  create: [181, 155, 104, 183, 182, 128, 35, 47],
  claim: [229, 87, 46, 162, 21, 157, 231, 114],
  cancel: [217, 233, 13, 3, 143, 101, 53, 201],
  close: [221, 185, 95, 135, 136, 67, 252, 87],
  escrowAccount: [244, 119, 183, 4, 73, 116, 135, 195],
}

export const CANCEL = { never: 0, creator: 1 } as const
export const U64_MAX = 18446744073709551615n

const enc = getAddressEncoder()
const { WRITABLE_SIGNER: WS, WRITABLE: W, READONLY: R } = AccountRole
const acc = (a: Address, role: AccountRole) => ({ address: a, role })

function u64(v: bigint | number) {
  const b = new Uint8Array(8)
  new DataView(b.buffer).setBigUint64(0, BigInt(v), true)
  return b
}

function join(...parts: (Uint8Array | number[])[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of parts) {
    out.set(p, i)
    i += p.length
  }
  return out
}

export async function eventAuthority() {
  const [a] = await getProgramDerivedAddress({
    programAddress: LOCK_PROGRAM,
    seeds: [new TextEncoder().encode('__event_authority')],
  })
  return a
}

export async function escrowFor(base: Address) {
  const [a] = await getProgramDerivedAddress({
    programAddress: LOCK_PROGRAM,
    seeds: [new TextEncoder().encode('escrow'), enc.encode(base)],
  })
  return a
}

export async function tokenAccount(owner: Address, mint: Address) {
  const [a] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM })
  return a
}

export type LockParams = {
  user: Address
  base: Address // one-time key, signs the create only
  mint: Address
  amount: bigint // smallest units (usdc has 6 decimals)
  unlockAt: number // unix seconds
  canBreak: boolean
  now?: number
}

// two instructions: make the escrow's token account, then create the lock
export async function lockInstructions(p: LockParams): Promise<Instruction[]> {
  const escrow = await escrowFor(p.base)
  const escrowToken = await tokenAccount(escrow, p.mint)
  const userToken = await tokenAccount(p.user, p.mint)
  const events = await eventAuthority()
  const start = Math.min(p.now ?? Math.floor(Date.now() / 1000), p.unlockAt)
  const makeEscrowToken = getCreateAssociatedTokenIdempotentInstruction({
    payer: createNoopSigner(p.user),
    ata: escrowToken,
    owner: escrow,
    mint: p.mint,
    tokenProgram: TOKEN_PROGRAM,
  })
  const create: Instruction = {
    programAddress: LOCK_PROGRAM,
    accounts: [
      acc(p.base, WS),
      acc(escrow, W),
      acc(p.mint, R),
      acc(escrowToken, W),
      acc(p.user, WS),
      acc(userToken, W),
      acc(p.user, R),
      acc(TOKEN_PROGRAM, R),
      acc(SYSTEM_PROGRAM, R),
      acc(events, R),
      acc(LOCK_PROGRAM, R),
    ],
    // vesting start, cliff, frequency, cliff amount, per period, periods, update recipient mode, cancel mode, no extra accounts
    data: join(
      DISC.create,
      u64(start),
      u64(p.unlockAt),
      u64(1),
      u64(p.amount),
      u64(0),
      u64(0),
      [0, p.canBreak ? CANCEL.creator : CANCEL.never],
      [0],
    ),
  }
  return [fixPayerRole(makeEscrowToken, p.user), create]
}

// the token helper wants a signer object for the payer. the wallet signs later, so keep it a plain address
function fixPayerRole(ix: Instruction, payer: Address): Instruction {
  return {
    ...ix,
    accounts: ix.accounts?.map((a, i) =>
      i === 0 ? { address: payer, role: WS } : { address: a.address, role: a.role },
    ),
  }
}

export async function takeBackInstruction(user: Address, escrow: Address, mint: Address): Promise<Instruction> {
  return {
    programAddress: LOCK_PROGRAM,
    accounts: [
      acc(escrow, W),
      acc(mint, R),
      acc(await tokenAccount(escrow, mint), W),
      acc(user, WS),
      acc(await tokenAccount(user, mint), W),
      acc(MEMO_PROGRAM, R),
      acc(TOKEN_PROGRAM, R),
      acc(await eventAuthority(), R),
      acc(LOCK_PROGRAM, R),
    ],
    data: join(DISC.claim, u64(U64_MAX), [0]),
  }
}

// break early: everything still locked goes back to the user and the escrow's rent comes back too
export async function breakInstruction(user: Address, escrow: Address, mint: Address): Promise<Instruction> {
  const userToken = await tokenAccount(user, mint)
  return {
    programAddress: LOCK_PROGRAM,
    accounts: [
      acc(escrow, W),
      acc(mint, W),
      acc(await tokenAccount(escrow, mint), W),
      acc(userToken, W),
      acc(userToken, W),
      acc(user, W),
      acc(user, WS),
      acc(MEMO_PROGRAM, R),
      acc(TOKEN_PROGRAM, R),
      acc(await eventAuthority(), R),
      acc(LOCK_PROGRAM, R),
    ],
    data: join(DISC.cancel, [0]),
  }
}

export type Jar = {
  escrow: Address
  mint: Address
  creator: Address
  recipient: Address
  amount: bigint // total locked
  claimed: bigint
  unlockAt: number
  startedAt: number
  canBreak: boolean
  cancelledAt: number
}

// layout from the idl (VestingEscrow), after the 8 byte discriminator
export function decodeJar(escrow: Address, data: Uint8Array): Jar | null {
  if (data.length < 8 + 32 * 4 + 8 + 8 * 8) return null
  for (let i = 0; i < 8; i++) if (data[i] !== DISC.escrowAccount[i]) return null
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const key = (o: number) => address(getBase58Decoder().decode(data.subarray(o, o + 32)))
  let o = 8
  const recipient = key(o)
  const mint = key((o += 32))
  const creator = key((o += 32))
  o += 32 // base
  o += 32
  o += 1 // escrow bump
  o += 1 // update recipient mode
  const cancelMode = data[o]
  o += 1
  o += 1 // token program flag
  o += 4 // padding
  const read = () => {
    const v = dv.getBigUint64(o, true)
    o += 8
    return v
  }
  const cliff = read()
  read() // frequency
  const cliffAmount = read()
  const perPeriod = read()
  const periods = read()
  const claimed = read()
  const start = read()
  const cancelledAt = read()
  return {
    escrow,
    mint,
    creator,
    recipient,
    amount: cliffAmount + perPeriod * periods,
    claimed,
    unlockAt: Number(cliff),
    startedAt: Number(start),
    canBreak: cancelMode === CANCEL.creator,
    cancelledAt: Number(cancelledAt),
  }
}

// filter for getProgramAccounts: escrows where this wallet is the recipient (offset 8)
export function jarFilters(user: Address) {
  return [
    {
      memcmp: {
        offset: 0n,
        encoding: 'base64' as const,
        bytes: getBase64Decoder().decode(new Uint8Array(DISC.escrowAccount)),
      },
    },
    { memcmp: { offset: 8n, encoding: 'base58' as const, bytes: user } },
  ]
}

// after a jar is fully taken back or broken, closing it returns its rent (about 0.0011 sol) to the user
export async function closeInstruction(user: Address, escrow: Address, mint: Address): Promise<Instruction> {
  const [metadata] = await getProgramDerivedAddress({
    programAddress: LOCK_PROGRAM,
    seeds: [new TextEncoder().encode('escrow_metadata'), enc.encode(escrow)],
  })
  return {
    programAddress: LOCK_PROGRAM,
    accounts: [
      acc(escrow, W),
      acc(metadata, W),
      acc(mint, W),
      acc(await tokenAccount(escrow, mint), W),
      acc(await tokenAccount(user, mint), W),
      acc(user, WS),
      acc(TOKEN_PROGRAM, R),
      acc(MEMO_PROGRAM, R),
      acc(await eventAuthority(), R),
      acc(LOCK_PROGRAM, R),
    ],
    data: join(DISC.close, [0]),
  }
}

// our own compute budget, so the wallet doesn't add a much bigger priority fee on top
const COMPUTE_BUDGET = address('ComputeBudget111111111111111111111111111111')
export function computeBudget(units: number, microLamports: number): Instruction[] {
  const limit = new Uint8Array(5)
  limit[0] = 2
  new DataView(limit.buffer).setUint32(1, units, true)
  const price = new Uint8Array(9)
  price[0] = 3
  new DataView(price.buffer).setBigUint64(1, BigInt(microLamports), true)
  return [
    { programAddress: COMPUTE_BUDGET, accounts: [], data: limit },
    { programAddress: COMPUTE_BUDGET, accounts: [], data: price },
  ]
}
