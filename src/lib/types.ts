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

export type Position = 'GK' | 'DEF' | 'MID' | 'FWD'

/** Premier League season totals (ESPN's roster endpoint only reports the league). */
export interface PlayerStats {
  apps: number
  goals: number
  assists: number
  yellow: number
  red: number
  shots: number
  shotsOnTarget: number
  saves: number // goalkeepers only; 0 otherwise
  conceded: number // goalkeepers only; 0 otherwise
}

export interface Player {
  id: string
  name: string
  jersey: string // "" when ESPN has none
  position: Position
  age: number | null
  dob: string // yyyy-mm-dd, the join key to availability data
  nationality: string
  flag?: string
  stats: PlayerStats | null // null = no league record at all (academy call-ups)
}

export type AvailabilityStatus = 'injured' | 'doubtful' | 'suspended' | 'unavailable'

export interface Availability {
  status: AvailabilityStatus
  news: string // e.g. "Thigh injury - Expected back 20 Dec"
  chance: number | null // % chance of playing next round, when the provider says
  addedAt: string // ISO, when the news was posted
}

export interface CompetitionLine {
  name: string // "Premier League", "Champions League", ...
  starts: number
  goals: number
  assists: number
  yellow: number
  red: number
  shots: number
}

export interface RecentGame {
  id: string
  date: string // ISO
  opponent: string
  away: boolean
  score: string // goals for-against from the club's side, e.g. "2-1" is a win whether home or away
  result: FormResult
  competition: string
  role: 'started' | 'sub' | 'unused'
  goals: number
  assists: number
  yellow: number
  red: number
}

export interface PlayerDetail {
  competitions: CompetitionLine[]
  recent: RecentGame[] // newest first, club games only
}

export interface TitleRival {
  teamId: string
  team: string
  logo: string
  rank: number
  played: number
  points: number
  behind: number // Arsenal points minus theirs: positive = Arsenal ahead
  gamesInHand: number // their games left minus Arsenal's: positive = they have more to play
  maxPoints: number
}

export interface TitleRace {
  rank: number
  points: number
  played: number
  remaining: number
  maxPoints: number
  totalGames: number
  rivals: TitleRival[] // the two best-placed other clubs
}
