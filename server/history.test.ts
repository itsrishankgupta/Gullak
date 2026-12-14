import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DAY, WINDOW, readWindows, windows, type Win } from './history.ts'

test('windows are 30 days at most, newest first, with no gaps or overlaps', () => {
  const from = Date.UTC(2025, 9, 1) / 1000
  const to = 1797269474
  const ws = windows(from, to)
  assert.equal(ws[0].to, to)
  assert.equal(ws.at(-1)!.from, from)
  for (const [i, w] of ws.entries()) {
    assert.ok(Number.isInteger(w.from) && Number.isInteger(w.to))
    assert.ok(w.to - w.from <= WINDOW && w.to >= w.from)
    if (i > 0) assert.equal(w.to, ws[i - 1].from - 1)
  }
  assert.equal(ws.length, Math.ceil((to - from + 1) / (WINDOW + 1)))
  assert.deepEqual(windows(0, 10 * DAY), [{ from: 0, to: 10 * DAY }])
})

// a fake endpoint: each window holds `sizes[i]` pages of 100 items, one a minute going back from `to`
function pager(ws: Win[], sizes: number[]) {
  const calls: string[] = []
  const get = async (path: string) => {
    calls.push(path)
    const q = new URL(path, 'http://x').searchParams
    const w = ws.findIndex((x) => x.from === Number(q.get('from')) && x.to === Number(q.get('to')))
    const k = Number(q.get('cursor') ?? 0)
    const data = Array.from({ length: 100 }, (_, i) => {
      const t = ws[w].to - (k * 100 + i) * 60
      return { id: `${w}-${k}-${i}`, attributes: { block_timestamp: new Date(t * 1000).toISOString() } }
    })
    return { data, meta: { next_cursor: k + 1 < sizes[w] ? String(k + 1) : null } }
  }
  return { get, calls }
}

test('reads every page when the budget allows', async () => {
  const ws = windows(0, 4 * WINDOW)
  assert.equal(ws.length, 4)
  const { get, calls } = pager(ws, [3, 1, 2, 1])
  const r = await readWindows(get, '/trades', ws, 60)
  assert.equal(r.truncated, false)
  assert.equal(r.from, 0)
  assert.equal(r.items.length, 700)
  assert.equal(calls.length, 7)
  assert.ok(calls.every((c) => /^\/trades\?from=\d+&to=\d+(&cursor=\d+)?$/.test(c)))
})

test('page cap keeps the newest part whole and cuts at the first gap', async () => {
  const ws = windows(0, 3 * WINDOW + 3)
  // 3 + 2 + 5 + 1 pages, only 8 allowed: the third window can't finish
  const { get, calls } = pager(ws, [3, 2, 5, 1])
  const r = await readWindows(get, '/trades', ws, 8)
  assert.equal(r.truncated, true)
  assert.equal(calls.length, 8)
  assert.equal(r.pages, 8)
  // the third window got 2 of its 5 pages, so history is whole from its 200th item on
  const oldestRead = ws[2].to - 199 * 60
  assert.equal(r.from, oldestRead + 1)
  assert.equal(r.items.length, 300 + 200 + 199)
  assert.ok(r.items.every((x) => Date.parse(x.attributes.block_timestamp) / 1000 >= r.from))
  assert.ok(!r.items.some((x) => x.id.startsWith('3-')))
})

test('a cap smaller than the number of windows cuts at the first unread window', async () => {
  const ws = windows(0, 3 * WINDOW + 3)
  const { get } = pager(ws, [1, 1, 1, 1])
  const r = await readWindows(get, '/trades?direction=in', ws, 2)
  assert.equal(r.truncated, true)
  assert.equal(r.from, ws[2].to + 1)
  assert.equal(r.items.length, 200)
})
