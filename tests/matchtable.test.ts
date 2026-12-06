import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GET } from '../api/round.ts'
import { describeRoundFailure, fetchRound, parseRound } from '../src/lib/round.ts'
import { fetchMatchTable, liveScores, tableFor } from '../src/lib/matchTable.ts'
import { applyLiveScores } from '../src/lib/liveTable.ts'
import { fetchTables } from '../src/lib/espn.ts'
import type { Match, RoundGame } from '../src/lib/types.ts'

const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
const boards = load('scoreboards-2026-12-05') as Record<string, Record<string, unknown[]>>
const tableJson = load('table-pl-2026-12-05')
const DERBY = '401879209'

const side = (id: string, short: string, score: number | null) => ({ id, name: short, short, abbr: short.slice(0, 3).toUpperCase(), logo: '', score })
const derby = (state: Match['state'], h: number | null, a: number | null): Match => ({
  id: DERBY, league: 'eng.1', date: '2026-12-06T16:30Z', state, statusText: '', home: side('367', 'Spurs', h), away: side('359', 'Arsenal', a),
})

/** One stand-in for the whole network: ESPN scoreboards and standings behind a fake host, and our own /api/round handler. */
function stubNetwork(opts: { standings?: 'ok' | 'down'; round?: 'ok' | 'down' } = {}) {
  const real = globalThis.fetch
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input)
    if (url.startsWith('/api/round')) {
      if (opts.round === 'down') return new Response(JSON.stringify({ error: 'unreachable' }), { status: 502 })
      return GET(new Request(`http://localhost${url}`))
    }
    if (/standings/.test(url)) return opts.standings === 'down' ? new Response('x', { status: 500 }) : new Response(JSON.stringify(tableJson), { status: 200 })
    const m = /soccer\/([^/]+)\/scoreboard\?dates=(\d{8})/.exec(url)
    return new Response(JSON.stringify({ events: (m && boards[m[1]]?.[m[2]]) ?? [] }), { status: 200 })
  }) as typeof fetch
  return () => { globalThis.fetch = real }
}

test('parseRound keeps good games, drops malformed ones, and reads `complete` strictly', () => {
  const g = (id: string, over: object = {}) => ({ id, date: '2026-01-01T00:00Z', state: 'post', statusText: 'FT', home: { id: '1', name: 'A', short: 'A', abbr: 'A', logo: 'https://x/y.png', score: 2 }, away: { id: '2', name: 'B', score: 1 }, ...over })
  const out = parseRound({ games: [g('1'), g('2', { state: 'weird' }), g('3', { home: { id: '' } }), { id: '4' }, null, g('5', { away: { id: '2', score: -3 } })], complete: true })
  assert.deepEqual(out.games.map((x) => x.id), ['1', '5'])
  assert.equal(out.games[0].away.short, 'B') // falls back to the name
  assert.equal(out.games[1].away.score, null) // an impossible score is "no score", not a number
  assert.equal(out.complete, true)
  assert.equal(parseRound({ games: [], complete: 'yes' }).complete, false)
  assert.throws(() => parseRound({}), /unexpected reply/)
  assert.throws(() => parseRound(null), /unexpected reply/)
  assert.equal(parseRound({ games: [g('1', { home: { id: '1', score: 1, logo: 'javascript:alert(1)' } })] }).games[0].home.logo, '')
  // Crests use the dark-theme variant, like every other crest in the app (the standard ones vanish on a dark card).
  const crest = parseRound({ games: [g('1', { home: { id: '1', score: 1, logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/367.png' } })] }).games[0].home.logo
  assert.equal(crest, 'https://a.espncdn.com/i/teamlogos/soccer/500-dark/367.png')
})

test('failure messages say what went wrong', () => {
  assert.equal(describeRoundFailure(502, { error: 'unreachable' }), "the server couldn't reach ESPN")
  assert.match(describeRoundFailure(404, { error: 'no-match' }), /no scoreboard entry/)
  assert.equal(describeRoundFailure(500, null), 'round service answered 500')
})

test('END TO END: client -> handler -> real scoreboards gives the ten games of the derby\'s round', async () => {
  const restore = stubNetwork()
  try {
    const r = await fetchRound(derby('in', 0, 0))
    assert.equal(r.games.length, 10)
    assert.equal(r.complete, true)
    assert.ok(r.games.some((g) => g.id === DERBY && g.state === 'in'))
  } finally { restore() }
})

test('a down round service is an error the page can show', async () => {
  const restore = stubNetwork({ round: 'down' })
  try { await assert.rejects(fetchRound(derby('in', 0, 0)), /couldn't reach ESPN/) } finally { restore() }
})

test('tableFor picks the group that holds either club', () => {
  const rows = (ids: string[]) => ({ name: ids.join(), rows: ids.map((id, i) => ({ rank: i + 1, teamId: id, team: id, abbr: id, logo: '', played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0 })) })
  const tables = [rows(['a', 'b']), rows(['c', 'd'])]
  assert.equal(tableFor(tables, derby('pre', null, null)), null)
  const m = { ...derby('pre', null, null), home: side('d', 'D', null), away: side('zz', 'Z', null) }
  assert.deepEqual(tableFor(tables, m)!.map((r) => r.teamId), ['c', 'd'])
  assert.equal(tableFor([], m), null)
})

test('liveScores: other live games count, finished and upcoming ones do not, and this match uses the fresh score', () => {
  const g = (id: string, state: RoundGame['state'], h: number | null, a: number | null, hid = id + 'h', aid = id + 'a'): RoundGame =>
    ({ id, date: '2026-12-06T14:00Z', state, statusText: '', home: { id: hid, name: '', short: '', abbr: '', logo: '', score: h }, away: { id: aid, name: '', short: '', abbr: '', logo: '', score: a } })
  const round = [g('1', 'in', 2, 1), g('2', 'post', 3, 0), g('3', 'pre', null, null), g(DERBY, 'in', 0, 0, '367', '359'), g('4', 'in', null, null)]
  const out = liveScores(round, derby('in', 1, 0)) // the match detail is newer: 1-0, not the round's 0-0
  assert.deepEqual(out, [
    { homeId: '1h', awayId: '1a', homeScore: 2, awayScore: 1 },
    { homeId: '367', awayId: '359', homeScore: 1, awayScore: 0 },
  ])
  // This match not in play (pre/post): its own score is not added, and a stale "in" copy in the round is not either.
  assert.deepEqual(liveScores(round, derby('post', 0, 3)).map((x) => x.homeId), ['1h'])
  // A failed round still gives this match.
  assert.deepEqual(liveScores(null, derby('in', 2, 2)), [{ homeId: '367', awayId: '359', homeScore: 2, awayScore: 2 }])
  assert.deepEqual(liveScores(null, derby('pre', null, null)), [])
})

test('END TO END: the real round and real table give a live table with the derby counted once', async () => {
  const restore = stubNetwork()
  try {
    const data = await fetchMatchTable(derby('in', 0, 0))
    assert.deepEqual(data.missing, [])
    assert.equal(data.rows!.length, 20)
    const live = applyLiveScores(data.rows!, liveScores(data.round!.games, derby('in', 0, 0)))
    const before = (id: string) => data.rows!.find((r) => r.teamId === id)!
    const after = (id: string) => live.find((r) => r.teamId === id)!
    for (const id of ['359', '367']) assert.equal(after(id).played, before(id).played + 1, id) // once, not twice
    assert.equal(live.filter((r) => r.playing).length, 2) // the other nine games are finished
  } finally { restore() }
})

test('partial failures: no table still shows the round; no round still shows the table; both gone is an error', async () => {
  let restore = stubNetwork({ standings: 'down' })
  try {
    const d = await fetchMatchTable(derby('in', 0, 0))
    assert.equal(d.rows, null)
    assert.equal(d.round!.games.length, 10)
    assert.deepEqual(d.missing, ['league table'])
  } finally { restore() }
  restore = stubNetwork({ round: 'down' })
  try {
    const d = await fetchMatchTable(derby('in', 0, 0))
    assert.equal(d.rows!.length, 20)
    assert.equal(d.round, null)
    assert.match(d.missing[0], /other games this round \(.*reach ESPN/)
  } finally { restore() }
  restore = stubNetwork({ standings: 'down', round: 'down' })
  try { await assert.rejects(fetchMatchTable(derby('in', 0, 0))) } finally { restore() }
})

test('the table is the same one fetchTables returns (no second parser)', async () => {
  const restore = stubNetwork()
  try {
    const direct = (await fetchTables('eng.1'))[0].rows
    assert.deepEqual((await fetchMatchTable(derby('pre', null, null))).rows, direct)
  } finally { restore() }
})
