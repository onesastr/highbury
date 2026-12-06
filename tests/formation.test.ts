import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toLineups } from '../src/lib/espn.ts'
import { formationSlots, onPitch, placeStarters, surname } from '../src/lib/formation.ts'
import type { LineupPlayer } from '../src/lib/types.ts'

const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
// All 278 starting XIs from the 139 finished Premier League games of 5 Dec 2026: [{ formation, players: [{ place, pos }] }]
const season = load('lineups-pl-2026-12-05') as { formation: string; players: { place: number; pos: string }[] }[]
const FORMATIONS = [...new Set(season.map((l) => l.formation))]

/**
 * -1 left, +1 right, 0 central, from ESPN's own labels (LB, CD-L, LM, LF ... / RB, CD-R, RM, RF ...).
 * Known quirk: in one of the 278 lineups ESPN swapped CF-L and CF-R between the two front players, so a pair
 * of centre-forwards counts as level (they stand side by side; which is "left" there is not recoverable).
 */
const leaning = (pos: string) => (/^CF-[LR]$/.test(pos) ? 0 : /(^|-)L$|^L[BMF]$/.test(pos) ? -1 : /(^|-)R$|^R[BMF]$/.test(pos) ? 1 : 0)

test('every layout is a valid XI: places 1-11 once each, and the lines add up to the formation name', () => {
  for (const f of FORMATIONS) {
    const slots = formationSlots(f)
    assert.ok(slots, `${f} is in the season's data but has no layout`)
    assert.deepEqual(slots!.map((s) => s.place).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], f)
    // The goalkeeper plus the lines: the numbers in "4-2-3-1" are the line sizes, in order.
    const sizes = f.split('-').map(Number)
    const byDepth = new Map<number, number>()
    slots!.filter((s) => s.place !== 1).forEach((s) => byDepth.set(s.y, (byDepth.get(s.y) ?? 0) + 1))
    assert.deepEqual([...byDepth.entries()].sort((a, b) => a[0] - b[0]).map(([, n]) => n), sizes, f)
  }
})

test('REAL SEASON: all 278 lineups use a formation we can draw', () => {
  assert.equal(season.length, 278)
  assert.ok(season.every((l) => formationSlots(l.formation) !== null))
  assert.equal(FORMATIONS.length, 10)
})

test('REAL SEASON: in every one of the 278 lineups, each line runs left to right and the keeper is place 1', () => {
  for (const l of season) {
    const slots = formationSlots(l.formation)!
    const pos = new Map(l.players.map((p) => [p.place, p.pos]))
    assert.equal(pos.get(1), 'G', `${l.formation}: place 1`)
    const lines = new Map<number, typeof slots>()
    slots.filter((s) => s.place !== 1).forEach((s) => lines.set(s.y, [...(lines.get(s.y) ?? []), s]))
    for (const line of lines.values()) {
      const leans = [...line].sort((a, b) => a.x - b.x).map((s) => leaning(pos.get(s.place)!))
      assert.deepEqual(leans, [...leans].sort((a, b) => a - b), `${l.formation} line ${line.map((s) => pos.get(s.place)).join(',')}`)
    }
  }
})

test('REAL SEASON: place numbers mean the same position every time within a formation', () => {
  const seen = new Map<string, string>()
  for (const l of season) for (const p of l.players) {
    const key = `${l.formation}#${p.place}`
    const label = p.pos.replace(/^CF-[LR]$/, 'CF') // ESPN swaps CF-L/CF-R on one lineup; both are the front two
    if (seen.has(key)) assert.equal(label, seen.get(key), key)
    else seen.set(key, label)
  }
  assert.ok(seen.size >= 100)
})

test('CROSS-CHECK against FotMob\'s published lineup for Spurs v Arsenal (which lists each line right to left)', () => {
  const [home, away] = toLineups(load('rosters-spurs-arsenal'))
  // From FotMob's match page text, reversed here into left-to-right order.
  // FotMob: "Porro, van Hecke, Van de Ven, Robertson - Tonali, Bentancur - Kudus, Maddison, Williams-Barnett - Solanke"
  // and "Timber, Konsa, Gabriel, Calafiori - Rice, Guimarães - Madueke, Ødegaard, Eze - Havertz".
  // ESPN writes "Gabriel Magalhães" where FotMob writes "Gabriel": same player, so the ESPN surname is used here.
  const expectedLeftToRight = {
    home: [['Robertson', 'van de Ven', 'van Hecke', 'Porro'], ['Bentancur', 'Tonali'], ['Williams-Barnett', 'Maddison', 'Kudus'], ['Solanke']],
    away: [['Calafiori', 'Magalhães', 'Konsa', 'Timber'], ['Guimarães', 'Rice'], ['Eze', 'Ødegaard', 'Madueke'], ['Havertz']],
  }
  for (const [name, lineup] of [['home', home], ['away', away]] as const) {
    const placed = placeStarters(lineup)!
    assert.ok(placed, name)
    const lines = new Map<number, typeof placed>()
    placed.filter((p) => p.slot.place !== 1).forEach((p) => lines.set(p.slot.y, [...(lines.get(p.slot.y) ?? []), p]))
    const got = [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, line]) => [...line].sort((a, b) => a.slot.x - b.slot.x).map((p) => surname(p.player.name)))
    assert.deepEqual(got, expectedLeftToRight[name], name)
  }
})

const lineupOf = (formation: string, starters: Partial<LineupPlayer>[]) => ({
  formation,
  players: starters.map((p, i): LineupPlayer => ({ jersey: String(i), place: i + 1, name: `P${i}`, position: '', starter: true, subbedOut: false, subbedIn: false, ...p })),
})
const eleven = (over: Partial<LineupPlayer>[] = []) => Array.from({ length: 11 }, (_, i) => over[i] ?? {})

test('placeStarters: needs a mapped formation and eleven starters in eleven different places', () => {
  assert.equal(placeStarters(lineupOf('4-2-3-1', eleven()))!.length, 11)
  assert.equal(placeStarters({ ...lineupOf('4-2-3-1', eleven()), formation: '9-9-9' }), null) // unmapped formation
  assert.equal(placeStarters(lineupOf('4-2-3-1', eleven().slice(0, 10))), null) // ten starters
  assert.equal(placeStarters(lineupOf('4-2-3-1', eleven([{}, {}, { place: 2 }]))), null) // two players in place 2
  assert.equal(placeStarters(lineupOf('4-2-3-1', eleven([{ place: null }]))), null) // a starter with no place
  assert.equal(placeStarters(lineupOf('4-2-3-1', eleven([{ place: 12 }]))), null) // a place that is not in the layout
  assert.equal(placeStarters({ formation: '4-2-3-1', players: [] }), null) // lineups not announced yet
  // A bad feed with twelve starters must not be quietly trimmed to eleven.
  assert.equal(placeStarters(lineupOf('4-2-3-1', [...eleven(), { place: 12 }])), null) // a twelfth in a place we do not draw
  assert.equal(placeStarters(lineupOf('4-2-3-1', [...eleven(), { place: 11 }])), null) // a twelfth sharing a place
  // Substitutes are not placed, even when they carry a place number.
  const withBench = lineupOf('4-2-3-1', eleven())
  withBench.players.push({ jersey: '99', place: 5, name: 'Sub', position: 'M', starter: false, subbedOut: false, subbedIn: true })
  assert.equal(placeStarters(withBench)!.length, 11)
})

test('onPitch: the away side attacks up and the home side down, so a team\'s own right is the viewer\'s right only for the away side', () => {
  const rightWing = formationSlots('4-2-3-1')!.find((s) => s.place === 7)! // AM-R
  const away = onPitch(rightWing, 'away')
  const home = onPitch(rightWing, 'home')
  assert.ok(away.left > 50, `away right winger at ${away.left}`)
  assert.ok(home.left < 50, `home right winger at ${home.left}`)
  assert.ok(home.top < 50 && away.top > 50)
  const gk = formationSlots('4-2-3-1')![0]
  assert.ok(onPitch(gk, 'home').top < 10 && onPitch(gk, 'away').top > 90)
  // The two XIs never share ground: every home spot is above halfway, every away spot below it.
  for (const f of FORMATIONS) for (const s of formationSlots(f)!) {
    assert.ok(onPitch(s, 'home').top <= 50 && onPitch(s, 'away').top >= 50, f)
    assert.ok(onPitch(s, 'home').left > 0 && onPitch(s, 'home').left < 100)
  }
  // No two players of one team on the same spot.
  for (const f of FORMATIONS) {
    const spots = formationSlots(f)!.map((s) => `${s.x.toFixed(1)}/${s.y.toFixed(1)}`)
    assert.equal(new Set(spots).size, 11, f)
  }
})

test('surname keeps the particles that belong to it', () => {
  assert.deepEqual(
    ['Jan Paul van Hecke', 'Micky van de Ven', 'Gabriel Magalhães', 'Declan Rice', 'Luca Williams-Barnett', 'Kepa', '  ', 'Virgil van Dijk', 'Joško Gvardiol'].map(surname),
    ['van Hecke', 'van de Ven', 'Magalhães', 'Rice', 'Williams-Barnett', 'Kepa', '', 'van Dijk', 'Gvardiol'],
  )
})
