// Gathers what the insights need (both clubs' results, the league table) and builds them. Each part can
// fail alone: a club whose results did not load simply adds nothing, and `missing` says so.
import { clearClubResults, fetchClubResults, fetchTables, isDomesticLeague } from './espn.ts'
import { buildInsights, type Insight } from './insights.ts'
import { tableFor } from './matchTable.ts'
import type { H2HGame, Match } from './types'

export interface MatchInsights {
  insights: Insight[]
  missing: string[] // plain-language list of what could not be loaded
}

export { clearClubResults }

export async function fetchMatchInsights(match: Match, meetings: H2HGame[], signal?: AbortSignal): Promise<MatchInsights> {
  const [home, away, tables] = await Promise.allSettled([
    fetchClubResults(match.home.id, signal),
    fetchClubResults(match.away.id, signal),
    isDomesticLeague(match.league) ? fetchTables(match.league, signal) : Promise.resolve(null),
  ])
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError')

  const missing: string[] = []
  if (home.status === 'rejected') missing.push(`${match.home.short} results`)
  if (away.status === 'rejected') missing.push(`${match.away.short} results`)
  // A missing table only costs the league-wide facts, but say so rather than imply there are none.
  if (tables.status === 'rejected') missing.push('league table')

  const insights = buildInsights({
    match,
    homeMatches: home.status === 'fulfilled' ? home.value : null,
    awayMatches: away.status === 'fulfilled' ? away.value : null,
    meetings,
    table: tables.status === 'fulfilled' && tables.value ? tableFor(tables.value, match) : null,
  })
  if (home.status === 'rejected' && away.status === 'rejected' && meetings.length === 0) {
    throw new Error('Could not load either club\'s results')
  }
  return { insights, missing }
}
