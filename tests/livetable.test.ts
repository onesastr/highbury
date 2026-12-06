import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fetchTables } from '../src/lib/espn.ts'
import { applyLiveScores, ordinal, outcomeRanks } from '../src/lib/liveTable.ts'
import type { TableRow } from '../src/lib/types.ts'

const tableJson = JSON.parse(readFileSync(new URL('./fixtures/table-pl-2026-12-05.json', import.meta.url), 'utf8'))
const real = globalThis.fetch
globalThis.fetch = (async () => new Response(JSON.stringify(tableJson), { status: 200 })) as typeof fetch
const rows = (await fetchTables('eng.1'))[0].rows
globalThis.fetch = real
const ARS = '359'
const TOT = '367'
const row = (r: { teamId: string }[], id: string) => r.find((x) => x.teamId === id)! as TableRow & { moved: number; playing: boolean }

test('REAL TABLE: with no live games nothing moves, so our order rule agrees with ESPN\'s', () => {
  const same = applyLiveScores(rows, [])
  assert.deepEqual(same.map((r) => r.teamId), rows.map((r) => r.teamId))
  assert.ok(same.every((r) => r.moved === 0 && !r.playing))
  assert.deepEqual(same.map((r) => r.rank), rows.map((r) => r.rank))
})

test('REAL TABLE: the live 0-0 derby adds one draw to each club and changes nothing else', () => {
  const live = applyLiveScores(rows, [{ homeId: TOT, awayId: ARS, homeScore: 0, awayScore: 0 }])
  for (const id of [ARS, TOT]) {
    const before = row(rows, id), after = row(live, id)
    assert.deepEqual([after.played, after.drawn, after.points, after.gd, after.gf, after.ga], [before.played + 1, before.drawn + 1, before.points + 1, before.gd, before.gf, before.ga], id)
    assert.ok(after.playing)
  }
  for (const r of rows.filter((r) => ![ARS, TOT].includes(r.teamId))) {
    const after = row(live, r.teamId)
    assert.deepEqual([after.played, after.points, after.gd], [r.played, r.points, r.gd])
    assert.ok(!after.playing)
  }
  assert.equal(live.reduce((n, r) => n + r.played, 0), rows.reduce((n, r) => n + r.played, 0) + 2)
})

test('REAL TABLE: 3 points moves a club up and pushes the one it passes down by the same number of places', () => {
  const live = applyLiveScores(rows, [{ homeId: TOT, awayId: ARS, homeScore: 3, awayScore: 0 }])
  const spurs = row(live, TOT), arsenal = row(live, ARS)
  assert.equal(spurs.points, row(rows, TOT).points + 3)
  assert.equal(arsenal.points, row(rows, ARS).points)
  assert.equal(arsenal.gd, row(rows, ARS).gd - 3)
  assert.ok(spurs.moved > 0, 'a win from 10th should climb')
  assert.ok(arsenal.moved <= 0)
  assert.equal(live.reduce((n, r) => n + r.moved, 0), 0) // places gained always equal places lost
  assert.deepEqual(live.map((r) => r.rank), live.map((_, i) => i + 1))
})

// ---- small hand-made tables so every number can be checked by eye ----
const t = (id: string, rank: number, played: number, points: number, gf: number, ga: number): TableRow =>
  ({ rank, teamId: id, team: id, abbr: id, logo: '', played, won: 0, drawn: 0, lost: 0, gf, ga, gd: gf - ga, points })
const mini = [t('A', 1, 10, 25, 20, 8), t('B', 2, 10, 24, 18, 9), t('C', 3, 10, 24, 16, 8), t('D', 4, 10, 20, 12, 10)]

test('hand check: points, goal difference, and the order rule (points, then goal difference, then goals scored)', () => {
  const out = applyLiveScores(mini, [{ homeId: 'B', awayId: 'A', homeScore: 2, awayScore: 0 }])
  assert.deepEqual(out.map((r) => [r.teamId, r.points, r.gd, r.moved]), [['B', 27, 11, 1], ['A', 25, 10, -1], ['C', 24, 8, 0], ['D', 20, 2, 0]])
  // B and C are level on 24 points; B's goal difference (+9) beats C's (+8), so B stays above C.
  assert.deepEqual(applyLiveScores(mini, []).map((r) => r.teamId), ['A', 'B', 'C', 'D'])
  // Reverse that: if C's difference were better, C must come first even though B sat above it.
  const flipped = [mini[0], { ...mini[1], gd: 5, gf: 14 }, mini[2], mini[3]]
  assert.deepEqual(applyLiveScores(flipped, []).map((r) => r.teamId), ['A', 'C', 'B', 'D'])
})

test('points ties are split by goal difference, then goals scored, then the real table', () => {
  const tie = [t('P', 2, 5, 10, 10, 5), t('Q', 1, 5, 10, 9, 4), t('R', 3, 5, 10, 8, 3), t('S', 4, 5, 10, 8, 3)]
  // P, Q, R, S all +5 / +5 / +5 / +5 on GD; goals scored 10, 9, 8, 8; R and S stay in ESPN's order.
  assert.deepEqual(applyLiveScores(tie, []).map((r) => r.teamId), ['P', 'Q', 'R', 'S'])
})

test('a win, draw and loss for the home club', () => {
  const g = (hs: number, as: number) => applyLiveScores(mini, [{ homeId: 'D', awayId: 'A', homeScore: hs, awayScore: as }])
  assert.deepEqual([row(g(2, 0), 'D').points, row(g(2, 0), 'A').points], [23, 25])
  assert.deepEqual([row(g(1, 1), 'D').points, row(g(1, 1), 'A').points], [21, 26])
  assert.deepEqual([row(g(0, 2), 'D').points, row(g(0, 2), 'A').points], [20, 28])
  assert.deepEqual([row(g(0, 2), 'D').lost, row(g(0, 2), 'A').won, row(g(1, 1), 'A').drawn], [1, 1, 1])
})

test('games with a club that is not in this table are ignored, never half-applied', () => {
  const out = applyLiveScores(mini, [{ homeId: 'A', awayId: 'ZZZ', homeScore: 5, awayScore: 0 }, { homeId: 'A', awayId: 'A', homeScore: 1, awayScore: 0 }])
  assert.deepEqual(out.map((r) => r.points), [25, 24, 24, 20])
  assert.ok(out.every((r) => !r.playing))
})

test('several live games are all counted, and the input is not changed', () => {
  const copy = JSON.stringify(mini)
  const out = applyLiveScores(mini, [{ homeId: 'A', awayId: 'D', homeScore: 1, awayScore: 0 }, { homeId: 'B', awayId: 'C', homeScore: 0, awayScore: 0 }])
  assert.deepEqual(out.map((r) => [r.teamId, r.points]), [['A', 28], ['B', 25], ['C', 25], ['D', 20]])
  assert.equal(JSON.stringify(mini), copy)
})

test('outcomeRanks: where each club would sit after a 1-0, 0-0 or 0-1', () => {
  const o = outcomeRanks(mini, 'D', 'A')!
  assert.deepEqual(o.homeWin, { home: 4, away: 1 })
  assert.deepEqual(o.draw, { home: 4, away: 1 })
  assert.deepEqual(o.awayWin, { home: 4, away: 1 })
  const close = outcomeRanks(mini, 'C', 'A')! // C needs to pass A: 24 + 3 = 27 > 25
  assert.equal(close.homeWin.home, 1)
  assert.equal(close.homeWin.away, 2)
  assert.equal(close.draw.home, 2) // a draw gives C 25, one behind A's 26 and one clear of B's 24
  assert.equal(outcomeRanks(mini, 'A', 'nope'), null)
})

test('ordinals, including the teens', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th'])
})
