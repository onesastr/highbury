import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sharedRequests, untilAborted } from '../src/lib/shared.ts'

const later = <T>(value: T, ms = 5) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms))

test('callers within the time-to-live share one request, and different keys do not', async () => {
  let clock = 0
  let made = 0
  const s = sharedRequests<number>(1000, () => clock)
  const make = () => later(++made)
  const [a, b] = await Promise.all([s.get('x', make), s.get('x', make)])
  assert.deepEqual([a, b, made], [1, 1, 1])
  clock = 999
  assert.equal(await s.get('x', make), 1) // still fresh
  assert.equal(await s.get('y', make), 2) // another key
  assert.equal(made, 2)
})

test('after the time-to-live the next caller starts a new request', async () => {
  let clock = 0
  let made = 0
  const s = sharedRequests<number>(1000, () => clock)
  await s.get('x', () => later(++made))
  clock = 1001
  assert.equal(await s.get('x', () => later(++made)), 2)
})

test('a failure is not kept: the next caller tries again, and the failed one still rejects', async () => {
  const s = sharedRequests<string>(60_000)
  await assert.rejects(s.get('x', () => Promise.reject(new Error('boom'))), /boom/)
  await new Promise((r) => setTimeout(r, 0)) // let the cleanup run
  assert.equal(await s.get('x', () => later('fine')), 'fine')
})

test('a newer request is not removed by an older one failing late', async () => {
  let clock = 0
  const s = sharedRequests<string>(1000, () => clock)
  const slowFail = s.get('x', () => new Promise<string>((_, reject) => setTimeout(() => reject(new Error('late')), 30)))
  slowFail.catch(() => {})
  clock = 2000 // the first entry expires
  const fresh = s.get('x', () => later('new', 5))
  await assert.rejects(slowFail)
  await fresh
  // The late failure must not have evicted the newer, healthy entry.
  assert.equal(await s.get('x', () => later('should not run')), 'new')
})

test('one caller leaving does not cancel the request the others wait on', async () => {
  const s = sharedRequests<string>(60_000)
  const gone = new AbortController()
  const first = s.get('x', () => later('done', 20), gone.signal)
  const second = s.get('x', () => later('never'))
  gone.abort(new Error('left'))
  await assert.rejects(first, /left/)
  assert.equal(await second, 'done')
})

test('untilAborted: an already-cancelled caller rejects at once; no signal passes the promise straight through', async () => {
  const done = Promise.resolve(7)
  assert.strictEqual(untilAborted(done), done)
  const c = new AbortController()
  c.abort(new Error('already'))
  await assert.rejects(untilAborted(later(1), c.signal), /already/)
})

test('clear() forgets everything', async () => {
  const s = sharedRequests<number>(60_000)
  let made = 0
  await s.get('x', () => later(++made))
  s.clear()
  assert.equal(await s.get('x', () => later(++made)), 2)
})
