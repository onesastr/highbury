// Match insights: short, true one-liners ("unbeaten in 13", "scored in each of their last 13") worked out
// from results we already load. Pure, with type-only imports, so it runs under `node --test`.
//
// Everything here counts only games kicked off BEFORE the match in question, so the same page reads the
// same before, during and after it. Shoot-outs count as draws (the result after 120 minutes), which is how
// "unbeaten" is normally counted.
import type { H2HGame, Match, TableRow } from './types'

export interface Insight {
  id: string
  teamId: string // whose crest sits beside it
  text: string
  weight: number // how notable it is; longer runs and rarer runs score higher
}

interface Game {
  gf: number
  ga: number
  home: boolean
}

// The shortest run worth saying out loud, per kind of run.
const MIN = { unbeaten: 5, winless: 4, wins: 3, draws: 3, scored: 5, blanks: 3, cleanSheets: 3, conceded: 5, venue: 5, meetings: 3 }
const FEW_CONCEDED_WINDOW = 5
const FEW_CONCEDED_MAX = 2

/** A club's finished games before `before`, newest first. Games with a missing score are skipped, not read as 0-0. */
export function gamesBefore(matches: Match[], teamId: string, before: string): Game[] {
  return matches
    .filter((m) => m.state === 'post' && m.date < before)
    .sort((a, b) => b.date.localeCompare(a.date))
    .flatMap((m): Game[] => {
      const home = m.home.id === teamId
      const mine = home ? m.home : m.away
      const theirs = home ? m.away : m.home
      if (mine.id !== teamId || mine.score === null || theirs.score === null) return []
      return [{ gf: mine.score, ga: theirs.score, home }]
    })
}

/** How many games in a row, from the newest, satisfy `test`. */
export function run(games: Game[], test: (g: Game) => boolean): number {
  let n = 0
  while (n < games.length && test(games[n])) n++
  return n
}

const unbeaten = (g: Game) => g.gf >= g.ga
const won = (g: Game) => g.gf > g.ga
const drew = (g: Game) => g.gf === g.ga
const notWon = (g: Game) => g.gf <= g.ga

/** Every fact about one club's recent games, before the caps in `buildInsights` choose among them. */
export function teamFacts(name: string, teamId: string, games: Game[], venue: 'home' | 'away'): Insight[] {
  const out: Insight[] = []
  const add = (id: string, text: string, weight: number) => out.push({ id: `${teamId}:${id}`, teamId, text, weight })

  const wins = run(games, won)
  const noLoss = run(games, unbeaten)
  if (wins >= MIN.wins) add('wins', `${name} have won their last ${wins} matches`, wins * 2.5)
  // A win streak is also an unbeaten streak; only say "unbeaten" when it adds something.
  if (noLoss >= MIN.unbeaten && noLoss > wins) add('unbeaten', `${name} are unbeaten in ${noLoss} matches in all competitions`, noLoss)

  const winless = run(games, notWon)
  if (winless >= MIN.winless && winless > run(games, drew)) add('winless', `${name} are winless in their last ${winless} matches`, winless * 2)
  const draws = run(games, drew)
  if (draws >= MIN.draws) add('draws', `${name} have drawn their last ${draws} matches`, draws * 2.5)

  const scored = run(games, (g) => g.gf > 0)
  if (scored >= MIN.scored) add('scored', `${name} have scored in each of their last ${scored} matches`, scored)
  const blanks = run(games, (g) => g.gf === 0)
  if (blanks >= MIN.blanks) add('blanks', `${name} have failed to score in their last ${blanks} matches`, blanks * 2.5)

  const clean = run(games, (g) => g.ga === 0)
  if (clean >= MIN.cleanSheets) add('clean', `${name} have kept a clean sheet in their last ${clean} matches`, clean * 2.5)
  const leaky = run(games, (g) => g.ga > 0)
  if (leaky >= MIN.conceded) add('leaky', `${name} have conceded in each of their last ${leaky} matches`, leaky)
  const recent = games.slice(0, FEW_CONCEDED_WINDOW)
  const letIn = recent.reduce((n, g) => n + g.ga, 0)
  if (recent.length === FEW_CONCEDED_WINDOW && letIn <= FEW_CONCEDED_MAX && clean < FEW_CONCEDED_WINDOW) {
    add('few', `${name} have conceded just ${letIn} goal${letIn === 1 ? '' : 's'} in their last ${FEW_CONCEDED_WINDOW} matches`, 6 - letIn)
  }

  // Their own ground, or the one they are travelling to.
  const here = games.filter((g) => g.home === (venue === 'home'))
  const where = venue === 'home' ? 'home' : 'away'
  const vNoLoss = run(here, unbeaten)
  const vWinless = run(here, notWon)
  if (vNoLoss >= MIN.venue) add('venue-unbeaten', `${name} are unbeaten in their last ${vNoLoss} ${where} matches`, vNoLoss * 1.2)
  if (vWinless >= MIN.venue - 1) add('venue-winless', `${name} are winless in their last ${vWinless} ${where} matches`, vWinless * 2.2)
  return out
}

/** Results between the two clubs, from `abbr`'s point of view. Unfinished games and friendlies are ignored. */
function meetingResults(meetings: H2HGame[], abbr: string, otherAbbr: string): ('W' | 'D' | 'L')[] {
  return meetings.flatMap((g) => {
    // ESPN lists pre-season friendlies among the meetings; a July friendly should not end a run of league wins.
    if (g.home.score === null || g.away.score === null || /friendly/i.test(g.competition)) return []
    const mineHome = g.home.abbr === abbr && g.away.abbr === otherAbbr
    const mineAway = g.away.abbr === abbr && g.home.abbr === otherAbbr
    if (!mineHome && !mineAway) return []
    const gf = mineHome ? g.home.score : g.away.score
    const ga = mineHome ? g.away.score : g.home.score
    return [gf > ga ? 'W' : gf < ga ? 'L' : 'D']
  })
}

function meetingFacts(home: Match['home'], away: Match['away'], meetings: H2HGame[]): Insight[] {
  const out: Insight[] = []
  for (const [me, other] of [[home, away], [away, home]] as const) {
    const results = meetingResults(meetings, me.abbr, other.abbr) // newest first, as the feed lists them
    let w = 0
    while (w < results.length && results[w] === 'W') w++
    let u = 0
    while (u < results.length && results[u] !== 'L') u++
    if (w >= MIN.meetings) {
      out.push({ id: `${me.id}:h2h-wins`, teamId: me.id, text: `${me.short} have won their last ${w} competitive meetings with ${other.short}`, weight: w * 2.5 })
    } else if (u >= MIN.meetings + 2) {
      out.push({ id: `${me.id}:h2h-unbeaten`, teamId: me.id, text: `${me.short} are unbeaten in their last ${u} competitive meetings with ${other.short}`, weight: u * 1.5 })
    }
  }
  return out
}

/** The league's one best attack and best defence, and anyone still unbeaten. Ties for first are not "the best". */
function tableFacts(rows: TableRow[], teamIds: string[], labels: Map<string, string>): Insight[] {
  const out: Insight[] = []
  const uniqueBest = (pick: (r: TableRow) => number, lowest: boolean) => {
    const best = lowest ? Math.min(...rows.map(pick)) : Math.max(...rows.map(pick))
    const holders = rows.filter((r) => pick(r) === best)
    return holders.length === 1 ? holders[0] : null
  }
  if (rows.length < 3) return out
  const attack = uniqueBest((r) => r.gf, false)
  const defence = uniqueBest((r) => r.ga, true)
  for (const id of teamIds) {
    const name = labels.get(id) ?? ''
    const row = rows.find((r) => r.teamId === id)
    if (!row || row.played < 5) continue
    if (attack?.teamId === id) out.push({ id: `${id}:attack`, teamId: id, text: `${name} have the league's best attack: ${row.gf} goals in ${row.played} games`, weight: 7 })
    if (defence?.teamId === id) out.push({ id: `${id}:defence`, teamId: id, text: `${name} have the league's best defence: ${row.ga} conceded in ${row.played} games`, weight: 7 })
    if (row.lost === 0 && row.played >= 8) out.push({ id: `${id}:unbeaten-league`, teamId: id, text: `${name} are unbeaten in the league this season`, weight: 9 })
  }
  return out
}

export interface InsightInput {
  match: Match
  homeMatches: Match[] | null // null when that club's results could not be loaded
  awayMatches: Match[] | null
  meetings: H2HGame[]
  table: TableRow[] | null
}

const PER_TEAM = 3
const MAX_TOTAL = 8

/** The most notable facts first: up to three per club, and up to two from head-to-head, eight at most. */
export function buildInsights({ match, homeMatches, awayMatches, meetings, table }: InsightInput): Insight[] {
  const { home, away } = match
  const perTeam: Insight[] = [
    ...(homeMatches ? teamFacts(home.short, home.id, gamesBefore(homeMatches, home.id, match.date), 'home') : []),
    ...(awayMatches ? teamFacts(away.short, away.id, gamesBefore(awayMatches, away.id, match.date), 'away') : []),
    ...(table ? tableFacts(table, [home.id, away.id], new Map([[home.id, home.short], [away.id, away.short]])) : []),
  ]
  const heads = meetingFacts(home, away, meetings)

  const byWeight = (a: Insight, b: Insight) => b.weight - a.weight || a.id.localeCompare(b.id)
  const counts = new Map<string, number>()
  const chosen = [...perTeam].sort(byWeight).filter((i) => {
    const n = counts.get(i.teamId) ?? 0
    if (n >= PER_TEAM) return false
    counts.set(i.teamId, n + 1)
    return true
  })
  chosen.push(...heads.sort(byWeight).slice(0, 2))
  return chosen.sort(byWeight).slice(0, MAX_TOTAL)
}
