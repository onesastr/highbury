// The ONLY file that knows ESPN's JSON shape. If ESPN changes (it's an unofficial API),
// or we swap providers, the damage stays in here.
import { summariseSeason } from './teamStats.ts'
import type {
  ClockAnchor, Broadcast, Competition, CompetitionLine, FormGame, FormResult, H2HGame, Lineup, Match, MatchDetail, MatchOdds, MatchState, OddsLine, Play, Player, PlayerDetail, PlayerStats, Position, PreviewData, PitchSpot, RecentGame, Side, TeamInfo, TeamPageData, StatRow, Table, TableRow,
} from './types'

export const ARSENAL_ID = '359'

export const COMPETITIONS: Competition[] = [
  { slug: 'eng.1', short: 'PL', name: 'Premier League' },
  { slug: 'uefa.champions', short: 'UCL', name: 'Champions League' },
  { slug: 'eng.league_cup', short: 'EFL', name: 'Carabao Cup' },
  { slug: 'eng.fa', short: 'FA', name: 'FA Cup' },
]
// Other clubs' domestic leagues and European cups, so a team page reads "La Liga", not "esp.1".
const OTHER_LEAGUES: Record<string, { short: string; name: string }> = {
  'esp.1': { short: 'LL', name: 'La Liga' },
  'ger.1': { short: 'BUN', name: 'Bundesliga' },
  'ita.1': { short: 'SA', name: 'Serie A' },
  'fra.1': { short: 'L1', name: 'Ligue 1' },
  'ned.1': { short: 'ERE', name: 'Eredivisie' },
  'por.1': { short: 'LP', name: 'Primeira Liga' },
  'uefa.europa': { short: 'UEL', name: 'Europa League' },
  'uefa.europa.conf': { short: 'UECL', name: 'Conference League' },
}
/** `label` is ESPN's own name for the competition (from the schedule feed): the fallback for leagues we do not list. */
export const competitionName = (slug: string, label?: string) =>
  COMPETITIONS.find((c) => c.slug === slug)?.name ?? OTHER_LEAGUES[slug]?.name ?? label ?? slug
export const competitionShort = (slug: string, label?: string) =>
  COMPETITIONS.find((c) => c.slug === slug)?.short ?? OTHER_LEAGUES[slug]?.short ?? label ?? slug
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
/** The dark-theme version of an ESPN crest address (the standard crests are navy on navy here). */
export const toDarkLogo = (href: string): string => href.replace('/teamlogos/soccer/500/', '/teamlogos/soccer/500-dark/')
const logoOf = (team: Json): string =>
  toDarkLogo(team?.logo ?? team?.logos?.find((l: Json) => l.rel?.includes('default'))?.href ?? team?.logos?.[0]?.href ?? '')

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

// ESPN abbreviates some outlets in the schedule feed ("Tele"); the summary feed spells them out.
const OUTLET_NAMES: Record<string, string> = { Tele: 'Telemundo' }

/** US listings, deduped, TV first. Empty until the broadcasters have been announced. */
export function toBroadcasts(raw: Json): Broadcast[] {
  const seen = new Set<string>()
  const out: Broadcast[] = []
  for (const b of Array.isArray(raw) ? raw : []) {
    const short: string = b?.media?.shortName ?? ''
    const name = String(b?.media?.name ?? OUTLET_NAMES[short] ?? short).trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    out.push({ name, stream: b.type?.shortName === 'STREAMING' || b.type?.slug === 'streaming' })
  }
  return out.sort((a, b) => Number(a.stream) - Number(b.stream))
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
    broadcasts: toBroadcasts(comp.broadcasts).length ? toBroadcasts(comp.broadcasts) : undefined,
    leagueLabel: typeof event.league?.name === 'string' ? event.league.name : undefined,
  }
}

const stateRank: Record<MatchState, number> = { pre: 0, in: 1, post: 2 }

/** Every match a club has across the given competitions: results + fixtures, deduped, soonest-first. */
export async function fetchTeamMatches(
  teamId: string, slugs: readonly string[], signal?: AbortSignal, { fixtures = true }: { fixtures?: boolean } = {},
): Promise<Match[]> {
  // `fixtures: false` skips the upcoming-games requests, halving the traffic when only results matter.
  const jobs = slugs.flatMap((slug) => [
    { slug, url: `${SITE}/${slug}/teams/${teamId}/schedule` },
    ...(fixtures ? [{ slug, url: `${SITE}/${slug}/teams/${teamId}/schedule?fixture=true` }] : []),
  ])
  const settled = await Promise.allSettled(jobs.map((j) => getJson(j.url, signal)))

  if (settled.every((s) => s.status === 'rejected')) {
    throw new Error('Could not reach ESPN. Check your connection.')
  }

  const byId = new Map<string, Match>()
  settled.forEach((s, i) => {
    if (s.status !== 'fulfilled') return
    for (const ev of s.value.events ?? []) {
      const m = toMatch(ev, jobs[i].slug)
      const prev = byId.get(m.id)
      if (!prev || stateRank[m.state] > stateRank[prev.state]) byId.set(m.id, m)
    }
  })
  return [...byId.values()].sort((a, b) => a.date.localeCompare(b.date))
}

/** Every Arsenal match across our four competitions. */
export const fetchArsenalMatches = (signal?: AbortSignal) => fetchTeamMatches(ARSENAL_ID, COMPETITIONS.map((c) => c.slug), signal)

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

// Pitch positions are only trusted for kinds checked against a real match (Brentford v Arsenal): every one of
// these is in the acting team's attacking frame. Fouls also carry coordinates, but whose frame they use is
// unclear (the row's team is the fouler, the spot may be the fouled player's), so they stay off the pitch.
const LOCATED_KINDS = new Set(['goal', 'shot-on-target', 'shot-off-target', 'shot-blocked', 'shot-hit-woodwork', 'corner-awarded', 'offside'])

const inRange = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100

function toSpot(play: Json): PitchSpot | undefined {
  if (!inRange(play?.fieldPositionX) || !inRange(play?.fieldPositionY)) return undefined
  const spot: PitchSpot = { x: play.fieldPositionX, y: play.fieldPositionY }
  if (inRange(play.fieldPosition2X) && inRange(play.fieldPosition2Y)) {
    spot.toX = play.fieldPosition2X
    spot.toY = play.fieldPosition2Y
  }
  return spot
}

export function toPlays(summary: Json): Play[] {
  // Commentary rows name their team but give no id, so look the id up from the match header.
  const idByName = new Map<string, string>()
  for (const c of summary.header?.competitions?.[0]?.competitors ?? []) {
    if (c.team?.displayName && c.team?.id !== undefined) idByName.set(c.team.displayName, String(c.team.id))
  }
  let period: number | undefined // whistle lines ("Second Half begins") have no period, so they inherit the last one seen
  const plays: Play[] = (summary.commentary ?? []).map((c: Json): Play => {
    const kind: string = c.play?.type?.type ?? 'commentary'
    const isGoal = goalKind(kind, Boolean(c.play?.scoringPlay))
    if (typeof c.play?.period?.number === 'number') period = c.play.period.number
    return {
      key: `c${c.sequence}`,
      minute: c.time?.displayValue ?? '',
      text: c.text ?? c.play?.text ?? '',
      kind,
      team: c.play?.team?.displayName,
      teamId: idByName.get(c.play?.team?.displayName),
      period,
      at: LOCATED_KINDS.has(kind) ? toSpot(c.play) : undefined,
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
  // The summary feed spells outlets out and is the fuller list; the header copy is the fallback.
  const broadcasts = toBroadcasts(s.broadcasts?.length ? s.broadcasts : header.competitions[0].broadcasts)
  if (broadcasts.length) match.broadcasts = broadcasts
  return {
    match, clock: buildClock(s), plays: toPlays(s), stats: toStats(s), lineups: toLineups(s),
    preview: toPreview(s, match.home.id, match.away.id),
    odds: match.state === 'pre' ? toOdds(s) : null,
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

// ---------- odds ----------

const americanToProbability = (ml: number) => (ml > 0 ? 100 / (ml + 100) : -ml / (-ml + 100))
const fmtAmerican = (ml: number) => (ml > 0 ? `+${ml}` : String(ml))

/**
 * Three-way (home / draw / away) prices as each bookmaker displays them, plus implied chances.
 * A bookmaker's prices add up to MORE than 100% (that surplus is its margin), so the chances are
 * rescaled to 100. Anything incomplete is skipped: a missing leg would make every chance wrong.
 * We only ever read prices. ESPN also ships affiliate bet-slip links; those are deliberately ignored.
 */
export function toOdds(summary: Json): MatchOdds | null {
  const lines: OddsLine[] = []
  let probs: [number, number, number] | null = null
  let total: MatchOdds['total']

  for (const o of Array.isArray(summary.odds) ? summary.odds : []) {
    const provider = String(o.provider?.name ?? '')
    const h = o.homeTeamOdds
    const a = o.awayTeamOdds
    const d = o.drawOdds
    if (!provider) continue

    // American-style feed (moneyLine numbers)
    if ([h?.moneyLine, d?.moneyLine, a?.moneyLine].every((v) => typeof v === 'number')) {
      lines.push({ provider, home: fmtAmerican(h.moneyLine), draw: fmtAmerican(d.moneyLine), away: fmtAmerican(a.moneyLine) })
      probs ??= [americanToProbability(h.moneyLine), americanToProbability(d.moneyLine), americanToProbability(a.moneyLine)]
      if (!total && typeof o.overUnder === 'number' && typeof o.overOdds === 'number' && typeof o.underOdds === 'number') {
        total = { line: o.overUnder, over: fmtAmerican(o.overOdds), under: fmtAmerican(o.underOdds), provider }
      }
      continue
    }
    // Fractional/decimal feed ({ summary: "11/4", value: 3.75 }). Quirk (probed): home and away carry
    // the price under `.odds`, but the draw carries it directly on `drawOdds`.
    const legs = [h?.odds, d?.odds ?? d, a?.odds]
    if (legs.every((l) => typeof l?.summary === 'string' && typeof l?.value === 'number' && l.value > 1)) {
      lines.push({ provider, home: legs[0].summary, draw: legs[1].summary, away: legs[2].summary })
      probs ??= [1 / legs[0].value, 1 / legs[1].value, 1 / legs[2].value]
    }
  }

  if (!probs || lines.length === 0) return null
  const sum = probs[0] + probs[1] + probs[2]
  const pct = (p: number) => Math.round((p / sum) * 100)
  const home = pct(probs[0])
  const away = pct(probs[2])
  // Rounding three numbers can total 99 or 101; park the difference on the draw, the least-watched leg.
  return { lines, chances: { home, away, draw: 100 - home - away }, total }
}

// ---------- other clubs ----------

export function toTeamInfo(json: Json): TeamInfo | null {
  const t = json?.team
  if (!t?.id || !t.displayName) return null
  return {
    id: String(t.id),
    name: t.displayName,
    short: t.shortDisplayName ?? t.displayName,
    logo: logoOf(t),
    league: String(t.defaultLeague?.slug ?? ''),
    standingSummary: String(t.standingSummary ?? ''),
  }
}

const EUROPE = ['uefa.champions', 'uefa.europa', 'uefa.europa.conf']

/** Competitions worth asking about for a club: its league, the European cups, and the English cups for English clubs. */
export const teamCompetitions = (domesticLeague: string): string[] => [
  ...new Set([domesticLeague, ...EUROPE, ...(domesticLeague === 'eng.1' ? ['eng.league_cup', 'eng.fa'] : [])].filter(Boolean)),
]

/**
 * Everything the team page shows. The club's identity and fixtures are essential (we throw without them);
 * the league table and squad stats are extras, so each fails alone and is reported in `missing`.
 */
export async function fetchTeamPage(id: string, signal?: AbortSignal): Promise<TeamPageData> {
  const info = toTeamInfo(await getJson(`${SITE}/all/teams/${encodeURIComponent(id)}`, signal))
  if (!info) throw new Error('Team not found')

  const [matches, tables, roster] = await Promise.allSettled([
    fetchTeamMatches(info.id, teamCompetitions(info.league), signal),
    info.league ? fetchTables(info.league, signal) : Promise.reject(new Error('no league')),
    info.league ? getJson(`${SITE}/${info.league}/teams/${info.id}/roster`, signal).then(toPlayers) : Promise.reject(new Error('no league')),
  ])
  if (matches.status === 'rejected') throw matches.reason

  const missing: string[] = []
  const standing = tables.status === 'fulfilled' ? tables.value.flatMap((t) => t.rows).find((r) => r.teamId === info.id) ?? null : null
  if (!standing) missing.push('league table')
  if (roster.status === 'rejected') missing.push('squad stats')

  return {
    info,
    matches: matches.value,
    season: summariseSeason(matches.value, info.id, info.league),
    standing,
    scorers: roster.status === 'fulfilled' ? roster.value : null,
    missing,
  }
}

// ---------- a club's results, shared between the match page's tabs ----------

const RESULTS_TTL_MS = 5 * 60_000
const resultsMemo = new Map<string, { at: number; promise: Promise<Match[]> }>()

/**
 * Every finished game of a club across its league, European cups and (for English clubs) domestic cups.
 * The match page asks for both clubs each time the Preview tab opens, so a recent copy is reused. The shared
 * request takes NO abort signal, because several callers can hold it and one unmounting must not cancel it
 * for the rest (the squad fetch learned this the hard way). Failures are never cached.
 */
export function fetchClubResults(id: string, signal?: AbortSignal): Promise<Match[]> {
  let entry = resultsMemo.get(id)
  if (!entry || Date.now() - entry.at > RESULTS_TTL_MS) {
    const promise = getJson(`${SITE}/all/teams/${encodeURIComponent(id)}`).then((j) => {
      const info = toTeamInfo(j)
      if (!info) throw new Error('Team not found')
      return fetchTeamMatches(info.id, teamCompetitions(info.league), undefined, { fixtures: false })
    })
    entry = { at: Date.now(), promise }
    resultsMemo.set(id, entry)
    const mine = entry
    promise.catch(() => { if (resultsMemo.get(id) === mine) resultsMemo.delete(id) })
  }
  return untilAborted(entry.promise, signal)
}

/** Clear the shared copies (tests need a cold start). */
export const clearClubResults = () => resultsMemo.clear()

/** The domestic leagues' tables are plain ones where "best attack in the league" is meaningful. */
export const isDomesticLeague = (slug: string) => /^[a-z]{3}\.1$/.test(slug)

/** Competitions with a table worth a tab: domestic leagues and the Champions League. */
export const hasTable = (slug: string) => isDomesticLeague(slug) || slug === 'uefa.champions'
