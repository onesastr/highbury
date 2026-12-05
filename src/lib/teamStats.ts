// Season numbers for any club, derived from its own finished matches. Pure, with type-only imports,
// so it runs under `node --test`. We derive instead of trusting a second feed so the page cannot
// disagree with the fixture list beside it; a test checks the result against ESPN's standings.
import type { FormResult, Match, SplitRecord, TeamSeason } from './types'

const FORM_LENGTH = 5

const empty = (): SplitRecord => ({ played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0 })

function add(r: SplitRecord, gf: number, ga: number) {
  r.played++
  r.gf += gf
  r.ga += ga
  if (gf > ga) r.won++
  else if (gf < ga) r.lost++
  else r.drawn++
}

/** This club's goals for and against in a finished match, or null if the score is missing. */
function goalsOf(m: Match, teamId: string): { gf: number; ga: number; home: boolean } | null {
  const home = m.home.id === teamId
  const mine = home ? m.home : m.away
  const theirs = home ? m.away : m.home
  if (mine.id !== teamId || mine.score === null || theirs.score === null) return null
  return { gf: mine.score, ga: theirs.score, home }
}

/**
 * `leagueSlug` limits the record to the club's domestic league, which is what the league table counts.
 * Form looks across every competition, but skips shoot-outs: the feed gives level scores for them, which
 * would read as a draw when someone actually won or lost.
 */
export function summariseSeason(matches: Match[], teamId: string, leagueSlug: string): TeamSeason {
  const overall = empty()
  const home = empty()
  const away = empty()
  let cleanSheets = 0
  const finished = matches.filter((m) => m.state === 'post').sort((a, b) => a.date.localeCompare(b.date))

  for (const m of finished) {
    const g = goalsOf(m, teamId)
    if (!g || m.league !== leagueSlug) continue
    add(overall, g.gf, g.ga)
    add(g.home ? home : away, g.gf, g.ga)
    if (g.ga === 0) cleanSheets++
  }

  const form: FormResult[] = []
  for (const m of finished) {
    const g = goalsOf(m, teamId)
    if (!g || /pen/i.test(m.statusText)) continue
    form.push(g.gf > g.ga ? 'W' : g.gf < g.ga ? 'L' : 'D')
  }
  return { overall, home, away, cleanSheets, form: form.slice(-FORM_LENGTH) }
}

/** The matches to show under Fixtures (soonest first) and Results (latest first). */
export function splitMatches(matches: Match[]): { fixtures: Match[]; results: Match[] } {
  const byDate = [...matches].sort((a, b) => a.date.localeCompare(b.date))
  return {
    fixtures: byDate.filter((m) => m.state !== 'post'),
    results: byDate.filter((m) => m.state === 'post').reverse(),
  }
}
