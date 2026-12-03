import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toBroadcasts, toOdds } from '../src/lib/espn.ts'

// Trimmed real ESPN payloads, 3 Dec 2026 (Spurs v Arsenal). Affiliate bet-slip links were stripped.
const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
const spurs = load('summary-odds-broadcasts-spurs')
const schedule: { lg: string; shortName: string; broadcasts: unknown }[] = load('schedule-broadcasts')

test('broadcasts: summary feed gives full outlet names', () => {
  assert.deepEqual(toBroadcasts(spurs.broadcasts), [
    { name: 'NBC', stream: false },
    { name: 'Telemundo', stream: false },
  ])
})

test('broadcasts: the schedule feed abbreviates ("Tele") and we spell it out; streaming-only is flagged', () => {
  const league = schedule.find((s) => s.lg === 'eng.1')!
  assert.deepEqual(toBroadcasts(league.broadcasts).map((b) => b.name), ['NBC', 'Telemundo'])
  const ucl = schedule.find((s) => s.lg === 'uefa.champions')!
  assert.deepEqual(toBroadcasts(ucl.broadcasts), [{ name: 'Paramount+', stream: true }])
})

test('broadcasts: dedupes, puts TV before streaming, and tolerates junk', () => {
  const raw = [
    { type: { shortName: 'STREAMING' }, media: { shortName: 'Peacock' } },
    { type: { shortName: 'TV' }, media: { shortName: 'NBC' } },
    { type: { shortName: 'TV' }, media: { shortName: 'NBC' } },
    { media: {} }, null,
  ]
  assert.deepEqual(toBroadcasts(raw).map((b) => b.name), ['NBC', 'Peacock'])
  assert.deepEqual(toBroadcasts(undefined), [])
  assert.deepEqual(toBroadcasts('nope'), [])
})

test('odds: real Spurs v Arsenal prices, shown in each bookmaker\'s own format', () => {
  const odds = toOdds(spurs)!
  assert.deepEqual(odds.lines, [
    { provider: 'DraftKings', home: '+275', draw: '+250', away: '+100' },
    { provider: 'Bet 365', home: '11/4', draw: '12/5', away: '19/20' },
  ])
  assert.deepEqual(odds.total, { line: 2.5, over: '-115', under: '-110', provider: 'DraftKings' })
})

test('odds: implied chances have the margin removed and total exactly 100', () => {
  // Worked by hand from DraftKings: +275 -> 26.67%, +250 -> 28.57%, +100 -> 50.00%; sum 105.24%.
  // Rescaled: 25.3%, 27.1%, 47.5% -> 25 / 27 / 48.
  const { chances } = toOdds(spurs)!
  assert.deepEqual(chances, { home: 25, draw: 27, away: 48 })
  assert.equal(chances.home + chances.draw + chances.away, 100)
})

test('odds: negative American prices (favourites) convert correctly', () => {
  const odds = toOdds({ odds: [{ provider: { name: 'X' },
    homeTeamOdds: { moneyLine: -200 }, drawOdds: { moneyLine: 300 }, awayTeamOdds: { moneyLine: 600 } }] })!
  assert.equal(odds.lines[0].home, '-200')
  // -200 -> 66.67%, +300 -> 25%, +600 -> 14.29%; sum 105.95% -> 63 / 24 / 13.
  assert.deepEqual(odds.chances, { home: 63, draw: 24, away: 13 })
})

test('odds: an incomplete market or missing data yields null, never skewed chances', () => {
  assert.equal(toOdds({}), null)
  assert.equal(toOdds({ odds: [] }), null)
  assert.equal(toOdds({ odds: [{ provider: { name: 'X' }, homeTeamOdds: { moneyLine: 100 }, awayTeamOdds: { moneyLine: 200 } }] }), null) // no draw leg
  assert.equal(toOdds({ odds: [{ homeTeamOdds: { moneyLine: 100 }, drawOdds: { moneyLine: 200 }, awayTeamOdds: { moneyLine: 300 } }] }), null) // no provider
  assert.equal(toOdds({ odds: [{ provider: { name: 'X' }, homeTeamOdds: { odds: { summary: '1/1', value: 1 } }, drawOdds: { summary: '1/1', value: 1 }, awayTeamOdds: { odds: { summary: '1/1', value: 1 } } }] }), null) // decimal 1.0 is not a price
})

test('odds: betting links in the payload are never carried through', () => {
  const dirty = JSON.parse(JSON.stringify(spurs))
  dirty.odds[0].moneyline = { home: { close: { link: { href: 'https://sportsbook.example/bet' } } } }
  assert.ok(!JSON.stringify(toOdds(dirty)).includes('sportsbook'))
})
