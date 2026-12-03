export type MatchState = 'pre' | 'in' | 'post'

export interface Side {
  id: string
  name: string
  short: string
  abbr: string
  logo: string
  score: number | null
}

export interface Match {
  id: string
  league: string // ESPN league slug, needed again to load the match detail
  date: string // ISO
  state: MatchState
  statusText: string // "65'", "FT", "HT", ""
  home: Side
  away: Side
  venue?: string
  timeValid?: boolean // false = ESPN has a placeholder kickoff time (TBC); undefined means confirmed
}

export interface Play {
  key: string
  minute: string // "29'", "90'+3'", "" for non-timed lines
  text: string
  kind: string // ESPN play type slug: goal, yellow-card, substitution, ...
  team?: string
  isGoal: boolean
  isKey: boolean // goals, cards, subs, kickoff/whistles - shown in "Key moments"
}

export interface StatRow {
  label: string
  home: number
  away: number
  suffix?: string
}

export interface LineupPlayer {
  jersey: string
  name: string
  position: string
  starter: boolean
  subbedOut: boolean
  subbedIn: boolean
}

export interface Lineup {
  side: 'home' | 'away'
  team: string
  formation: string
  players: LineupPlayer[]
}

/**
 * ESPN only reports whole minutes, so the seconds are run locally from this anchor:
 * elapsed = offsetSec + (now - startedAtMs) / 1000.
 */
export interface ClockAnchor {
  startedAtMs: number // wall-clock moment the current period's clock started
  offsetSec: number // match-clock seconds at that moment (0, 2700, 5400, 6300)
  periodEndSec: number // regulation end of this period; beyond it we're in stoppage
}

export type FormResult = 'W' | 'D' | 'L'

/** One of a team's recent games, from that team's point of view. */
export interface FormGame {
  id: string
  date: string // ISO
  result: FormResult
  opponent: string // short code, e.g. "BRE"
  opponentName: string
  away: boolean
  goalsFor: number
  goalsAgainst: number
}

export interface H2HGame {
  id: string
  date: string // ISO
  competition: string
  home: { abbr: string; score: number | null }
  away: { abbr: string; score: number | null }
  arsenalResult: FormResult | null // null when Arsenal weren't in it or the game isn't finished
}

export interface PreviewData {
  homeForm: FormGame[] // oldest first, so the latest result sits on the right
  awayForm: FormGame[]
  meetings: H2HGame[] // newest first
}

export interface MatchDetail {
  match: Match
  clock: ClockAnchor | null // null when the clock isn't running (HT, FT, pre-match) or can't be trusted
  plays: Play[] // newest first
  stats: StatRow[]
  lineups: Lineup[]
  preview: PreviewData
}

export interface TableRow {
  rank: number
  teamId: string
  team: string
  abbr: string
  logo: string
  played: number
  won: number
  drawn: number
  lost: number
  gf: number
  ga: number
  gd: number
  points: number
  zoneColor?: string
  zoneNote?: string
}

export interface Table {
  name: string
  rows: TableRow[]
}

export interface Competition {
  slug: string
  short: string
  name: string
}
