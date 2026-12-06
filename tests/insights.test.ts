import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fetchTables, fetchTeamMatches, teamCompetitions, toPreview } from '../src/lib/espn.ts'
import { buildInsights, gamesBefore, run, teamFacts } from '../src/lib/insights.ts'
import type { H2HGame, Match, TableRow } from '../src/lib/types.ts'

// Real ESPN data captured 5 Dec 2026, while Spurs v Arsenal was live at 0-0 (tests/fixtures).
const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
const schedules = load('schedules-arsenal-spurs-2026-12-05').schedules
const tableJson = load('table-pl-2026-12-05')
const ARS = '359'
const TOT = '367'

async function withFetch<T>(run: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input)
    if (/\/standings/.test(url)) return new Response(JSON.stringify(tableJson), { status: 200 })
    const m = /\/soccer\/([^/]+)\/teams\/(\d+)\/schedule(\?fixture=true)?/.exec(url)
    const s = m && schedules[m[2]]?.[m[1]]
    if (!s) return new Response('{}', { status: 404 })
    return new Response(JSON.stringify({ events: m[3] ? s.next : s.past }), { status: 200 })
  }) as typeof fetch
  try { return await run() } finally { globalThis.fetch = real }
}

const world = await withFetch(async () => ({
  ars: await fetchTeamMatches(ARS, teamCompetitions('eng.1')),
  tot: await fetchTeamMatches(TOT, teamCompetitions('eng.1')),
  table: (await fetchTables('eng.1'))[0].rows,
}))
const derby = world.ars.find((m) => m.home.id === TOT && m.away.id === ARS && m.league === 'eng.1' && m.state !== 'post')!
const meetings = toPreview(load('summary-pre-spurs'), TOT, ARS).meetings
const build = (over: Partial<Parameters<typeof buildInsights>[0]> = {}) =>
  buildInsights({ match: derby, homeMatches: world.tot, awayMatches: world.ars, meetings, table: world.table, ...over })
const texts = (list: { text: string }[]) => list.map((i) => i.text)

test('fixture sanity: the derby is in the data, with 13 finished league games each', () => {
  assert.ok(derby)
  assert.equal(world.ars.filter((m) => m.league === 'eng.1' && m.state === 'post').length, 13)
  assert.equal(world.tot.filter((m) => m.league === 'eng.1' && m.state === 'post').length, 13)
})

test('CROSS-CHECK against FotMob\'s insight box for this match (independent source)', () => {
  const t = texts(build())
  // FotMob: "Arsenal are unbeaten in 13 matches in all competitions but have drawn their last four"
  assert.ok(t.includes('Arsenal are unbeaten in 13 matches in all competitions'), t.join(' | '))
  assert.ok(t.includes('Arsenal have drawn their last 4 matches'))
  // FotMob: "Arsenal have scored in each of their last 13 matches"
  assert.ok(t.includes('Arsenal have scored in each of their last 13 matches'))
  // FotMob: "Tottenham have conceded just two goals in their last five Premier League matches"
  assert.ok(t.includes('Spurs have conceded just 2 goals in their last 5 matches'))
})

test('head-to-head: friendlies are ignored, so the real run of league wins is found', () => {
  assert.ok(meetings.some((g) => /friendly/i.test(g.competition)), 'fixture should include the July friendly')
  const t = texts(build())
  // ESPN lists 4 league meetings (all Arsenal wins) and a friendly Arsenal lost; FotMob says five league wins (its list is longer).
  assert.ok(t.includes('Arsenal have won their last 4 competitive meetings with Spurs'), t.join(' | '))
})

test('only games before kickoff count, so the live derby cannot feed its own insights', () => {
  const before = gamesBefore(world.ars, ARS, derby.date)
  assert.equal(before.length, 13 + 5 + 2) // league + Champions League + League Cup, all finished
  // The same facts once the game is over: score it and call it finished.
  const finished: Match = { ...derby, state: 'post', home: { ...derby.home, score: 0 }, away: { ...derby.away, score: 3 } }
  const asFinished = buildInsights({ match: finished, homeMatches: world.tot.map((m) => (m.id === derby.id ? finished : m)), awayMatches: world.ars.map((m) => (m.id === derby.id ? finished : m)), meetings, table: world.table })
  assert.deepEqual(texts(asFinished), texts(build()))
})

test('table facts come from the real table: counted straight from the raw standings, ties are not "the best"', () => {
  const raw = tableJson.children[0].standings.entries.map((e: any) => ({ id: e.team.id, ga: e.stats.find((s: any) => s.name === 'pointsAgainst').value, gf: e.stats.find((s: any) => s.name === 'pointsFor').value }))
  const minGa = Math.min(...raw.map((r: any) => r.ga))
  const bestDefence = raw.filter((r: any) => r.ga === minGa)
  const t = texts(build({ homeMatches: null, awayMatches: null, meetings: [] }))
  const said = t.filter((x) => /best defence/.test(x))
  assert.equal(said.length, bestDefence.length === 1 && [ARS, TOT].includes(bestDefence[0].id) ? 1 : 0)
  // A tie at the top is not "the best".
  const rows: TableRow[] = ['a', 'b', 'c'].map((id, i) => ({ rank: i + 1, teamId: id, team: id, abbr: id, logo: '', played: 10, won: 5, drawn: 3, lost: 2, gf: 20, ga: 10 + i, gd: 0, points: 18 }))
  const m = { ...derby, home: { ...derby.home, id: 'a', short: 'A' }, away: { ...derby.away, id: 'b', short: 'B' } }
  const out = buildInsights({ match: m, homeMatches: null, awayMatches: null, meetings: [], table: rows })
  assert.deepEqual(texts(out).filter((x) => /best attack/.test(x)), []) // everyone scored 20
  assert.deepEqual(texts(out).filter((x) => /best defence/.test(x)), ['A have the league\'s best defence: 10 conceded in 10 games'])
})

// ---- synthetic runs, built to sit exactly on each threshold ----
const side = (id: string, short: string, score: number | null) => ({ id, name: short, short, abbr: short.slice(0, 3).toUpperCase(), logo: '', score })
let seq = 0
/** A finished game for club X, `daysAgo` before the match, with the given score for/against. */
const game = (x: string, gf: number, ga: number, home: boolean, daysAgo: number): Match => ({
  id: `g${seq++}`, league: 'eng.1', date: `2026-03-${String(30 - daysAgo).padStart(2, '0')}T15:00Z`, state: 'post', statusText: 'FT',
  home: home ? side(x, 'X', gf) : side('o', 'O', ga), away: home ? side('o', 'O', ga) : side(x, 'X', gf),
})
const target: Match = { id: 'm', league: 'eng.1', date: '2026-03-31T15:00Z', state: 'pre', statusText: '', home: side('x', 'X', null), away: side('y', 'Y', null) }
/** results newest first, e.g. [[1,0],[2,2]] */
const history = (results: [number, number][], homeFlags: boolean[] = []) => results.map(([gf, ga], i) => game('x', gf, ga, homeFlags[i] ?? i % 2 === 0, i + 1))
const only = (matches: Match[]) => buildInsights({ match: target, homeMatches: matches, awayMatches: null, meetings: [], table: null })

/** All of club X's facts for the synthetic history, uncapped. */
const facts = (results: [number, number][], venue: 'home' | 'away' = 'home') => texts(teamFacts('X', 'x', gamesBefore(history(results), 'x', target.date), venue))

test('unbeaten run: 4 is quiet, 5 is said', () => {
  assert.ok(!facts([[1, 0], [1, 1], [2, 0], [1, 1], [0, 1]]).some((t) => /unbeaten/.test(t)))
  assert.ok(facts([[1, 0], [1, 1], [2, 0], [1, 1], [3, 1], [0, 1]]).includes('X are unbeaten in 5 matches in all competitions'))
})

test('a win streak is not repeated as an "unbeaten" streak, but a longer unbeaten run still is', () => {
  const wins = facts([[1, 0], [2, 0], [1, 0], [2, 1], [3, 1], [0, 1]])
  assert.ok(wins.includes('X have won their last 5 matches'))
  assert.ok(!wins.some((t) => /unbeaten in/.test(t)))
  const mixed = facts([[1, 0], [1, 0], [1, 0], [1, 1], [2, 2], [1, 1], [0, 1]])
  assert.ok(mixed.includes('X have won their last 3 matches'))
  assert.ok(mixed.includes('X are unbeaten in 6 matches in all competitions'))
})

test('thresholds: draws 3, winless 4, scoreless 3, clean sheets 3, scored-in-every 5, conceded-in-every 5', () => {
  assert.ok(!facts([[1, 1], [2, 2], [1, 0]]).some((t) => /drawn/.test(t)))
  assert.ok(facts([[1, 1], [2, 2], [0, 0], [1, 0]]).includes('X have drawn their last 3 matches'))
  assert.ok(!facts([[0, 1], [0, 2], [1, 0]]).some((t) => /winless/.test(t)))
  assert.ok(facts([[0, 1], [0, 2], [1, 1], [0, 0], [1, 0]]).includes('X are winless in their last 4 matches'))
  assert.ok(facts([[0, 1], [0, 0], [0, 2], [1, 0]]).includes('X have failed to score in their last 3 matches'))
  assert.ok(!facts([[0, 1], [0, 0], [1, 0]]).some((t) => /failed to score/.test(t)))
  assert.ok(facts([[1, 0], [2, 0], [1, 0], [2, 1]]).every((t) => !/scored in each/.test(t)))
  assert.ok(facts([[1, 0], [2, 0], [1, 0], [2, 1], [1, 1]]).includes('X have scored in each of their last 5 matches'))
  assert.ok(facts([[1, 1], [0, 2], [1, 1], [2, 1], [0, 1]]).includes('X have conceded in each of their last 5 matches'))
  assert.ok(!facts([[1, 1], [0, 2], [1, 1], [2, 1]]).some((t) => /conceded in each/.test(t)))
})

test('shoot-outs and extra time count as draws: the score is level, and "unbeaten" stands', () => {
  const pens = history([[1, 1], [2, 0], [1, 0], [3, 1], [2, 1]])
  pens[0] = { ...pens[0], statusText: 'FT-Pens' }
  assert.ok(texts(teamFacts('X', 'x', gamesBefore(pens, 'x', target.date), 'home')).includes('X are unbeaten in 5 matches in all competitions'))
})

test('a missing score is skipped, never read as 0-0', () => {
  const list = history([[1, 0], [2, 0], [1, 0], [3, 1], [2, 1], [4, 0]])
  list[2] = { ...list[2], home: { ...list[2].home, score: null } } // one game with no score
  assert.equal(gamesBefore(list, 'x', target.date).length, 5)
})

test('a 2-goal cap: "conceded just N" needs five games and at most two goals, and yields to a clean-sheet run', () => {
  assert.deepEqual(texts(only(history([[1, 1], [0, 0], [1, 0]]))), []) // only three games
  const few = texts(only(history([[0, 1], [1, 0], [1, 1], [2, 0], [1, 0]])))
  assert.ok(few.includes('X have conceded just 2 goals in their last 5 matches'), few.join('|'))
  const all = texts(only(history([[1, 0], [1, 0], [1, 0], [1, 0], [1, 0]])))
  assert.ok(!all.some((t) => /conceded just/.test(t))) // five clean sheets already says it better
  assert.ok(all.includes('X have kept a clean sheet in their last 5 matches'))
})

test('the venue run counts only games at the ground in question', () => {
  // Home games (even index) all won; away games lost. Overall form is mixed, home form is not.
  const homeFlags = [true, false, true, false, true, false, true, false, true, false]
  const res: [number, number][] = [[2, 0], [0, 1], [3, 0], [0, 2], [1, 0], [0, 1], [2, 1], [0, 3], [1, 0], [0, 1]]
  const t = texts(only(history(res, homeFlags)))
  assert.ok(t.includes('X are unbeaten in their last 5 home matches'), t.join('|'))
  // Swap the ground: the same club travelling is on a losing run, not an unbeaten one.
  const away = texts(buildInsights({ match: { ...target, home: side('z', 'Z', null), away: side('x', 'X', null) }, homeMatches: null, awayMatches: history(res, homeFlags), meetings: [], table: null }))
  assert.ok(!away.some((x) => /unbeaten in their last 5 away/.test(x)))
  assert.ok(away.includes('X are winless in their last 5 away matches'), away.join('|'))
})

test('a club whose results failed to load adds nothing, and the other club still reports', () => {
  const t = texts(buildInsights({ match: derby, homeMatches: null, awayMatches: world.ars, meetings: [], table: null }))
  assert.ok(t.length > 0 && t.every((x) => x.startsWith('Arsenal')))
  assert.deepEqual(buildInsights({ match: derby, homeMatches: null, awayMatches: null, meetings: [], table: null }), [])
})

test('caps: three per club, eight overall, most notable first', () => {
  const bigRun = history(Array.from({ length: 30 }, () => [1, 0] as [number, number]), Array.from({ length: 30 }, (_, i) => i % 2 === 0))
  const out = buildInsights({ match: target, homeMatches: bigRun, awayMatches: bigRun.map((m) => ({ ...m, home: { ...m.home, id: m.home.id === 'x' ? 'y' : m.home.id }, away: { ...m.away, id: m.away.id === 'x' ? 'y' : m.away.id } })), meetings: [], table: null })
  assert.ok(out.length <= 8)
  assert.ok(out.filter((i) => i.teamId === 'x').length <= 3)
  assert.ok(out.filter((i) => i.teamId === 'y').length <= 3)
  for (let i = 1; i < out.length; i++) assert.ok(out[i - 1].weight >= out[i].weight)
})

const meeting = (home: string, hs: number, away: string, as: number, competition = '2025-26 English Premier League'): H2HGame =>
  ({ id: `${home}${away}${hs}${as}`, date: '2026-01-01', competition, home: { abbr: home, score: hs }, away: { abbr: away, score: as }, arsenalResult: null })

test('head-to-head: both directions, from each club\'s own point of view', () => {
  const m = { ...target, home: side('x', 'X', null), away: side('y', 'Y', null) }
  m.home.abbr = 'XXX'
  m.away.abbr = 'YYY'
  const meets = [meeting('YYY', 0, 'XXX', 2), meeting('XXX', 3, 'YYY', 1), meeting('YYY', 0, 'XXX', 1), meeting('XXX', 1, 'YYY', 1)]
  const t = texts(buildInsights({ match: m, homeMatches: null, awayMatches: null, meetings: meets, table: null }))
  assert.deepEqual(t, ['X have won their last 3 competitive meetings with Y'])
  // Two wins is not a trend.
  assert.deepEqual(texts(buildInsights({ match: m, homeMatches: null, awayMatches: null, meetings: meets.slice(0, 2), table: null })), [])
  // Unfinished games do not break or extend a run.
  const withPending = [{ ...meeting('XXX', 0, 'YYY', 0), home: { abbr: 'XXX', score: null }, away: { abbr: 'YYY', score: null } }, ...meets]
  assert.deepEqual(texts(buildInsights({ match: m, homeMatches: null, awayMatches: null, meetings: withPending, table: null })), t)
})

test('run() counts from the newest game and stops at the first miss', () => {
  const g = (gf: number, ga: number) => ({ gf, ga, home: true })
  assert.equal(run([g(1, 0), g(2, 0), g(0, 0), g(3, 0)], (x) => x.gf > x.ga), 2)
  assert.equal(run([], () => true), 0)
})
