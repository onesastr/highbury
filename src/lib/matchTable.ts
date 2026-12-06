// What the match page's Table tab needs: the league table, the other games of the round, and the scores
// to add on top of the table. Each part can fail alone, and `missing` says which.
import { fetchTables } from './espn.ts'
import { fetchRound } from './round.ts'
import type { ScoredGame } from './liveTable.ts'
import type { Match, RoundGame, RoundInfo, Table, TableRow } from './types'

export interface MatchTableData {
  rows: TableRow[] | null // the table that contains this match's clubs; null when none was found
  round: RoundInfo | null
  missing: string[]
}

/** The table (of possibly several groups) holding either of the clubs. */
export function tableFor(tables: Table[], match: Match): TableRow[] | null {
  const ids = [match.home.id, match.away.id]
  return tables.find((t) => t.rows.some((r) => ids.includes(r.teamId)))?.rows ?? null
}

export async function fetchMatchTable(match: Match, signal?: AbortSignal): Promise<MatchTableData> {
  const [tables, round] = await Promise.allSettled([fetchTables(match.league, signal), fetchRound(match, signal)])
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
  const missing: string[] = []
  const rows = tables.status === 'fulfilled' ? tableFor(tables.value, match) : null
  if (!rows) missing.push('league table')
  if (round.status === 'rejected') missing.push(`other games this round (${round.reason instanceof Error ? round.reason.message : 'failed'})`)
  if (!rows && round.status === 'rejected') throw tables.status === 'rejected' ? tables.reason : new Error('No table for this competition')
  return { rows, round: round.status === 'fulfilled' ? round.value : null, missing }
}

/**
 * Every game in progress that should count toward the live table: the round's live games, with THIS match
 * taken from the freshly polled detail (it is newer than the round's 30-second-old copy). If the round could
 * not be loaded, this match alone still counts.
 */
export function liveScores(round: RoundGame[] | null, match: Match): ScoredGame[] {
  const out: ScoredGame[] = []
  const add = (home: { id: string; score: number | null }, away: { id: string; score: number | null }) => {
    if (home.score !== null && away.score !== null) out.push({ homeId: home.id, awayId: away.id, homeScore: home.score, awayScore: away.score })
  }
  for (const g of round ?? []) {
    if (g.state === 'in' && g.id !== match.id) add(g.home, g.away)
  }
  if (match.state === 'in') add(match.home, match.away)
  return out
}
