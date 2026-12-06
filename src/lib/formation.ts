// Draws a starting XI in formation. Pure, type-only imports, so it runs under `node --test`.
//
// ESPN gives every starter a `formationPlace` (1-11). Its numbering is fixed for each formation: across all
// 278 Premier League lineups of the season, place N held the same position label every time (see
// tests/fixtures/lineups-pl-2026-12-05.json and the test that re-checks it). The tables below are those
// places, listed line by line from the team's left to its right. In 4-2-3-1, for example, the pivot is
// places 4 (left) and 8 (right), even though ESPN labels them LM and RM.
//
// Left and right are the team's own, facing the opposition goal. The tests check this against FotMob's
// published lineup for Spurs v Arsenal, which lists each line from right to left.
import type { Lineup, LineupPlayer } from './types'

/** Lines from the one nearest the goalkeeper to the striker, each listed left to right by place. */
const LAYOUTS: Record<string, number[][]> = {
  '4-2-3-1': [[3, 6, 5, 2], [4, 8], [11, 10, 7], [9]],
  '3-4-2-1': [[4, 5, 6], [3, 8, 7, 2], [11, 10], [9]],
  '5-4-1': [[3, 4, 5, 6, 2], [11, 10, 8, 7], [9]],
  '4-3-3': [[3, 6, 5, 2], [8, 4, 7], [11, 9, 10]],
  '4-1-4-1': [[3, 6, 5, 2], [4], [11, 10, 8, 7], [9]],
  '3-5-2': [[4, 5, 6], [3, 8, 11, 7, 2], [9, 10]],
  '4-4-2': [[3, 6, 5, 2], [11, 8, 4, 7], [9, 10]],
  '5-3-2': [[3, 4, 5, 6, 2], [11, 8, 7], [9, 10]],
  '4-3-2-1': [[3, 6, 5, 2], [7, 4, 8], [11, 10], [9]],
  '3-1-4-2': [[6, 4, 5], [8], [3, 11, 7, 2], [10, 9]],
}

export interface Slot {
  place: number
  /** Across the pitch as the team faces the opposition goal: 0 = its left touchline, 100 = its right. */
  x: number
  /** Up the pitch in the team's own half: 0 = its goal line, 50 = the halfway line. */
  y: number
}

const GOALKEEPER_Y = 4
const FIRST_LINE_Y = 15
const LAST_LINE_Y = 45

/** The eleven places for a formation, or null when we have not mapped it (the page then shows a plain list). */
export function formationSlots(formation: string): Slot[] | null {
  const lines = LAYOUTS[formation]
  if (!lines) return null
  const slots: Slot[] = [{ place: 1, x: 50, y: GOALKEEPER_Y }]
  lines.forEach((line, i) => {
    const y = lines.length === 1 ? LAST_LINE_Y : FIRST_LINE_Y + ((LAST_LINE_Y - FIRST_LINE_Y) * i) / (lines.length - 1)
    line.forEach((place, j) => slots.push({ place, x: (100 * (j + 1)) / (line.length + 1), y }))
  })
  return slots
}

export interface PlacedPlayer {
  player: LineupPlayer
  slot: Slot
}

/**
 * Each starter in his slot. Null unless the formation is mapped AND exactly eleven starters hold eleven
 * different places 1-11: a half-right pitch would be worse than the plain list.
 */
export function placeStarters(lineup: Pick<Lineup, 'formation' | 'players'>): PlacedPlayer[] | null {
  const slots = formationSlots(lineup.formation)
  if (!slots) return null
  const starters = lineup.players.filter((p) => p.starter)
  if (starters.length !== 11) return null
  // With exactly eleven starters, a repeated place leaves another slot empty, which the check below rejects.
  const byPlace = new Map<number, LineupPlayer>()
  for (const p of starters) {
    if (p.place === null) return null
    byPlace.set(p.place, p)
  }
  const placed = slots.map((slot) => {
    const player = byPlace.get(slot.place)
    return player ? { player, slot } : null
  })
  return placed.every((x) => x !== null) ? (placed as PlacedPlayer[]) : null
}

export interface ScreenSpot {
  left: number // % across the pitch card
  top: number // % down it
}

/**
 * Both teams on one portrait pitch: the home side at the top attacking down, the away side at the bottom
 * attacking up. Facing opposite ways, the home team's right-hand side is on the viewer's left.
 */
export function onPitch(slot: Slot, side: 'home' | 'away'): ScreenSpot {
  return side === 'away' ? { left: slot.x, top: 100 - slot.y } : { left: 100 - slot.x, top: slot.y }
}

const SURNAME_PARTICLES = new Set(['van', 'von', 'de', 'da', 'di', 'dos', 'del', 'der', 'den', 'ter', 'le', 'la', 'el', 'al', 'bin'])

/** "Jan Paul van Hecke" -> "van Hecke", "Gabriel Magalhães" -> "Magalhães", "Rice" -> "Rice". */
export function surname(full: string): string {
  const words = full.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return ''
  let i = words.length - 1
  while (i > 0 && SURNAME_PARTICLES.has(words[i - 1].toLowerCase())) i--
  return words.slice(i).join(' ')
}
