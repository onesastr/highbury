import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { clubAliases, newsForMatch } from '../src/lib/matchNews.ts'
import type { NewsItem } from '../src/lib/news.ts'
import type { Match } from '../src/lib/types.ts'

const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
// Real items from all six feeds, captured at 17:20 UTC on 6 Dec 2026, during Spurs v Arsenal.
const captured = load('news-2026-12-06') as { capturedAt: number; items: NewsItem[] }
const NOW = captured.capturedAt
const espnClubs = load('espn-pl-teams-2026-12-05') as { displayName: string; shortDisplayName: string }[]

const side = (id: string, name: string, short: string) => ({ id, name, short, abbr: '', logo: '', score: null })
const derby: Match = { id: '1', league: 'eng.1', date: '2026-12-06T16:30Z', state: 'in', statusText: '', home: side('367', 'Tottenham Hotspur', 'Spurs'), away: side('359', 'Arsenal', 'Arsenal') }
const titles = (xs: NewsItem[]) => xs.map((n) => n.title)

test('REAL FEEDS: the derby gets five stories, all naming Spurs/Tottenham in the headline, within the window', () => {
  const out = newsForMatch(captured.items, derby, NOW)
  assert.equal(out.length, 5)
  const kickoff = Date.parse(derby.date)
  for (const n of out) {
    assert.match(n.title, /\b(spurs|tottenham)\b/i)
    assert.ok(n.published >= kickoff - 7 * 86_400_000 && n.published <= kickoff + 2 * 86_400_000 && n.published <= NOW)
  }
})

test('CROSS-CHECK with a plain regex over the same real headlines: nothing it returns is outside the independent set', () => {
  const kickoff = Date.parse(derby.date)
  const independent = captured.items.filter((n) => /\b(spurs|tottenham)\b/i.test(n.title) && n.published >= kickoff - 7 * 86_400_000 && n.published <= kickoff + 2 * 86_400_000 && n.published <= NOW)
  assert.ok(independent.length > 5, 'fixture should have more candidates than the cap')
  const out = newsForMatch(captured.items, derby, NOW)
  assert.ok(out.every((n) => independent.some((i) => i.id === n.id)))
  // The obvious ones ("X v Y", both clubs named) all rank equally, so the cap keeps the newest and drops the oldest.
  const obvious = independent.filter((n) => /\b(tottenham|arsenal)\b.*\bvs?\b.*\b(tottenham|arsenal)\b/i.test(n.title))
  assert.ok(obvious.length >= 3)
  const kept = obvious.filter((n) => out.some((o) => o.id === n.id))
  const dropped = obvious.filter((n) => !kept.includes(n))
  assert.ok(kept.length >= 3)
  for (const d of dropped) for (const k of kept) assert.ok(d.published <= k.published, `"${d.title}" was dropped but is newer than kept "${k.title}"`)
})

test('ranking: stories that are about the fixture come before a roundup that merely names the club', () => {
  const roundup = captured.items.find((n) => /958-page Man City document/.test(n.title))!
  assert.ok(roundup, 'fixture should contain the roundup')
  assert.match(roundup.title, /Spurs/)
  const all = newsForMatch(captured.items, derby, NOW)
  assert.ok(!all.some((n) => n.id === roundup.id), 'the roundup should not make the top five')
  // But with only the roundup and one real story available, the real story goes first.
  const real = captured.items.find((n) => /Tottenham v Arsenal Preview/.test(n.title))!
  assert.deepEqual(newsForMatch([roundup, real], derby, NOW).map((n) => n.id), [real.id, roundup.id])
})

const item = (title: string, publishedOffsetMs: number, id = title): NewsItem => ({
  id, title, summary: '', url: 'https://x/y', source: 'S', group: 'press', published: Date.parse(derby.date) + publishedOffsetMs, topic: 'general', kind: 'article',
})
const DAY = 86_400_000

test('window: up to seven days before kickoff and two days after; nothing from the future', () => {
  const items = [item('Spurs a', -8 * DAY), item('Spurs b', -6 * DAY), item('Spurs c', 0), item('Spurs d', 1.9 * DAY), item('Spurs e', 2.1 * DAY)]
  assert.deepEqual(titles(newsForMatch(items, derby, Date.parse(derby.date) + 10 * DAY)).sort(), ['Spurs b', 'Spurs c', 'Spurs d'])
  // "Now" is before some of them: a story timestamped ahead of the clock is dropped.
  assert.deepEqual(titles(newsForMatch(items, derby, Date.parse(derby.date) - DAY)), ['Spurs b'])
})

test('the opponent must be in the headline; a summary alone does not count', () => {
  const sneaky = { ...item('Arsenal injury update', 0), summary: 'Ahead of the trip to Tottenham on Sunday' }
  assert.deepEqual(newsForMatch([sneaky], derby, NOW), [])
})

test('whole words only, accents ignored, case ignored', () => {
  const items = [item('Responses to the Spursy collapse', 0, 'a'), item('SPURS fans react', 0, 'b'), item('Tottenhám news', 0, 'c')]
  assert.deepEqual(newsForMatch(items, derby, NOW + 99 * DAY).map((n) => n.id).sort(), ['b', 'c'])
})

test('a match without Arsenal in it gets no Arsenal news', () => {
  const cityChelsea: Match = { ...derby, home: side('382', 'Manchester City', 'Man City'), away: side('363', 'Chelsea', 'Chelsea') }
  assert.deepEqual(newsForMatch([item('Man City v Chelsea preview', 0)], cityChelsea, NOW), [])
  assert.deepEqual(newsForMatch(captured.items, { ...derby, date: 'not a date' }, NOW), [])
})

test('works whichever side Arsenal are on', () => {
  const home: Match = { ...derby, home: side('359', 'Arsenal', 'Arsenal'), away: side('382', 'Manchester City', 'Man City') }
  const out = newsForMatch([item('Arsenal v Man City: team news', 0, 'a'), item('Man Utd v Arsenal', 0, 'b'), item('Manchester City boss on title race', 0, 'c')], home, NOW + 9 * DAY)
  assert.deepEqual(out.map((n) => n.id), ['a', 'c'])
})

test('aliases: every real Premier League club has a usable name, and none is a generic word', () => {
  const banned = new Set(['city', 'united', 'town', 'manchester', 'forest', 'albion', 'hotspur', 'wanderers'])
  for (const c of espnClubs) {
    const aliases = clubAliases(c.displayName, c.shortDisplayName)
    assert.ok(aliases.length > 0, c.displayName)
    for (const a of aliases) assert.ok(a.length >= 4 && !banned.has(a.toLowerCase()), `${c.displayName}: "${a}"`)
  }
  assert.deepEqual(clubAliases('Tottenham Hotspur', 'Spurs').sort(), ['Spurs', 'Tottenham', 'Tottenham Hotspur'])
  assert.ok(clubAliases('Manchester City', 'Man City').includes('Man City'))
  assert.ok(!clubAliases('Manchester City', 'Man City').includes('Manchester')) // would also match United
  assert.ok(clubAliases('Newcastle United', 'Newcastle').includes('Newcastle'))
  assert.ok(clubAliases('Brighton & Hove Albion', 'Brighton').includes('Brighton'))
  assert.ok(clubAliases('AFC Bournemouth', 'Bournemouth').includes('Bournemouth'))
})

test('a Man City headline does not turn up for a Man United fixture', () => {
  const united: Match = { ...derby, home: side('360', 'Manchester United', 'Man Utd'), away: side('359', 'Arsenal', 'Arsenal') }
  const out = newsForMatch([item('Man City sign winger', 0, 'a'), item('Man Utd v Arsenal preview', 0, 'b'), item('Manchester derby chaos', 0, 'c')], united, NOW + 9 * DAY)
  assert.deepEqual(out.map((n) => n.id), ['b'])
})
