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
  broadcasts?: Broadcast[] // US listings only; absent until the broadcasters announce them
  leagueLabel?: string // ESPN's own name for the competition, for leagues we have no short name for
}

export interface Broadcast {
  name: string // "NBC", "Telemundo", "Paramount+"
  stream: boolean // true for streaming-only listings
}

export interface Play {
  key: string
  minute: string // "29'", "90'+3'", "" for non-timed lines
  text: string
  kind: string // ESPN play type slug: goal, yellow-card, substitution, ...
  team?: string
  teamId?: string
  period?: number // 1, 2, 3 (extra time) ... carried forward onto whistle lines that have none of their own
  at?: PitchSpot // only for event kinds whose location we have checked; see LOCATED_KINDS in espn.ts
  isGoal: boolean
  isKey: boolean // goals, cards, subs, kickoff/whistles - shown in "Key moments"
}

/** Where something happened, 0-100 on both axes, as seen from the acting team's own attack: x=100 is the goal they attack. */
export interface PitchSpot {
  x: number
  y: number
  toX?: number // where a shot ended up
  toY?: number
}

export interface StatRow {
  label: string
  home: number
  away: number
  suffix?: string
}

export interface LineupPlayer {
  jersey: string
  place: number | null // ESPN's formation slot, 1-11 for starters; see lib/formation.ts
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
  odds: MatchOdds | null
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

// ---------- odds ----------

/** One bookmaker's three-way market, shown exactly as that bookmaker prices it. */
export interface OddsLine {
  provider: string
  home: string // "+275" (American) or "11/4" (fractional): the provider's own format
  draw: string
  away: string
}

export interface MatchOdds {
  lines: OddsLine[]
  /** Implied chances with the bookmaker's margin removed, summing to 100. */
  chances: { home: number; draw: number; away: number }
  total?: { line: number; over: string; under: string; provider: string }
}

// ---------- full match log ----------

export type LogRole = 'started' | 'sub' | 'unused' | 'out'

/** One finished Arsenal match, from Arsenal's side. */
export interface LogMatch {
  id: string
  league: string // ESPN slug, needed to link to the match page
  competition: string // "Premier League"
  date: string // ISO
  opponent: string // short code
  away: boolean
  score: string // goals for-against from Arsenal's side
  result: FormResult
}

export interface LogEntry {
  role: Exclude<LogRole, 'out'>
  goals: number
  assists: number
  shots: number
  yellow: number
  red: number
  saves: number
  conceded: number
}

export interface MatchLog {
  matches: LogMatch[] // newest first
  byPlayer: Map<string, Map<string, LogEntry>> // playerId -> matchId -> entry (absent = not in the matchday squad)
  failed: number // matches the server could not read
}

// ---------- other clubs ----------

export interface TeamInfo {
  id: string
  name: string
  short: string
  logo: string
  league: string // ESPN slug of the club's domestic league, e.g. "esp.1"
  standingSummary: string // "2nd in English Premier League"
}

export interface SplitRecord {
  played: number
  won: number
  drawn: number
  lost: number
  gf: number
  ga: number
}

export interface TeamSeason {
  overall: SplitRecord
  home: SplitRecord
  away: SplitRecord
  cleanSheets: number
  form: FormResult[] // last five finished games in any competition, oldest first
}

export interface TeamPageData {
  info: TeamInfo
  matches: Match[] // soonest first
  season: TeamSeason
  standing: TableRow | null // null when the league table could not be loaded
  scorers: Player[] | null // the club's squad with league stats; null when the roster could not be loaded
  missing: string[] // parts that failed, so the page can say so instead of showing silent gaps
}

// ---------- other games this round (from /api/round) ----------

export interface RoundSide {
  id: string
  name: string
  short: string
  abbr: string
  logo: string
  score: number | null
}

export interface RoundGame {
  id: string
  date: string
  state: MatchState
  statusText: string
  home: RoundSide
  away: RoundSide
}

export interface RoundInfo {
  games: RoundGame[] // kick-off order
  complete: boolean // false when part of the week could not be read, so the list may be short
}
