// The ONLY file that knows ESPN's JSON shape. If ESPN changes (it's an unofficial API),
// or we swap providers, the damage stays in here.
import type {
  ClockAnchor, Competition, CompetitionLine, FormGame, FormResult, H2HGame, Lineup, Match, MatchDetail, MatchState, Play, Player, PlayerDetail, PlayerStats, Position, PreviewData, RecentGame, Side, StatRow, Table, TableRow,
} from './types'

export const ARSENAL_ID = '359'

export const COMPETITIONS: Competition[] = [
  { slug: 'eng.1', short: 'PL', name: 'Premier League' },
  { slug: 'uefa.champions', short: 'UCL', name: 'Champions League' },
  { slug: 'eng.league_cup', short: 'EFL', name: 'Carabao Cup' },
  { slug: 'eng.fa', short: 'FA', name: 'FA Cup' },
]
export const competitionName = (slug: string) => COMPETITIONS.find((c) => c.slug === slug)?.name ?? slug
export const competitionShort = (slug: string) => COMPETITIONS.find((c) => c.slug === slug)?.short ?? slug
export const TABLE_COMPETITIONS = COMPETITIONS.filter((c) => c.slug === 'eng.1' || c.slug === 'uefa.champions')

// In the browser we go through the same-origin proxy (see vite.config.ts); plain Node scripts hit ESPN directly.
const BASE = typeof window === 'undefined' ? 'https://site.api.espn.com/apis' : '/espn'
const SITE = `${BASE}/site/v2/sports/soccer`
const STANDINGS = `${BASE}/v2/sports/soccer`

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

async function getJson(url: string, signal?: AbortSignal): Promise<Json> {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`ESPN ${res.status} for ${url}`)
  return res.json()
}

const num = (v: Json): number | null => {
  // Schedule endpoint sends score as {value, displayValue}; scoreboard/summary send a string.
  const raw = typeof v === 'object' && v !== null ? v.value ?? v.displayValue : v
  const n = Number(raw)
  return raw === undefined || raw === null || raw === '' || Number.isNaN(n) ? null : n
}

// ESPN publishes a "-dark" crest variant built for dark backgrounds (Spurs navy, Liverpool red etc.
// are unreadable otherwise). <Crest> falls back to the standard URL if the dark one 404s.
const logoOf = (team: Json): string => {
  const href: string =
    team?.logo ?? team?.logos?.find((l: Json) => l.rel?.includes('default'))?.href ?? team?.logos?.[0]?.href ?? ''
  return href.replace('/teamlogos/soccer/500/', '/teamlogos/soccer/500-dark/')
}

function toSide(c: Json): Side {
  const t = c.team ?? {}
  return {
    id: String(t.id ?? ''),
    name: t.displayName ?? t.name ?? '',
    short: t.shortDisplayName ?? t.displayName ?? '',
    abbr: t.abbreviation ?? '',
    logo: logoOf(t),
    score: num(c.score),
  }
}

function toMatch(event: Json, league: string, statusOverride?: Json): Match {
  const comp = event.competitions?.[0] ?? event
  const status = statusOverride ?? comp.status ?? event.status
  const home = comp.competitors.find((c: Json) => c.homeAway === 'home')
  const away = comp.competitors.find((c: Json) => c.homeAway === 'away')
  return {
    id: String(event.id ?? comp.id),
    league,
    date: comp.date ?? event.date,
    state: (status?.type?.state ?? 'pre') as MatchState,
    statusText: status?.type?.state === 'pre' ? '' : status?.type?.shortDetail ?? '',
    home: toSide(home),
    away: toSide(away),
    venue: comp.venue?.fullName ?? event.venue?.fullName,
    timeValid: comp.timeValid === false || event.timeValid === false ? false : undefined,
  }
}

const stateRank: Record<MatchState, number> = { pre: 0, in: 1, post: 2 }

/** Every Arsenal match across competitions: results + fixtures, deduped, soonest-first. */
export async function fetchArsenalMatches(signal?: AbortSignal): Promise<Match[]> {
  const jobs = COMPETITIONS.flatMap((c) => [
    { c, url: `${SITE}/${c.slug}/teams/${ARSENAL_ID}/schedule` },
    { c, url: `${SITE}/${c.slug}/teams/${ARSENAL_ID}/schedule?fixture=true` },
  ])
  const settled = await Promise.allSettled(jobs.map((j) => getJson(j.url, signal)))

  if (settled.every((s) => s.status === 'rejected')) {
    throw new Error('Could not reach ESPN. Check your connection.')
  }

  const byId = new Map<string, Match>()
  settled.forEach((s, i) => {
    if (s.status !== 'fulfilled') return
    for (const ev of s.value.events ?? []) {
      const m = toMatch(ev, jobs[i].c.slug)
      const prev = byId.get(m.id)
      if (!prev || stateRank[m.state] > stateRank[prev.state]) byId.set(m.id, m)
    }
  })
  return [...byId.values()].sort((a, b) => a.date.localeCompare(b.date))
}

const KEY_KINDS = new Set([
  'kickoff', 'halftime', 'start-2nd-half', 'end-regular-time', 'full-time', 'end-half', 'start-half',
  'goal', 'goal---header', 'goal---volley', 'goal---free-kick', 'own-goal', 'penalty---scored',
  'penalty---missed', 'penalty---saved', 'yellow-card', 'red-card', 'yellow-red-card', 'substitution', 'var',
  'var---goal-cancelled', 'goal---cancelled', 'shot-hit-woodwork',
])
// Whistle lines ("Match ends", "Second Half begins") arrive as untyped commentary, so match on text.
const WHISTLE = /^(first half|second half|match|extra time|penalty shootout)\b.*\b(begins|ends)\b/i
const goalKind = (kind: string, scoring: boolean) =>
  scoring || kind === 'own-goal' || (/^goal(?!.*(cancel|disallow))/.test(kind) && kind !== 'no-goal')

function toPlays(summary: Json): Play[] {
  const plays: Play[] = (summary.commentary ?? []).map((c: Json): Play => {
    const kind: string = c.play?.type?.type ?? 'commentary'
    const isGoal = goalKind(kind, Boolean(c.play?.scoringPlay))
    return {
      key: `c${c.sequence}`,
      minute: c.time?.displayValue ?? '',
      text: c.text ?? c.play?.text ?? '',
      kind,
      team: c.play?.team?.displayName,
      isGoal,
      isKey: isGoal || KEY_KINDS.has(kind) || (kind === 'commentary' && WHISTLE.test(c.text ?? '')),
    }
  })
  return plays.reverse() // commentary arrives oldest-first; live view wants newest on top
}

const STAT_ROWS: { name: string; label: string; suffix?: string }[] = [
  { name: 'possessionPct', label: 'Possession', suffix: '%' },
  { name: 'totalShots', label: 'Shots' },
  { name: 'shotsOnTarget', label: 'On target' },
  { name: 'wonCorners', label: 'Corners' },
  { name: 'foulsCommitted', label: 'Fouls' },
  { name: 'offsides', label: 'Offsides' },
  { name: 'saves', label: 'Saves' },
  { name: 'yellowCards', label: 'Yellow cards' },
  { name: 'redCards', label: 'Red cards' },
]

function toStats(summary: Json): StatRow[] {
  const teams: Json[] = summary.boxscore?.teams ?? []
  const home = teams.find((t) => t.homeAway === 'home')
  const away = teams.find((t) => t.homeAway === 'away')
  if (!home || !away) return []
  const val = (t: Json, name: string) => Number(t.statistics?.find((s: Json) => s.name === name)?.displayValue ?? 0)
  return STAT_ROWS.map((r) => ({
    label: r.label,
    suffix: r.suffix,
    home: val(home, r.name),
    away: val(away, r.name),
  }))
}

function toLineups(summary: Json): Lineup[] {
  return (summary.rosters ?? []).map((r: Json): Lineup => ({
    side: r.homeAway,
    team: r.team?.displayName ?? '',
    formation: r.formation ?? '',
    players: (r.roster ?? []).map((p: Json) => ({
      jersey: String(p.jersey ?? ''),
      name: p.athlete?.displayName ?? '',
      position: p.position?.abbreviation ?? '',
      starter: Boolean(p.starter),
      subbedOut: Boolean(p.subbedOut),
      subbedIn: Boolean(p.subbedIn),
    })),
  }))
}

const asResult = (v: unknown): FormResult | null => (v === 'W' || v === 'D' || v === 'L' ? v : null)
const score = (v: Json): number | null => num(v)

/**
 * ESPN's `lastFiveGames` is the form going INTO this match (a finished match's list excludes itself),
 * oldest first. Rows are keyed by team id, so we pick by id and never rely on array order.
 */
export function toForm(summary: Json, teamId: string): FormGame[] {
  const block: Json = (summary.lastFiveGames ?? []).find((t: Json) => String(t.team?.id) === teamId)
  const games: FormGame[] = []
  for (const g of block?.events ?? []) {
    const result = asResult(g.gameResult)
    if (!result) continue // skip rather than invent a result for a malformed row
    const away = g.atVs === '@'
    const home = score(g.homeTeamScore)
    const opp = score(g.awayTeamScore)
    if (home === null || opp === null) continue
    games.push({
      id: String(g.id),
      date: g.gameDate,
      result,
      opponent: g.opponent?.abbreviation ?? '',
      opponentName: g.opponent?.displayName ?? '',
      away,
      goalsFor: away ? opp : home,
      goalsAgainst: away ? home : opp,
    })
  }
  return games
}

/**
 * Past meetings between the two sides. We derive Arsenal's result from the per-team `winner` flag
 * rather than ESPN's summary strings ("ARS leads series 3-0-2" is ambiguous about W-D-L order).
 * `winner` also covers cup ties decided on penalties, where the scores alone would read as a draw.
 */
export function toMeetings(summary: Json): H2HGame[] {
  const series: Json = (summary.seasonseries ?? []).find((s: Json) => s.type === 'head-to-head')
  const games: H2HGame[] = []
  for (const ev of series?.events ?? []) {
    const home = ev.competitors?.find((c: Json) => c.homeAway === 'home')
    const away = ev.competitors?.find((c: Json) => c.homeAway === 'away')
    if (!home || !away) continue
    const finished = ev.statusType?.state === 'post'
    const mine = [home, away].find((c) => String(c.team?.id) === ARSENAL_ID)
    games.push({
      id: String(ev.id),
      date: ev.date,
      competition: ev.competitionName ?? '',
      home: { abbr: home.team?.abbreviation ?? '', score: score(home.score) },
      away: { abbr: away.team?.abbreviation ?? '', score: score(away.score) },
      arsenalResult: !finished || !mine ? null : mine.winner ? 'W' : [home, away].some((c) => c.winner) ? 'L' : 'D',
    })
  }
  return games.sort((a, b) => b.date.localeCompare(a.date))
}

export function toPreview(summary: Json, homeId: string, awayId: string): PreviewData {
  return { homeForm: toForm(summary, homeId), awayForm: toForm(summary, awayId), meetings: toMeetings(summary) }
}

// Match-clock seconds at the start and end of each period (45' x2, then 15' x2 extra time).
const PERIOD_START = [0, 2700, 5400, 6300]
const PERIOD_END = [2700, 5400, 6300, 7200]
const PAUSED = /HALFTIME|END_|SHOOTOUT|BREAK|POSTPONED|SUSPENDED|DELAY/i

/** "65'" -> 65, "45'+2'" -> 47, anything unparseable -> null */
function displayedMinute(display: unknown): number | null {
  const m = /^(\d+)'(?:\+(\d+)'?)?/.exec(String(display ?? ''))
  return m ? Number(m[1]) + Number(m[2] ?? 0) : null
}

/**
 * Build a ticking-clock anchor for an in-play match, or null if we shouldn't tick.
 *
 * Each commentary play carries its match-clock seconds AND the wall-clock time it was logged,
 * so (wallclock - clock) is when the period started. Plays are sometimes logged late but never
 * early, so the EARLIEST estimate is the accurate one (probed: estimates agree within ~1s).
 */
export function buildClock(summary: Json, now = Date.now()): ClockAnchor | null {
  const status = summary.header?.competitions?.[0]?.status
  if (status?.type?.state !== 'in' || PAUSED.test(status.type.name ?? '')) return null

  const period = Number(status.period)
  if (!(period >= 1 && period <= 4)) return null
  const base = PERIOD_START[period - 1]

  const starts: number[] = []
  for (const c of summary.commentary ?? []) {
    const p = c.play
    const wall = Date.parse(p?.wallclock ?? '')
    const clockSec = Number(p?.clock?.value)
    if (p?.period?.number === period && !Number.isNaN(wall) && clockSec > base) {
      starts.push(wall - (clockSec - base) * 1000)
    }
  }
  if (starts.length === 0) return null
  const startedAtMs = Math.min(...starts)

  // Sanity check against ESPN's own minute label. That label is batched and lags the real clock by
  // up to ~1 min (probed live), so allow 2; beyond that (bad timestamp, dead feed) a static label
  // beats a confidently wrong clock.
  const shown = displayedMinute(status.displayClock)
  const ours = Math.ceil((base + (now - startedAtMs) / 1000) / 60)
  if (shown !== null && Math.abs(ours - shown) > 2) return null

  return { startedAtMs, offsetSec: base, periodEndSec: PERIOD_END[period - 1] }
}

export async function fetchMatchDetail(league: string, id: string, signal?: AbortSignal): Promise<MatchDetail> {
  const s = await getJson(`${SITE}/${league}/summary?event=${id}`, signal)
  const header = s.header
  if (!header?.competitions?.[0]) throw new Error('Match not found')
  const match = toMatch({ id, competitions: header.competitions, venue: s.gameInfo?.venue }, league)
  return {
    match, clock: buildClock(s), plays: toPlays(s), stats: toStats(s), lineups: toLineups(s),
    preview: toPreview(s, match.home.id, match.away.id),
  }
}

export async function fetchTables(slug: string, signal?: AbortSignal): Promise<Table[]> {
  const d = await getJson(`${STANDINGS}/${slug}/standings`, signal)
  return (d.children ?? []).map((g: Json): Table => {
    const rows = (g.standings?.entries ?? []).map((e: Json, i: number): TableRow => {
      const stat = (name: string) => Number(e.stats?.find((s: Json) => s.name === name)?.value ?? 0)
      const t = e.team ?? {}
      return {
        rank: stat('rank') || i + 1,
        teamId: String(t.id ?? ''),
        team: t.displayName ?? '',
        abbr: t.abbreviation ?? '',
        logo: logoOf(t),
        played: stat('gamesPlayed'),
        won: stat('wins'),
        drawn: stat('ties'),
        lost: stat('losses'),
        gf: stat('pointsFor'),
        ga: stat('pointsAgainst'),
        gd: stat('pointDifferential'),
        points: stat('points'),
        // ESPN occasionally ships malformed colors like '##B5E7CE'.
        zoneColor: typeof e.note?.color === 'string' ? e.note.color.replace(/^#+/, '#') : undefined,
        zoneNote: e.note?.description,
      }
    })
    rows.sort((a: TableRow, b: TableRow) => a.rank - b.rank)
    return { name: g.name ?? '', rows }
  })
}

// ---------- squad & players ----------

const POSITIONS: Record<string, Position> = { G: 'GK', D: 'DEF', M: 'MID', F: 'FWD' }

/** Look a stat up by ESPN's name across all of a player's stat categories. */
function statValue(athlete: Json, name: string): number | null {
  for (const c of athlete.statistics?.splits?.categories ?? []) {
    const s = c.stats?.find((x: Json) => x.name === name)
    if (s) return num(s.value)
  }
  return null
}

function toStatsBlock(a: Json, position: Position): PlayerStats | null {
  const apps = statValue(a, 'appearances')
  if (apps === null) return null // no record at all: do not invent zeros for academy call-ups
  const n = (name: string) => statValue(a, name) ?? 0
  // ESPN also fills saves/goalsConceded for outfield players (probed: Havertz "10 conceded"), which
  // would read as nonsense, so keep them for goalkeepers only.
  const keeper = position === 'GK'
  return {
    apps, goals: n('totalGoals'), assists: n('goalAssists'), yellow: n('yellowCards'), red: n('redCards'),
    shots: n('totalShots'), shotsOnTarget: n('shotsOnTarget'),
    saves: keeper ? n('saves') : 0, conceded: keeper ? n('goalsConceded') : 0,
  }
}

export function toPlayers(roster: Json): Player[] {
  const out: Player[] = []
  for (const a of roster.athletes ?? []) {
    const position = POSITIONS[a.position?.abbreviation]
    // A player we cannot place on the pitch or identify is not worth a half-broken row.
    if (!position || !a.id || !a.displayName) continue
    out.push({
      id: String(a.id),
      name: a.displayName,
      jersey: a.jersey ? String(a.jersey) : '',
      position,
      age: typeof a.age === 'number' ? a.age : null,
      dob: String(a.dateOfBirth ?? '').slice(0, 10),
      nationality: a.citizenship ?? '',
      flag: a.flag?.href,
      stats: toStatsBlock(a, position),
    })
  }
  return out
}

const SQUAD_TTL_MS = 60_000
let squadMemo: { at: number; promise: Promise<Player[]> } | null = null

/** Reject when THIS caller cancels, without touching the request other callers share. */
function untilAborted<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    promise.then(resolve, reject)
  })
}

/**
 * The roster payload is ~225KB and both the squad list and a player page need it, so reuse a
 * recent copy instead of downloading it twice when you tap a name. The shared request deliberately
 * takes NO abort signal: it is used by several callers, and one of them unmounting (React runs every
 * effect twice in dev) must not cancel it for the rest. Failures are never cached.
 */
export function fetchSquad(signal?: AbortSignal): Promise<Player[]> {
  if (!squadMemo || Date.now() - squadMemo.at >= SQUAD_TTL_MS) {
    const promise = getJson(`${SITE}/eng.1/teams/${ARSENAL_ID}/roster`).then(toPlayers)
    const entry = { at: Date.now(), promise }
    squadMemo = entry
    promise.catch(() => { if (squadMemo === entry) squadMemo = null })
  }
  return untilAborted(squadMemo.promise, signal)
}

// Club competitions we show. The overview feed also lists internationals, friendlies and pre-season
// cups for the same player, which would bury the numbers fans care about.
const CLUB_COMPETITION = /(English Premier League|Champions League|Carabao Cup|FA Cup)$/
// "2026-27 English Premier League" / "UEFA Champions League" -> "Premier League" / "Champions League", so the same
// competition reads identically in the season table and the recent-games list.
const cleanCompetition = (name: string) => name.replace(/^\d{4}(-\d{2})? /, '').replace(/^(English|UEFA) /, '')

export function toPlayerDetail(overview: Json, clubTeamId = ARSENAL_ID): PlayerDetail {
  const block = overview.statistics ?? {}
  const names: string[] = block.names ?? []
  const competitions: CompetitionLine[] = []
  for (const split of block.splits ?? []) {
    const name = String(split.displayName ?? '')
    if (!CLUB_COMPETITION.test(name)) continue
    const at = (stat: string) => num(split.stats?.[names.indexOf(stat)]) ?? 0
    competitions.push({
      name: cleanCompetition(name), starts: at('starts'), goals: at('totalGoals'), assists: at('goalAssists'),
      yellow: at('yellowCards'), red: at('redCards'), shots: at('totalShots'),
    })
  }

  const log = overview.gameLog ?? {}
  const meta: Json = log.events ?? {}
  const statBlock: Json = log.statistics?.[0] ?? {}
  const cols: string[] = statBlock.names ?? []
  const recent: RecentGame[] = []
  for (const row of statBlock.events ?? []) {
    const g = meta[row.eventId]
    // The log mixes in national-team games; the club filter is the team the row belongs to.
    if (!g || String(g.team?.id) !== clubTeamId) continue
    const col = (stat: string) => num(row.stats?.[cols.indexOf(stat)]) ?? 0
    const result = asResult(g.gameResult)
    if (!result) continue
    const app = String(row.stats?.[0] ?? '')
    recent.push({
      id: String(g.id), date: g.gameDate, opponent: g.opponent?.abbreviation ?? '', away: g.atVs === '@',
      score: String(g.score ?? ''), result, competition: cleanCompetition(String(g.leagueName ?? '')),
      role: app === 'Started' ? 'started' : app === 'Sub' ? 'sub' : 'unused',
      goals: col('totalGoals'), assists: col('goalAssists'), yellow: col('yellowCards'), red: col('redCards'),
    })
  }
  recent.sort((a, b) => b.date.localeCompare(a.date))
  return { competitions, recent }
}

export async function fetchPlayerDetail(id: string, signal?: AbortSignal): Promise<PlayerDetail> {
  const base = typeof window === 'undefined' ? 'https://site.web.api.espn.com/apis' : '/webapi'
  return toPlayerDetail(await getJson(`${base}/common/v3/sports/soccer/eng.1/athletes/${encodeURIComponent(id)}/overview`, signal))
}
