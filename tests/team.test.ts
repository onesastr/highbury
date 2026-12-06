import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fetchTeamMatches, fetchTeamPage, teamCompetitions, toTeamInfo, competitionName, competitionShort } from '../src/lib/espn.ts'
import { splitMatches, summariseSeason } from '../src/lib/teamStats.ts'
import type { Match } from '../src/lib/types.ts'

// Real Manchester City schedules + standings row, trimmed, 3 Dec 2026 (tests/fixtures).
const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
const city = load('team-mancity-2026-12-03')
const CITY = '382'

/** Serve the saved schedules for any /teams/382/schedule request; everything else is a 404 unless a route is given. */
function stubFetch(extra: (url: string) => Response | undefined = () => undefined) {
  return (async (input: unknown) => {
    const url = String(input)
    const special = extra(url)
    if (special) return special
    const m = /\/soccer\/([^/]+)\/teams\/382\/schedule(\?fixture=true)?/.exec(url)
    if (m) {
      const s = city.schedules[m[1]]
      if (!s) return new Response('{}', { status: 404 })
      return new Response(JSON.stringify({ events: m[2] ? s.next : s.past }), { status: 200 })
    }
    return new Response('nope', { status: 404 })
  }) as typeof fetch
}

async function withFetch<T>(impl: typeof fetch, run: () => Promise<T>) {
  const real = globalThis.fetch
  globalThis.fetch = impl
  try { return await run() } finally { globalThis.fetch = real }
}

const allMatches = () => withFetch(stubFetch(), () => fetchTeamMatches(CITY, teamCompetitions('eng.1')))

test('team matches: every competition is merged, deduped and sorted soonest first', async () => {
  const matches = await allMatches()
  assert.equal(matches.length, 13 + 25 + 5 + 3 + 2 + 1)
  assert.equal(new Set(matches.map((m) => m.id)).size, matches.length)
  assert.deepEqual(matches.map((m) => m.date), [...matches.map((m) => m.date)].sort())
  assert.deepEqual([...new Set(matches.map((m) => m.league))].sort(), ['eng.1', 'eng.league_cup', 'uefa.champions'])
})

test('season record derived from results EQUALS ESPN\'s own league table row (cross-check)', async () => {
  const season = summariseSeason(await allMatches(), CITY, 'eng.1')
  const t = city.standing
  assert.deepEqual(
    [season.overall.played, season.overall.won, season.overall.drawn, season.overall.lost, season.overall.gf, season.overall.ga],
    [t.gamesPlayed, t.wins, t.ties, t.losses, t.pointsFor, t.pointsAgainst],
  )
  assert.equal(season.overall.won * 3 + season.overall.drawn, t.points)
})

test('home and away splits add up to the overall record, and goals reconcile', async () => {
  const s = summariseSeason(await allMatches(), CITY, 'eng.1')
  for (const k of ['played', 'won', 'drawn', 'lost', 'gf', 'ga'] as const) assert.equal(s.home[k] + s.away[k], s.overall[k], k)
  assert.ok(s.home.played > 0 && s.away.played > 0)
  assert.ok(s.cleanSheets >= 0 && s.cleanSheets <= s.overall.played)
})

test('form: last five finished games across ALL competitions, oldest first', async () => {
  const matches = await allMatches()
  const s = summariseSeason(matches, CITY, 'eng.1')
  assert.equal(s.form.length, 5)
  const finished = matches.filter((m) => m.state === 'post').sort((a, b) => a.date.localeCompare(b.date)).slice(-5)
  const expected = finished.map((m) => {
    const home = m.home.id === CITY
    const gf = (home ? m.home.score : m.away.score)!, ga = (home ? m.away.score : m.home.score)!
    return gf > ga ? 'W' : gf < ga ? 'L' : 'D'
  })
  assert.deepEqual(s.form, expected)
  // The Champions League and League Cup count toward form but NOT the league record.
  assert.ok(matches.some((m) => m.state === 'post' && m.league !== 'eng.1'))
})

test('a league-only filter ignores cup games in the record', () => {
  const mk = (league: string, hs: number, as: number): Match => ({
    id: league + hs, league, date: `2026-01-0${hs + 1}`, state: 'post', statusText: 'FT',
    home: { id: CITY, name: '', short: '', abbr: '', logo: '', score: hs }, away: { id: '9', name: '', short: '', abbr: '', logo: '', score: as },
  })
  const s = summariseSeason([mk('eng.1', 2, 0), mk('eng.league_cup', 0, 5)], CITY, 'eng.1')
  assert.deepEqual([s.overall.played, s.overall.won, s.overall.lost, s.overall.gf], [1, 1, 0, 2])
  assert.equal(s.form.length, 2) // form still sees the cup game
})

test('SYNTHETIC: a shoot-out is left out of form, because the score alone would call it a draw', () => {
  const g = (id: string, date: string, status: string, hs: number, as: number): Match => ({
    id, league: 'eng.league_cup', date, state: 'post', statusText: status,
    home: { id: CITY, name: '', short: '', abbr: '', logo: '', score: hs }, away: { id: '9', name: '', short: '', abbr: '', logo: '', score: as },
  })
  const s = summariseSeason([g('a', '2026-01-01', 'FT', 1, 0), g('b', '2026-01-02', 'FT-Pens', 1, 1)], CITY, 'eng.1')
  assert.deepEqual(s.form, ['W'])
})

test('matches with a missing score are skipped, not counted as 0-0', () => {
  const m: Match = { id: '1', league: 'eng.1', date: '2026-01-01', state: 'post', statusText: 'FT',
    home: { id: CITY, name: '', short: '', abbr: '', logo: '', score: null }, away: { id: '9', name: '', short: '', abbr: '', logo: '', score: 1 } }
  assert.equal(summariseSeason([m], CITY, 'eng.1').overall.played, 0)
})

test('splitMatches: fixtures soonest first, results latest first', async () => {
  const { fixtures, results } = splitMatches(await allMatches())
  assert.ok(fixtures.every((m) => m.state !== 'post') && results.every((m) => m.state === 'post'))
  assert.ok(fixtures[0].date <= fixtures[1].date)
  assert.ok(results[0].date >= results[1].date)
  assert.equal(fixtures.length + results.length, 49)
})

test('team info: name, league slug and standing summary; junk gives null', () => {
  const info = toTeamInfo({ team: city.info })!
  assert.deepEqual([info.id, info.name, info.league, info.standingSummary], ['382', 'Manchester City', 'eng.1', '2nd in English Premier League'])
  assert.equal(toTeamInfo({}), null)
  assert.equal(toTeamInfo({ team: { id: '1' } }), null)
})

test('which competitions we ask about: English clubs also get the English cups, others do not', () => {
  assert.deepEqual(teamCompetitions('eng.1'), ['eng.1', 'uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'eng.league_cup', 'eng.fa'])
  assert.deepEqual(teamCompetitions('esp.1'), ['esp.1', 'uefa.champions', 'uefa.europa', 'uefa.europa.conf'])
  assert.deepEqual(teamCompetitions(''), ['uefa.champions', 'uefa.europa', 'uefa.europa.conf'])
})

test('league labels: known leagues are named, unknown ones fall back to ESPN\'s own label then the slug', () => {
  assert.equal(competitionName('esp.1'), 'La Liga')
  assert.equal(competitionShort('esp.1'), 'LL')
  assert.equal(competitionName('sco.1', 'Scottish Premiership'), 'Scottish Premiership')
  assert.equal(competitionName('sco.1'), 'sco.1')
  assert.equal(competitionName('eng.1', 'ignored'), 'Premier League')
})

// ---- the whole page ----
const infoBody = JSON.stringify({ team: city.info })
const standings = (rows = [{ team: { id: CITY }, stats: Object.entries(city.standing).map(([name, value]) => ({ name, value })) }]) =>
  JSON.stringify({ children: [{ name: 'English Premier League', standings: { entries: rows } }] })

function pageFetch(opts: { table?: boolean; roster?: boolean } = {}) {
  return stubFetch((url) => {
    if (/\/all\/teams\/382$/.test(url)) return new Response(infoBody, { status: 200 })
    if (/standings/.test(url)) return opts.table === false ? new Response('down', { status: 500 }) : new Response(standings(), { status: 200 })
    if (/teams\/382\/roster/.test(url)) return opts.roster === false ? new Response('down', { status: 500 }) : new Response(JSON.stringify(load('roster-arsenal')), { status: 200 })
    return undefined
  })
}

test('team page: assembles info, matches, season, table row and squad', async () => {
  const page = await withFetch(pageFetch(), () => fetchTeamPage(CITY))
  assert.equal(page.info.name, 'Manchester City')
  assert.equal(page.matches.length, 49)
  assert.equal(page.standing?.rank, 2)
  assert.equal(page.standing?.points, 26)
  assert.equal(page.season.overall.played, 13)
  assert.ok(page.scorers && page.scorers.length > 0)
  assert.deepEqual(page.missing, [])
})

test('team page: a failed table or roster is reported, and the rest of the page still loads', async () => {
  const page = await withFetch(pageFetch({ table: false, roster: false }), () => fetchTeamPage(CITY))
  assert.equal(page.standing, null)
  assert.equal(page.scorers, null)
  assert.deepEqual(page.missing, ['league table', 'squad stats'])
  assert.equal(page.matches.length, 49)
})

test('team page: an unknown club is "Team not found", not a blank page', async () => {
  await withFetch(stubFetch((url) => (/\/all\/teams\//.test(url) ? new Response('{}', { status: 200 }) : undefined)), async () => {
    await assert.rejects(fetchTeamPage('999999'), /Team not found/)
  })
  await withFetch(stubFetch((url) => (/\/all\/teams\//.test(url) ? new Response('nope', { status: 404 }) : undefined)), async () => {
    await assert.rejects(fetchTeamPage('999999'))
  })
})

test('home and away are the right way round (synthetic asymmetric case)', () => {
  const side = (id: string, score: number) => ({ id, name: '', short: '', abbr: '', logo: '', score })
  const home: Match = { id: 'h', league: 'eng.1', date: '2026-01-01', state: 'post', statusText: 'FT', home: side(CITY, 3), away: side('9', 0) }
  const away: Match = { id: 'a', league: 'eng.1', date: '2026-01-02', state: 'post', statusText: 'FT', home: side('9', 2), away: side(CITY, 1) }
  const s = summariseSeason([home, away], CITY, 'eng.1')
  assert.deepEqual([s.home.won, s.home.lost, s.home.gf, s.home.ga], [1, 0, 3, 0])
  assert.deepEqual([s.away.won, s.away.lost, s.away.gf, s.away.ga], [0, 1, 1, 2])
  assert.equal(s.cleanSheets, 1)
})

test('real data: the home split matches a direct count of City\'s home league games in the raw ESPN events', async () => {
  // The schedule feed sends scores as { value, displayValue }; read it the plain way, independent of the app's parser.
  type Raw = { competitions: { competitors: { homeAway: string; team: { id: string }; score: { value: number } }[] }[] }
  const raw = city.schedules['eng.1'].past as Raw[]
  const homeGames = raw.filter((e) => e.competitions[0].competitors.some((c) => c.homeAway === 'home' && c.team.id === CITY))
  const homeGoals = homeGames.reduce((n, e) => n + e.competitions[0].competitors.find((c) => c.team.id === CITY)!.score.value, 0)
  const s = summariseSeason(await allMatches(), CITY, 'eng.1')
  assert.equal(s.home.played, homeGames.length)
  assert.equal(s.home.gf, homeGoals)
  assert.ok(s.home.played !== s.away.played || s.home.gf !== s.away.gf, 'fixture should distinguish home from away')
})
