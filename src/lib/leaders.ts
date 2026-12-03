import type { Player } from './types'

export type Metric = 'goals' | 'assists'

export interface Leaderboard {
  rows: Player[]
  hidden: number // tied on the cutoff value but beyond the display cap
}

/**
 * Top `count` by a stat, plus everyone tied with the last place. Cutting a tie at an arbitrary row
 * would quietly drop players who have exactly as many as the one shown. `cap` stops a big tie from
 * turning the board into the whole squad; `hidden` says how many that left out.
 * Order: highest first, then fewer appearances (more efficient), then name, so it is stable.
 */
export function leaderboard(players: Player[], metric: Metric, count = 5, cap = 8): Leaderboard {
  const ranked = players
    .filter((p) => (p.stats?.[metric] ?? 0) > 0)
    .sort((a, b) => (b.stats![metric] - a.stats![metric]) || (a.stats!.apps - b.stats!.apps) || a.name.localeCompare(b.name))
  if (ranked.length <= count) return { rows: ranked, hidden: 0 }
  const cutoff = ranked[count - 1].stats![metric]
  const withTies = ranked.filter((p, i) => i < count || p.stats![metric] === cutoff)
  return { rows: withTies.slice(0, cap), hidden: Math.max(0, withTies.length - cap) }
}
