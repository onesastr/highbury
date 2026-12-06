import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GET, pickRound, toGame, windowDays, type RoundGame } from '../api/round.ts'

// Real ESPN scoreboards captured 5 Dec 2026: the PL week 3-9 Dec and the Champions League week 5-11 Dec.
const boards = JSON.parse(readFileSync(new URL('./fixtures/scoreboards-2026-12-05.json', import.meta.url), 'utf8')) as Record<string, Record<string, any[]>>
const DERBY = '401879209'
const flat = (slug: string) => Object.values(boards[slug]).flat()
const games = (slug: string) => flat(slug).map(toGame).filter((g): g is RoundGame => g !== null)

function stubBoards(over: (url: string) => Response | undefined = () => undefined) {
  const calls: string[] = []
  const real = globalThis.fetch
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input)
    calls.push(url)
    const special = over(url)
    if (special) return special
    const m = /soccer\/([^/]+)\/scoreboard\?dates=(\d{8})/.exec(url)
    const day = m && boards[m[1]]?.[m[2]]
    return day ? new Response(JSON.stringify({ events: day }), { status: 200 }) : new Response(JSON.stringify({ events: [] }), { status: 200 })
  }) as typeof fetch
  return { calls, restore: () => { globalThis.fetch = real } }
}
const call = (qs: string) => GET(new Request(`http://localhost/api/round?${qs}`))

test('toGame: scores, state, status text; unfinished games have no score, broken events are dropped', () => {
  const g = games('eng.1')
  assert.equal(g.length, flat('eng.1').length)
  const derby = g.find((x) => x.id === DERBY)!
  assert.deepEqual([derby.home.abbr, derby.away.abbr, derby.state, derby.home.score, derby.away.score], ['TOT', 'ARS', 'in', 0, 0])
  const finished = g.find((x) => x.home.abbr === 'LIV' || x.away.abbr === 'LIV')!
  assert.equal(finished.state, 'post')
  assert.ok(finished.home.score !== null && finished.away.score !== null)
  assert.equal(toGame({ id: '1' }), null)
  assert.equal(toGame({ id: '1', date: 'x', competitions: [{ competitors: [] }] }), null)
  const pre = toGame({ id: '2', date: '2026-01-01T00:00Z', competitions: [{ status: { type: { state: 'pre', shortDetail: '1/1' } }, competitors: [{ homeAway: 'home', score: '', team: { id: '1', displayName: 'A' } }, { homeAway: 'away', team: { id: '2', displayName: 'B' } }] }] })!
  assert.deepEqual([pre.home.score, pre.away.score, pre.state], [null, null, 'pre'])
  assert.equal(toGame({ id: '3', date: 'x', competitions: [{ status: { type: { state: 'weird' } }, competitors: [{ homeAway: 'home', team: { id: '1' } }, { homeAway: 'away', team: { id: '2' } }] }] }), null)
})

test('REAL WEEK: the round is the ten PL games of 5-6 Dec, and the midweek Fulham v Spurs game is left out', () => {
  const all = games('eng.1')
  assert.equal(all.length, 11) // 10 in the round + the Dec 3 midweek game
  const round = pickRound(all, DERBY)
  assert.equal(round.length, 10)
  const clubs = round.flatMap((g) => [g.home.id, g.away.id])
  assert.equal(new Set(clubs).size, 20) // every club exactly once
  assert.ok(!round.some((g) => g.date.startsWith('2026-12-03')))
  assert.deepEqual(round.map((g) => g.date), [...round.map((g) => g.date)].sort())
})

test('any game in the round gives back the same round', () => {
  const all = games('eng.1')
  const ids = (id: string) => pickRound(all, id).map((g) => g.id).join()
  const base = ids(DERBY)
  for (const g of all.filter((x) => !x.date.startsWith('2026-12-03'))) assert.equal(ids(g.id), base, g.id)
})

test('the midweek game belongs to a round of its own, not the weekend', () => {
  const midweek = games('eng.1').find((g) => g.date.startsWith('2026-12-03'))!
  const round = pickRound(games('eng.1'), midweek.id)
  // 40 hours separate it from the first weekend kick-off: a different round, even though no club repeats yet.
  assert.deepEqual(round.map((g) => g.id), [midweek.id])
})

test('REAL WEEK: Champions League matchday of 8-9 Dec is 18 games, 36 different clubs', () => {
  const all = games('uefa.champions')
  assert.equal(all.length, 18)
  const target = all.find((g) => g.home.abbr === 'BAR' || g.away.abbr === 'BAR')!
  assert.ok(target, 'Barcelona should be in the CL fixtures')
  const round = pickRound(all, target.id)
  assert.equal(round.length, 18)
  assert.equal(new Set(round.flatMap((g) => [g.home.id, g.away.id])).size, 36)
})

test('an unknown event gives an empty round, not a guess', () => {
  assert.deepEqual(pickRound(games('eng.1'), 'nope'), [])
  assert.deepEqual(pickRound([], DERBY), [])
})

test('the walk stops at the first repeat on each side, so a later round is never pulled in', () => {
  const g = (id: string, day: string, h: string, a: string): RoundGame => ({ id, date: `2026-01-${day}T15:00Z`, state: 'post', statusText: 'FT', home: { id: h, name: h, short: h, abbr: h, logo: '', score: 1 }, away: { id: a, name: a, short: a, abbr: a, logo: '', score: 0 } })
  const list = [g('1', '01', 'a', 'b'), g('2', '02', 'c', 'd'), g('3', '03', 'e', 'f'), g('4', '08', 'a', 'c'), g('5', '09', 'g', 'h')]
  // Round 2 starts with game 4. From game 4, game 3 shares no club with it, so only the five-day gap says it is another round.
  assert.deepEqual(pickRound(list, '2').map((x) => x.id), ['1', '2', '3'])
  assert.deepEqual(pickRound(list, '4').map((x) => x.id), ['4', '5'])
})

test('a repeated club ends the walk even when the kick-offs are close together', () => {
  const g = (id: string, hour: string, h: string, a: string): RoundGame => ({ id, date: `2026-01-02T${hour}:00Z`, state: 'post', statusText: 'FT', home: { id: h, name: h, short: h, abbr: h, logo: '', score: 1 }, away: { id: a, name: a, short: a, abbr: a, logo: '', score: 0 } })
  const list = [g('1', '10', 'a', 'b'), g('2', '13', 'c', 'd'), g('3', '16', 'a', 'e'), g('4', '19', 'f', 'g')]
  assert.deepEqual(pickRound(list, '1').map((x) => x.id), ['1', '2']) // game 3 repeats "a"; game 4 is beyond it
  assert.deepEqual(pickRound(list, '4').map((x) => x.id), ['2', '3', '4']) // from the other end: 3 and 2 are new clubs, then 1 repeats "a" and stops it
})

test('a gap over 36 hours ends the walk, a gap just under it does not', () => {
  const at = (id: string, hours: number, h: string, a: string): RoundGame => ({ id, date: new Date(Date.UTC(2026, 0, 1) + hours * 3_600_000).toISOString(), state: 'post', statusText: 'FT', home: { id: h, name: h, short: h, abbr: h, logo: '', score: 1 }, away: { id: a, name: a, short: a, abbr: a, logo: '', score: 0 } })
  assert.deepEqual(pickRound([at('1', 0, 'a', 'b'), at('2', 35, 'c', 'd')], '1').map((x) => x.id), ['1', '2'])
  assert.deepEqual(pickRound([at('1', 0, 'a', 'b'), at('2', 37, 'c', 'd')], '1').map((x) => x.id), ['1'])
  // Measured from the game last taken, not from the starting game: a long round can still be followed end to end.
  assert.deepEqual(pickRound([at('1', 0, 'a', 'b'), at('2', 30, 'c', 'd'), at('3', 60, 'e', 'f')], '1').map((x) => x.id), ['1', '2', '3'])
  assert.deepEqual(pickRound([at('1', 0, 'a', 'b'), at('2', 30, 'c', 'd'), at('3', 60, 'e', 'f')], '3').map((x) => x.id), ['1', '2', '3']) // and backwards
})

test('windowDays: seven days, three each side, across a month end', () => {
  assert.deepEqual(windowDays('2026-12-06'), ['20261203', '20261204', '20261205', '20261206', '20261207', '20261208', '20261209'])
  assert.deepEqual(windowDays('2026-12-31'), ['20261228', '20261229', '20261230', '20261231', '20270101', '20270102', '20270103'])
})

test('GET: returns the round, asks ESPN for exactly seven days, and says it is complete', async () => {
  const s = stubBoards()
  try {
    const res = await call(`league=eng.1&event=${DERBY}&date=2026-12-06`)
    assert.equal(res.status, 200)
    assert.match(res.headers.get('cache-control')!, /s-maxage=30/)
    const body = await res.json()
    assert.equal(body.games.length, 10)
    assert.equal(body.complete, true)
    assert.equal(s.calls.length, 7)
    assert.ok(s.calls.every((u) => u.startsWith('https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=')))
  } finally { s.restore() }
})

test('GET: one day failing still answers, but says the list may be short; every day failing is a 502 that is never cached', async () => {
  const s = stubBoards((url) => (/dates=20261207/.test(url) ? new Response('boom', { status: 500 }) : undefined))
  try {
    const res = await call(`league=eng.1&event=${DERBY}&date=2026-12-06`)
    const body = await res.json()
    assert.equal(res.status, 200)
    assert.equal(body.complete, false)
    assert.equal(body.games.length, 10)
  } finally { s.restore() }
  const dead = stubBoards(() => new Response('down', { status: 503 }))
  try {
    const res = await call(`league=eng.1&event=${DERBY}&date=2026-12-06`)
    assert.equal(res.status, 502)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await res.json(), { error: 'unreachable' })
  } finally { dead.restore() }
})

test('GET: an event the scoreboard does not list is a 404, not an empty success', async () => {
  const s = stubBoards()
  try {
    const res = await call('league=eng.1&event=123456&date=2026-12-06')
    assert.equal(res.status, 404)
    assert.equal(res.headers.get('cache-control'), 'no-store')
  } finally { s.restore() }
})

test('GET: parameters that are not plain are refused before any request leaves the server', async () => {
  const s = stubBoards()
  try {
    for (const [field, qs] of [
      ['league', 'league=eng.1/../../x&event=123456&date=2026-12-06'], ['league', 'league=&event=123456&date=2026-12-06'], ['league', 'league=eng.1%0d%0a&event=123456&date=2026-12-06'],
      ['league', 'event=123456&date=2026-12-06'], ['event', 'league=eng.1&event=abc&date=2026-12-06'], ['event', 'league=eng.1&event=1&date=2026-12-06'],
      ['date', 'league=eng.1&event=123456&date=2026-13-45'], ['date', 'league=eng.1&event=123456&date=tomorrow'],
    ] as const) {
      const res = await call(qs)
      assert.equal(res.status, 400, qs)
      assert.equal((await res.json()).detail, field, qs) // refused for the right reason
    }
    assert.equal(s.calls.length, 0)
  } finally { s.restore() }
})
