import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fetchLiveGames, fetchTables } from '../src/lib/espn.ts'
import { applyLiveScores, scoredGames } from '../src/lib/liveTable.ts'
import { buildTitleRace, raceHeadline } from '../src/lib/titleRace.ts'
import type { Match } from '../src/lib/types.ts'

const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
const boards = load('scoreboards-2026-12-05') as Record<string, Record<string, unknown[]>>
const tableJson = load('table-pl-2026-12-05')

function network(day: string) {
  const calls: string[] = []
  const real = globalThis.fetch
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input)
    calls.push(url)
    if (/standings/.test(url)) return new Response(JSON.stringify(tableJson), { status: 200 })
    const m = /soccer\/([^/]+)\/scoreboard(\?|$)/.exec(url)
    return new Response(JSON.stringify({ events: (m && boards[m[1]]?.[day]) ?? [] }), { status: 200 })
  }) as typeof fetch
  return { calls, restore: () => { globalThis.fetch = real } }
}

test('REAL SCOREBOARD of 6 Dec: only the derby is in play; finished games are not live', async () => {
  const n = network('20261206')
  try {
    const live = await fetchLiveGames('eng.1')
    assert.deepEqual(live.map((m) => [m.home.abbr, m.away.abbr, m.state, m.home.score, m.away.score]), [['TOT', 'ARS', 'in', 0, 0]])
    assert.equal(n.calls.length, 1)
    assert.match(n.calls[0], /soccer\/eng\.1\/scoreboard$/) // no date: the current matchday
  } finally { n.restore() }
})

test('a day with nothing in play gives an empty list, not an error', async () => {
  const n = network('20261205') // seven finished games
  try { assert.deepEqual(await fetchLiveGames('eng.1'), []) } finally { n.restore() }
})

test('a live game with no score yet is left out, not counted as 0-0', async () => {
  const real = globalThis.fetch
  const ev = JSON.parse(JSON.stringify(boards['eng.1']['20261206'][2]))
  ev.competitions[0].competitors.forEach((c: any) => { delete c.score })
  globalThis.fetch = (async () => new Response(JSON.stringify({ events: [ev] }), { status: 200 })) as typeof fetch
  try { assert.deepEqual(await fetchLiveGames('eng.1'), []) } finally { globalThis.fetch = real }
})

const side = (id: string, score: number | null) => ({ id, name: id, short: id, abbr: id, logo: '', score })
const game = (id: string, state: Match['state'], h: number | null, a: number | null, hid = id + 'h', aid = id + 'a'): Match =>
  ({ id, league: 'eng.1', date: '2026-12-06T14:00Z', state, statusText: '', home: side(hid, h), away: side(aid, a) })

test('scoredGames: in-play games with scores, once each', () => {
  const out = scoredGames([game('1', 'in', 1, 0), game('2', 'post', 3, 0), game('3', 'pre', null, null), game('4', 'in', null, 2), game('1', 'in', 5, 5)])
  assert.deepEqual(out, [{ homeId: '1h', awayId: '1a', homeScore: 1, awayScore: 0 }]) // the duplicate id is ignored
  assert.deepEqual(scoredGames([]), [])
})

test('END TO END on the real table: the live derby is counted once, and a win by Spurs moves them up', async () => {
  const n = network('20261206')
  try {
    const rows = (await fetchTables('eng.1'))[0].rows
    const live = await fetchLiveGames('eng.1')
    const spursLeading = live.map((m) => ({ ...m, home: { ...m.home, score: 2 } })) // the same game with Spurs 2-0 up
    const out = applyLiveScores(rows, scoredGames(spursLeading))
    const spurs = out.find((r) => r.teamId === '367')!, before = rows.find((r) => r.teamId === '367')!
    assert.equal(spurs.points, before.points + 3)
    assert.equal(spurs.played, before.played + 1)
    assert.ok(spurs.moved > 0 && spurs.playing)
    assert.equal(out.reduce((s, r) => s + r.moved, 0), 0)
  } finally { n.restore() }
})

test('the title race is built from live rows: games played and games left move, and a live City win levels the points', async () => {
  const n = network('20261206')
  try {
    const rows = (await fetchTables('eng.1'))[0].rows
    const official = buildTitleRace(rows, '359')!
    const trailing = applyLiveScores(rows, [{ homeId: '367', awayId: '359', homeScore: 1, awayScore: 0 }])
    const live = buildTitleRace(trailing, '359')!
    assert.equal(live.points, official.points) // Arsenal have not gained or lost points yet...
    assert.equal(live.played, official.played + 1) // ...but they have played one more
    assert.equal(live.remaining, official.remaining - 1)
    const city = (r: typeof official) => r.rivals.find((x) => x.teamId === '382')!
    assert.equal(city(official).behind, 30 - 27) // 3 clear of City in the real table
    assert.ok(raceHeadline(live).length > 0)
    // Spurs 1-0 Arsenal and nothing else changing: Arsenal's gap over City is untouched until City's own game ends.
    assert.equal(city(live).behind, city(official).behind)
    // A City win live (Everton-style) would cut it: 27 + 3 = 30, level.
    const cityWinning = applyLiveScores(rows, [{ homeId: '382', awayId: '337', homeScore: 1, awayScore: 0 }])
    assert.equal(raceHeadline(buildTitleRace(cityWinning, '359')!), 'Level on points with Manchester City')
  } finally { n.restore() }
})
