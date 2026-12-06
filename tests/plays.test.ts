import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toPlays } from '../src/lib/espn.ts'
import { filterPlays, periodHeadings, periodLabel, pitchDot } from '../src/lib/plays.ts'
import type { Play } from '../src/lib/types.ts'

// Real ESPN commentary, Brentford (home, 337) v Arsenal (away, 359), trimmed.
const raw = JSON.parse(readFileSync(new URL('./fixtures/commentary-brentford-arsenal.json', import.meta.url), 'utf8'))
const plays = toPlays(raw) // newest first
const HOME = '337'
const AWAY = '359'

test('team ids come from the match header, because commentary rows carry only a team name', () => {
  assert.ok(plays.filter((p) => p.team).every((p) => p.teamId === (p.team === 'Brentford' ? HOME : AWAY)))
  assert.ok(plays.some((p) => p.teamId === HOME) && plays.some((p) => p.teamId === AWAY))
  // a team the header does not list gets no id (so no location is drawn for it) rather than the string "undefined"
  const odd = toPlays({ header: { competitions: [{ competitors: [] }] }, commentary: [{ sequence: 1, play: { type: { type: 'goal' }, team: { displayName: 'Ghost FC' }, fieldPositionX: 90, fieldPositionY: 50 } }] })
  assert.equal(odd[0].teamId, undefined)
  assert.equal(pitchDot(odd[0], HOME), null)
})

test('parses all 97 commentary rows, newest first', () => {
  assert.equal(plays.length, 97)
  assert.equal(plays[0].key, 'c96')
  assert.equal(plays.at(-1)!.key, 'c0')
})

test('only the checked kinds get a pitch location; fouls and cards never do, though fouls carry raw coordinates', () => {
  const rawFouls = raw.commentary.filter((c: any) => c.play?.type?.type === 'foul' && typeof c.play.fieldPositionX === 'number')
  assert.ok(rawFouls.length > 0, 'fixture should contain fouls with coordinates')
  const located = plays.filter((p) => p.at)
  assert.ok(located.length > 20)
  const kinds = new Set(located.map((p) => p.kind))
  for (const k of kinds) assert.ok(['goal', 'shot-on-target', 'shot-off-target', 'shot-blocked', 'shot-hit-woodwork', 'corner-awarded', 'offside'].includes(k), k)
  assert.ok(plays.filter((p) => p.kind === 'foul').every((p) => !p.at))
  assert.ok(plays.filter((p) => p.kind.endsWith('card') || p.kind === 'substitution').every((p) => !p.at))
})

test('both goals are on the pitch, with where they ended up', () => {
  const goals = plays.filter((p) => p.isGoal)
  assert.equal(goals.length, 2)
  for (const g of goals) {
    assert.ok(g.at, g.text)
    assert.equal(g.at!.toX, 100) // a goal ends on the goal line
  }
  assert.deepEqual(goals.map((g) => g.minute), ["88'", "29'"])
})

test('halves: every row has a period, and whistle lines inherit the one before them', () => {
  assert.deepEqual([...new Set(plays.map((p) => p.period).filter((n) => n !== undefined))].sort(), [1, 2])
  const half = plays.find((p) => p.key === 'c36')!      // "Second Half begins" has no period of its own
  const end1 = plays.find((p) => p.key === 'c35')!      // "First Half ends"
  assert.equal(half.period, 1) // inherits from the row before it: the whistle sits at the seam
  assert.equal(end1.period, 1)
  assert.equal(plays.find((p) => p.key === 'c37')!.period, 2)
  assert.equal(plays.find((p) => p.key === 'c0')!.period, undefined) // nothing before it to inherit from
})

test('period labels', () => {
  assert.deepEqual([1, 2, 3, 4, 5, undefined].map(periodLabel), ['First half', 'Second half', 'Extra time', 'Extra time', 'Penalty shootout', ''])
})

test('FLIP CHECK on real data: after rotating the away side, home shots point right and away shots point left', () => {
  const shots = plays.filter((p) => p.kind.startsWith('shot') || p.isGoal)
  assert.ok(shots.some((p) => p.teamId === HOME) && shots.some((p) => p.teamId === AWAY))
  for (const p of shots) {
    const d = pitchDot(p, HOME)!
    assert.ok(d, p.text)
    if (p.teamId === HOME) assert.ok(d.x > 50, `home shot at x=${d.x}`)
    else assert.ok(d.x < 50, `away shot at x=${d.x}`)
  }
})

test('pitchDot: home is left as is, away is rotated 180 degrees, shot end rotates too', () => {
  const mk = (teamId: string): Play => ({ key: 'k', minute: '', text: '', kind: 'shot-on-target', teamId, isGoal: false, isKey: false, at: { x: 80, y: 30, toX: 100, toY: 45 } })
  assert.deepEqual(pitchDot(mk(HOME), HOME), { x: 80, y: 30, toX: 100, toY: 45 })
  assert.deepEqual(pitchDot(mk(AWAY), HOME), { x: 20, y: 70, toX: 0, toY: 55 })
  assert.equal(pitchDot({ ...mk(HOME), at: undefined }, HOME), null)
  assert.equal(pitchDot({ ...mk(HOME), teamId: undefined }, HOME), null) // no team, no way to know which way to face
})

test('bad coordinates are dropped, not drawn off the pitch', () => {
  const row = (extra: object) => ({ commentary: [{ sequence: 1, time: { displayValue: "1'" }, text: 'x', play: { type: { type: 'shot-off-target' }, team: { id: '1', displayName: 'A' }, period: { number: 1 }, ...extra } }] })
  assert.ok(toPlays(row({ fieldPositionX: 50, fieldPositionY: 50 }))[0].at)
  assert.equal(toPlays(row({ fieldPositionX: 120, fieldPositionY: 50 }))[0].at, undefined)
  assert.equal(toPlays(row({ fieldPositionX: -1, fieldPositionY: 50 }))[0].at, undefined)
  assert.equal(toPlays(row({ fieldPositionX: '50', fieldPositionY: 50 }))[0].at, undefined)
  assert.equal(toPlays(row({ fieldPositionX: NaN, fieldPositionY: 50 }))[0].at, undefined)
  assert.equal(toPlays(row({ fieldPositionY: 50 }))[0].at, undefined)
  // a half-given end point is ignored but the start survives
  assert.deepEqual(toPlays(row({ fieldPositionX: 10, fieldPositionY: 20, fieldPosition2X: 90 }))[0].at, { x: 10, y: 20 })
  assert.equal(toPlays({})[0], undefined)
})

test('filters pick exactly the right events (counts from the real match)', () => {
  const count = (f: Parameters<typeof filterPlays>[1]) => filterPlays(plays, f).length
  assert.equal(count('all'), 97)
  assert.equal(count('cards'), 3)
  assert.equal(count('subs'), 9)
  // on target 6 + off target 11 + blocked 10 + woodwork 1 + goals 2, counted from the raw feed
  assert.equal(count('shots'), 30)
})

test('half headings: one at each change, none for the lineup line, and they follow a filter', () => {
  const h = periodHeadings(plays)
  const labelled = h.map((x, i) => [i, x] as const).filter(([, x]) => x)
  assert.deepEqual(labelled.map(([, x]) => x), ['Second half', 'First half'])
  assert.equal(labelled[0][0], 0) // newest play is in the second half
  assert.equal(h.at(-1), null) // c0, the lineup announcement, has no period
  // Filtering to goals only: the 88' goal is second half, the 29' goal is first half
  assert.deepEqual(periodHeadings(plays.filter((p) => p.isGoal)), ['Second half', 'First half'])
  assert.deepEqual(periodHeadings([]), [])
})
