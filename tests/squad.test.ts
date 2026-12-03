import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toPlayerDetail, toPlayers } from '../src/lib/espn.ts'
import { attachAvailability, toAvailability } from '../src/lib/fpl.ts'
import { buildTitleRace, raceHeadline } from '../src/lib/titleRace.ts'
import type { TableRow } from '../src/lib/types.ts'

// Trimmed copies of real ESPN / FPL payloads captured 3 Dec 2026 (tests/fixtures).
const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
const players = toPlayers(load('roster-arsenal'))
const byName = (n: string) => players.find((p) => p.name === n)!

test('roster: maps position, jersey, age and PL totals', () => {
  const h = byName('Kai Havertz')
  assert.deepEqual([h.position, h.jersey, h.age, h.dob], ['FWD', '29', 27, '1999-06-11'])
  assert.deepEqual([h.stats?.apps, h.stats?.goals, h.stats?.assists], [13, 4, 1])
  assert.equal(byName('David Raya').position, 'GK')
})

test('roster: keeper-only stats are zeroed for outfield players (ESPN fills them with nonsense)', () => {
  assert.deepEqual([byName('Kai Havertz').stats?.saves, byName('Kai Havertz').stats?.conceded], [0, 0])
  assert.deepEqual([byName('David Raya').stats?.saves, byName('David Raya').stats?.conceded], [27, 10])
})

test('roster: a player with no league record has null stats, not zeros', () => {
  assert.equal(byName('Jack Porter').stats, null)
  assert.equal(byName('Illan Meslier').stats?.apps, 0) // has a record: zero appearances
})

test('roster: unplaceable or unidentified entries are skipped, not half-rendered', () => {
  const out = toPlayers({ athletes: [{ id: '1', displayName: 'X', position: { abbreviation: '?' } }, { displayName: 'No id', position: { abbreviation: 'D' } }, {}] })
  assert.deepEqual(out, [])
  assert.deepEqual(toPlayers({}), [])
})

// ---- availability ----
const avail = toAvailability(load('fpl-arsenal'))

test('availability: only other-than-available Arsenal players, keyed by date of birth', () => {
  assert.equal(avail.get('2001-09-05')?.status, 'injured') // Saka
  assert.match(avail.get('2001-09-05')?.news ?? '', /Expected back 20 Dec/)
  assert.equal(avail.get('2001-09-05')?.chance, 0)
  assert.equal(avail.has('1999-06-11'), false) // Havertz is available
})

test('availability: another club\'s player with the same birth date cannot leak onto Arsenal', () => {
  // The fixture has an Aston Villa decoy born on Saka's birthday with a different news line.
  assert.equal(avail.get('2001-09-05')?.news.includes('Other club'), false)
})

test('availability: attaches to the current roster; players who have left drop out', () => {
  const byPlayer = attachAvailability(players, avail)
  assert.equal(byPlayer.get(byName('Bukayo Saka').id)?.status, 'injured')
  assert.equal(byPlayer.get(byName('Martín Zubimendi').id)?.status, 'injured')
  assert.equal(byPlayer.has(byName('Kai Havertz').id), false)
  // Martinelli (FPL 'u', "Has joined Al Hilal") is not on the ESPN roster: nothing to attach to.
  assert.equal(byPlayer.size, 2)
})

test('availability: the join survives name differences ("Bruno G." vs "Bruno Guimarães")', () => {
  const bruno = byName('Bruno Guimarães')
  const withBruno = new Map(avail).set(bruno.dob, { status: 'doubtful', news: 'Knock', chance: 75, addedAt: '' })
  assert.equal(attachAvailability(players, withBruno).get(bruno.id)?.chance, 75)
})

test('availability: a missing Arsenal team or empty payload yields an empty map', () => {
  assert.equal(toAvailability({}).size, 0)
  assert.equal(toAvailability({ teams: [{ id: 9, name: 'Other' }], elements: [] }).size, 0)
})

// ---- player detail ----
test('detail: club competitions only, with readable names', () => {
  const d = toPlayerDetail(load('overview-havertz'))
  assert.deepEqual(d.competitions.map((c) => c.name), ['Champions League', 'Premier League', 'Carabao Cup'])
  const pl = d.competitions.find((c) => c.name === 'Premier League')!
  assert.deepEqual([pl.starts, pl.goals, pl.assists, pl.yellow, pl.shots], [11, 4, 1, 1, 19])
})

test('detail: recent games are club-only (no Germany games), newest first, with role and contributions', () => {
  const { recent } = toPlayerDetail(load('overview-havertz'))
  assert.deepEqual(recent.map((g) => g.opponent), ['BRE', 'MNC', 'NEW'])
  assert.deepEqual(recent.map((g) => g.role), ['sub', 'started', 'started'])
  assert.deepEqual(recent.map((g) => [g.goals, g.assists]), [[0, 0], [1, 0], [0, 1]])
  assert.equal(recent[0].away, true)
})

test('detail: the same competition has the same name in the season table and the game list', () => {
  const d = toPlayerDetail(load('overview-kepa'))
  const names = new Set(d.competitions.map((c) => c.name))
  for (const g of d.recent) assert.ok(names.has(g.competition), `"${g.competition}" not in ${[...names]}`)
})

test('detail: empty or malformed overview yields empty lists, never a throw', () => {
  assert.deepEqual(toPlayerDetail({}), { competitions: [], recent: [] })
  assert.deepEqual(toPlayerDetail({ gameLog: { events: {}, statistics: [{ names: [], events: [{ eventId: 'x', stats: [] }] }] } }).recent, [])
})

// ---- title race ----
// Real top six on 3 Dec 2026 (tests/fixtures/table-top6): 20 clubs, everyone has played 13.
const top6: TableRow[] = load('table-top6-2026-12-03').map((r: Partial<TableRow>) => ({ abbr: '', logo: '', won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, ...r }))
const full = (n: number): TableRow[] => Array.from({ length: n }, (_, i) => ({ ...top6[0], teamId: `t${i}`, team: `T${i}`, rank: i + 1 }))

test('title race: Arsenal ahead of City and Liverpool (real table)', () => {
  const race = buildTitleRace([...top6, ...full(14).map((r, i) => ({ ...r, rank: 7 + i, points: 10 }))], '359')!
  assert.deepEqual([race.rank, race.points, race.played, race.remaining, race.maxPoints, race.totalGames], [1, 30, 13, 25, 105, 38])
  assert.deepEqual(race.rivals.map((r) => [r.team, r.behind, r.gamesInHand, r.maxPoints]), [['Manchester City', 4, 0, 101], ['Liverpool', 5, 0, 100]])
  assert.equal(raceHeadline(race), '4 points clear of Manchester City')
})

test('title race: games in hand are signed from the rival\'s side', () => {
  const rows = full(20).map((r, i) => ({ ...r, points: 40 - i * 2, played: 20 }))
  rows[1] = { ...rows[1], played: 18 } // second place has two games in hand on first
  const race = buildTitleRace(rows, 't0')!
  assert.equal(race.rivals[0].gamesInHand, 2)
})

test('title race: when not top, the rivals start with the leader and the headline says behind', () => {
  const rows = full(20).map((r, i) => ({ ...r, points: 50 - i * 3, played: 20 }))
  const race = buildTitleRace(rows, 't2')!
  assert.deepEqual(race.rivals.map((r) => r.teamId), ['t0', 't1'])
  assert.equal(race.rivals[0].behind, -6)
  assert.equal(raceHeadline(race), '6 points behind T0')
})

test('title race: level on points, singular wording, and unusable tables', () => {
  const level = full(20).map((r) => ({ ...r, points: 30, played: 13 }))
  assert.equal(raceHeadline(buildTitleRace(level, 't0')!), 'Level on points with T1')
  const one = full(20).map((r, i) => ({ ...r, points: i === 0 ? 31 : 30, played: 13 }))
  assert.equal(raceHeadline(buildTitleRace(one, 't0')!), '1 point clear of T1')
  assert.equal(buildTitleRace([], '359'), null)
  assert.equal(buildTitleRace(top6.slice(0, 2), '359'), null)
  assert.equal(buildTitleRace(full(20), 'nope'), null)
})

// ---- shared squad request ----
import { fetchSquad } from '../src/lib/espn.ts'

test('fetchSquad: one caller cancelling must not poison the shared request (React runs effects twice)', async () => {
  const realFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    calls++
    // A faithful stand-in: honours a signal if (wrongly) given one, otherwise answers after a tick.
    await new Promise((r) => setTimeout(r, 5))
    if (init?.signal?.aborted) throw init.signal.reason
    return new Response(JSON.stringify(load('roster-arsenal')), { status: 200 })
  }) as typeof fetch
  try {
    const first = new AbortController()
    const a = fetchSquad(first.signal)
    first.abort() // the first effect run is cleaned up...
    const b = fetchSquad(new AbortController().signal) // ...and the second run asks again
    await assert.rejects(a)
    assert.equal((await b).length, 7)
    assert.equal(calls, 1, 'second caller should reuse the in-flight request')
  } finally {
    globalThis.fetch = realFetch
  }
})

// ---- leaderboards ----
import { leaderboard } from '../src/lib/leaders.ts'
import type { Player } from '../src/lib/types.ts'

const mk = (name: string, goals: number, apps = 10): Player => ({
  id: name, name, jersey: '', position: 'FWD', age: 20, dob: '', nationality: '',
  stats: { apps, goals, assists: goals, yellow: 0, red: 0, shots: 0, shotsOnTarget: 0, saves: 0, conceded: 0 },
})

test('leaderboard: real assists case (Rice 5, White 3, Calafiori 2, then a five-way tie on 1) keeps the whole tie', () => {
  const real = toPlayers(load('roster-arsenal')) // just 7 players; the full squad case is built below
  assert.equal(leaderboard(real, 'goals').rows[0].name, 'Kai Havertz')
  const squad = [mk('Rice', 5), mk('White', 3), mk('Calafiori', 2), ...['A', 'B', 'C', 'D', 'E'].map((n) => mk(n, 1)), mk('Zero', 0)]
  const { rows, hidden } = leaderboard(squad, 'assists')
  assert.deepEqual(rows.map((p) => p.name), ['Rice', 'White', 'Calafiori', 'A', 'B', 'C', 'D', 'E'])
  assert.equal(hidden, 0)
})

test('leaderboard: a huge tie is capped and the board says how many it left out', () => {
  const squad = [mk('Top', 9), ...Array.from({ length: 12 }, (_, i) => mk(`P${String(i).padStart(2, '0')}`, 1))]
  const { rows, hidden } = leaderboard(squad, 'goals')
  assert.equal(rows.length, 8)
  assert.equal(hidden, 13 - 8)
})

test('leaderboard: no tie at the cutoff means exactly `count` rows; ties break on fewer appearances', () => {
  const squad = [mk('A', 6), mk('B', 5), mk('C', 4), mk('D', 3), mk('E', 2), mk('F', 1)]
  assert.equal(leaderboard(squad, 'goals').rows.length, 5)
  const tie = leaderboard([mk('Slow', 3, 12), mk('Quick', 3, 6)], 'goals').rows.map((p) => p.name)
  assert.deepEqual(tie, ['Quick', 'Slow'])
  assert.deepEqual(leaderboard([], 'goals'), { rows: [], hidden: 0 })
})
