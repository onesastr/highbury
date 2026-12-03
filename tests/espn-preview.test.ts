import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toForm, toMeetings } from '../src/lib/espn.ts'

// Trimmed copies of real ESPN summary payloads captured Dec 2026 (see tests/fixtures).
const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
const spurs = load('summary-pre-spurs')
const brentford = load('summary-post-brentford')

test('form: picks each team by id and keeps oldest-first order', () => {
  const ars = toForm(spurs, '359')
  assert.deepEqual(ars.map((g) => g.result), ['W', 'D', 'D', 'D', 'D'])
  assert.equal(ars.at(-1)?.opponent, 'BRE')
  assert.ok(ars[0].date < ars.at(-1)!.date)
  const tot = toForm(spurs, '367')
  assert.deepEqual(tot.map((g) => g.result), ['W', 'W', 'L', 'W', 'W'])
})

test('form: goals are from the team\'s own point of view (away flip)', () => {
  // Arsenal won 2-1 at Southampton: ESPN reports home=1, away=2 with atVs '@'.
  const first = toForm(brentford, '359')[0]
  assert.equal(first.away, true)
  assert.deepEqual([first.goalsFor, first.goalsAgainst], [2, 1])
  // And a home game: Arsenal 1-0 Hull.
  const home = toForm(brentford, '359')[1]
  assert.equal(home.away, false)
  assert.deepEqual([home.goalsFor, home.goalsAgainst], [1, 0])
})

test('form: unknown team and malformed rows yield nothing instead of garbage', () => {
  assert.deepEqual(toForm(spurs, '999'), [])
  assert.deepEqual(toForm({}, '359'), [])
  const bad = { lastFiveGames: [{ team: { id: '359' }, events: [{ id: '1', gameResult: 'X', atVs: 'vs', homeTeamScore: '1', awayTeamScore: '0' }] }] }
  assert.deepEqual(toForm(bad, '359'), [])
})

test('meetings: newest first, Arsenal result from winner flags', () => {
  const m = toMeetings(spurs)
  assert.equal(m.length, 5)
  assert.deepEqual(m.map((g) => g.arsenalResult), ['W', 'W', 'L', 'W', 'W'])
  assert.ok(m[0].date > m[4].date)
  assert.deepEqual([m[0].home.abbr, m[0].home.score, m[0].away.abbr, m[0].away.score], ['TOT', 1, 'ARS', 4])
  assert.deepEqual(toMeetings(brentford).map((g) => g.arsenalResult), ['D', 'W', 'D', 'W', 'W'])
})

test('meetings: SYNTHETIC cup tie level on goals but won on penalties is not a draw', () => {
  const ev = (arsWinner: boolean) => ({
    seasonseries: [{ type: 'head-to-head', events: [{
      id: '1', date: '2026-01-10T12:00Z', statusType: { state: 'post' },
      competitors: [
        { homeAway: 'home', winner: !arsWinner, score: '1', team: { id: '1', abbreviation: 'XXX' } },
        { homeAway: 'away', winner: arsWinner, score: '1', team: { id: '359', abbreviation: 'ARS' } },
      ],
    }] }],
  })
  assert.equal(toMeetings(ev(true))[0].arsenalResult, 'W')
  assert.equal(toMeetings(ev(false))[0].arsenalResult, 'L')
})

test('meetings: unfinished or missing data is null/empty', () => {
  assert.deepEqual(toMeetings({}), [])
  const live = { seasonseries: [{ type: 'head-to-head', events: [{ id: '1', date: 'd', statusType: { state: 'in' }, competitors: [
    { homeAway: 'home', score: '0', team: { id: '359', abbreviation: 'ARS' } }, { homeAway: 'away', score: '0', team: { id: '2', abbreviation: 'YYY' } }] }] }] }
  assert.equal(toMeetings(live)[0].arsenalResult, null)
})
