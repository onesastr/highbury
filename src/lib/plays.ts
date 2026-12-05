// Pure helpers for the play-by-play view: filters, half labels and pitch geometry.
import type { Play } from './types'

export type PlayFilter = 'all' | 'key' | 'shots' | 'cards' | 'subs'

export const PLAY_FILTERS: { id: PlayFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'key', label: 'Key moments' },
  { id: 'shots', label: 'Shots' },
  { id: 'cards', label: 'Cards' },
  { id: 'subs', label: 'Subs' },
]

const isShot = (p: Play) => p.isGoal || p.kind.startsWith('shot') || p.kind.startsWith('penalty')

const TESTS: Record<PlayFilter, (p: Play) => boolean> = {
  all: () => true,
  key: (p) => p.isKey,
  shots: isShot,
  cards: (p) => p.kind.endsWith('card'),
  subs: (p) => p.kind === 'substitution',
}

export const filterPlays = (plays: Play[], filter: PlayFilter): Play[] => plays.filter(TESTS[filter])

export function periodLabel(period: number | undefined): string {
  if (period === undefined) return ''
  if (period === 1) return 'First half'
  if (period === 2) return 'Second half'
  if (period === 3 || period === 4) return 'Extra time'
  return 'Penalty shootout'
}

export interface Dot {
  x: number
  y: number
  toX?: number
  toY?: number
}

/**
 * Places an event on a pitch where the HOME side attacks right. ESPN gives each event from the acting team's
 * own attack, so the away side is rotated half a turn. Without this both teams would pile up at the same end.
 * Returns null for events with no location, or no team to say which way to face.
 */
export function pitchDot(play: Play, homeId: string): Dot | null {
  if (!play.at || play.teamId === undefined) return null
  const flip = play.teamId !== homeId
  const f = (n: number) => (flip ? 100 - n : n)
  const { x, y, toX, toY } = play.at
  return {
    x: f(x),
    y: f(y),
    ...(toX !== undefined && toY !== undefined ? { toX: f(toX), toY: f(toY) } : {}),
  }
}

/**
 * For each play in a newest-first list, the half heading to print above it, or null.
 * A heading appears where the half changes. Plays with no period (the pre-match lineup line) never start one.
 */
export function periodHeadings(plays: Play[]): (string | null)[] {
  let last: number | undefined
  return plays.map((p) => {
    if (p.period === undefined || p.period === last) return null
    last = p.period
    return periodLabel(p.period)
  })
}
