// "If the games ended now": the league table with in-progress scores applied. Pure, type-only imports.
//
// ESPN's table only counts finished games (checked on a live match: both clubs showed 13 played with 13
// finished), so a live game has to be added on top by us, once. Clubs are ordered by points, goal
// difference, then goals scored; anything still level keeps ESPN's own order.
import type { Match, TableRow } from './types'

export interface ScoredGame {
  homeId: string
  awayId: string
  homeScore: number
  awayScore: number
}

export interface LiveRow extends TableRow {
  moved: number // places gained against the real table: +2 is up two, -1 is down one, 0 is unchanged
  playing: boolean // has a game in the list
}

/** The games in this list that are in play and have scores, one per fixture, as results to add to a table. */
export function scoredGames(matches: Match[]): ScoredGame[] {
  const seen = new Set<string>()
  return matches.flatMap((m): ScoredGame[] => {
    if (m.state !== 'in' || m.home.score === null || m.away.score === null || seen.has(m.id)) return []
    seen.add(m.id)
    return [{ homeId: m.home.id, awayId: m.away.id, homeScore: m.home.score, awayScore: m.away.score }]
  })
}

const sortRows = (rows: TableRow[]) =>
  [...rows].sort((a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf || a.rank - b.rank)

function withResult(row: TableRow, gf: number, ga: number): TableRow {
  const won = gf > ga
  const drew = gf === ga
  return {
    ...row,
    played: row.played + 1,
    won: row.won + (won ? 1 : 0),
    drawn: row.drawn + (drew ? 1 : 0),
    lost: row.lost + (!won && !drew ? 1 : 0),
    gf: row.gf + gf,
    ga: row.ga + ga,
    gd: row.gd + gf - ga,
    points: row.points + (won ? 3 : drew ? 1 : 0),
  }
}

/**
 * The table with `games` counted as full-time results. A game whose clubs are not both in this table
 * (a cup tie, another league) is ignored. A club appearing in two games is counted for each, so callers
 * must not list the same fixture twice.
 */
export function applyLiveScores(rows: TableRow[], games: ScoredGame[]): LiveRow[] {
  const original = sortRows(rows) // positions "before", in the same order rule as "after"
  const before = new Map(original.map((r, i) => [r.teamId, i + 1]))
  const ids = new Set(rows.map((r) => r.teamId))
  const playing = new Set<string>()
  const byId = new Map(original.map((r) => [r.teamId, r]))

  for (const g of games) {
    if (!ids.has(g.homeId) || !ids.has(g.awayId) || g.homeId === g.awayId) continue
    byId.set(g.homeId, withResult(byId.get(g.homeId)!, g.homeScore, g.awayScore))
    byId.set(g.awayId, withResult(byId.get(g.awayId)!, g.awayScore, g.homeScore))
    playing.add(g.homeId)
    playing.add(g.awayId)
  }

  return sortRows([...byId.values()]).map((r, i) => ({
    ...r,
    rank: i + 1,
    moved: (before.get(r.teamId) ?? i + 1) - (i + 1),
    playing: playing.has(r.teamId),
  }))
}

export type Outcome = 'homeWin' | 'draw' | 'awayWin'

/** Where each club would sit after a 1-0, a 0-0 or a 0-1. Goal difference can split clubs level on points, so these are the plain scorelines. */
export function outcomeRanks(rows: TableRow[], homeId: string, awayId: string): Record<Outcome, { home: number; away: number }> | null {
  if (!rows.some((r) => r.teamId === homeId) || !rows.some((r) => r.teamId === awayId)) return null
  const at = (homeScore: number, awayScore: number) => {
    const after = applyLiveScores(rows, [{ homeId, awayId, homeScore, awayScore }])
    return {
      home: after.find((r) => r.teamId === homeId)!.rank,
      away: after.find((r) => r.teamId === awayId)!.rank,
    }
  }
  return { homeWin: at(1, 0), draw: at(0, 0), awayWin: at(0, 1) }
}

/** The ordinal for a table position: 1st, 2nd, 3rd, 4th ... 11th, 12th, 13th, 21st. */
export function ordinal(n: number): string {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`
}
