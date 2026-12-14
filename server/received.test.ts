import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SKR_STAKE_VAULT } from '../src/features/gullak/contract.ts'
import { nearest, pickReceived, skrKind, type Transfer } from './received.ts'

// real responses: skr transfers in and the same month's trades for two wallets
type Saved = { transfers: { data: Transfer[] }; trades: { data: { attributes: { tx_hash: string } }[] } }
const saved: Record<string, Saved> = JSON.parse(
  readFileSync(new URL('./fixtures/skr-transfers.json', import.meta.url), 'utf8'),
)
const HOLDER = '6is2VjSFVicNMzaeEVRcZ2veZW6LhNad45QswADi1hZN'
const DCA = '2ZrGFYLnJm5homcLu2uN83bHk8CbSJZ9GbyWiyyqooCJ'
const txs = (w: string) => new Set(saved[w].trades.data.map((x) => x.attributes.tx_hash))
const none = new Set<string>()

test('skr kind comes from the sender and the claim size', () => {
  assert.equal(skrKind(10_000, 'CYPdPHMh1mD6ioFFVva7L2rFeKLBpcefVv5yv1p6iRqB'), 'skr-airdrop')
  assert.equal(skrKind(750_000, '97KS7T6e5KV9iVEGkxkKPNU6CbF7Eeei7dQ498xtSQx3'), 'skr-airdrop')
  assert.equal(skrKind(10_000, SKR_STAKE_VAULT), 'skr-unstake')
  assert.equal(skrKind(19_999.999999, SKR_STAKE_VAULT), 'skr-unstake')
  assert.equal(skrKind(20, '6cgsK8ph5tNUCiKG5WXLMZFX1CoL4jzuVouTPBwPC8fk'), 'skr-other')
  assert.equal(skrKind(10_000.5, 'CYPdPHMh1mD6ioFFVva7L2rFeKLBpcefVv5yv1p6iRqB'), 'skr-other')
})

test('a real airdrop claim and unstake are found, the swap in between is not', () => {
  const r = pickReceived(HOLDER, saved[HOLDER].transfers.data, 0, txs(HOLDER), none, none)
  assert.deepEqual(
    r.map((x) => [x.kind, x.amount, x.from]),
    [
      ['skr-airdrop', 40_000, 'CYPdPHMh1mD6ioFFVva7L2rFeKLBpcefVv5yv1p6iRqB'],
      ['skr-unstake', 19_999.999999, SKR_STAKE_VAULT],
    ],
  )
  assert.ok(r[0].t < r[1].t)
  assert.ok(r.every((x) => x.usdAtReceipt === null))
})

test('skr bought through swaps is not counted as received', () => {
  const all = saved[DCA].transfers.data
  assert.equal(all.length, 8)
  const r = pickReceived(DCA, all, 0, txs(DCA), none, none)
  assert.deepEqual(
    r.map((x) => [x.kind, x.amount]),
    [['skr-other', 20]],
  )
})

test('before the trades we read, only the sender can vouch for skr', () => {
  const late = Date.UTC(2027, 0, 1) / 1000
  // without trades to check, the dca fills would look like skr-other, so they're left out
  assert.deepEqual(pickReceived(DCA, saved[DCA].transfers.data, late, none, none, none), [])
  const r = pickReceived(HOLDER, saved[HOLDER].transfers.data, late, none, none, none)
  assert.deepEqual(
    r.map((x) => x.kind),
    ['skr-airdrop', 'skr-unstake'],
  )
})

test('other tokens count only if never bought and worth something', () => {
  const pyth = 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3'
  const t: Transfer = {
    id: 'x',
    attributes: {
      block_timestamp: '2026-03-01T10:00:00Z',
      tx_hash: 'tx1',
      token_address: pyth,
      amount: '1045.506553',
      from_address: 'somebody',
    },
  }
  assert.equal(pickReceived(HOLDER, [t], 0, none, none, none).length, 0)
  assert.equal(pickReceived(HOLDER, [t], 0, none, new Set([pyth]), new Set([pyth])).length, 0)
  const [r] = pickReceived(HOLDER, [t], 0, none, none, new Set([pyth]))
  assert.equal(r.kind, 'other')
  assert.equal(r.amount, 1045.506553)
  // the wallet sending to itself isn't income
  assert.equal(pickReceived('somebody', [t], 0, none, none, new Set([pyth])).length, 0)
})

test('price at receipt is the nearest point, or null when nothing is close', () => {
  const pts: [number, number][] = [
    [1000, 1],
    [4600, 2],
    [8200, 3],
  ]
  assert.equal(nearest(pts, 4000, 7200), 2)
  assert.equal(nearest(pts, 20_000, 7200), null)
  assert.equal(nearest([], 1, 7200), null)
})
