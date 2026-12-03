// Vercel Function: GET /api/matchlog
//
// Builds every Arsenal player's game-by-game log for the season, across all competitions.
//
// Why a function: ESPN's per-player game log only covers the Premier League, and it cannot tell "played
// and did nothing" from "was not in the squad". The match lineups can: each finished match lists the
// matchday 20 with started / subbed-in flags and the player's stats for THAT match. Reading ~20 lineups
// (400KB each) in a browser would be absurd, so we do it here, once, and the CDN keeps the ~30KB answer
// for everyone. Finished matches never change, so parsed results are also memoised per warm instance.
//
// Self-contained on purpose (no relative runtime imports): it must bundle the same under Vercel, Vite's
// dev server and `node --test`.

const BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer'
const ARSENAL_ID = '359'
const USER_AGENT = 'Highbury/0.1 (personal Arsenal fan app)'
const TIMEOUT_MS = 10_000

const LEAGUES = [
  { slug: 'eng.1', name: 'Premier League' },
  { slug: 'uefa.champions', name: 'Champions League' },
  { slug: 'eng.league_cup', name: 'Carabao Cup' },
  { slug: 'eng.fa', name: 'FA Cup' },
] as const

// A complete answer is shared by the CDN for an hour (matches finish a few times a week). A partial one is
// only trusted for a minute, so a hiccup upstream heals quickly without everyone re-triggering 20 fetches.
const CACHE_COMPLETE = 'public, max-age=60, s-maxage=3600, stale-while-revalidate=86400'
const CACHE_PARTIAL = 'public, max-age=0, s-maxage=60'
const CACHE_ERROR = 'no-store'

export type LogRole = 'started' | 'sub' | 'unused'

export interface LogMatch {
  id: string
  league: string
  competition: string
  date: string
  opponent: string
  away: boolean
  score: string // goals for-against, Arsenal first
  result: 'W' | 'D' | 'L'
}

export interface LogEntry {
  role: LogRole
  goals: number
  assists: number
  shots: number
  yellow: number
  red: number
  saves: number
  conceded: number
}

export interface MatchLogBody {
  matches: LogMatch[] // newest first
  players: Record<string, Record<string, LogEntry>> // playerId -> matchId -> entry (absent = not in the matchday 20)
  failed: number // finished matches we could not read; the answer is partial when > 0
  fetchedAt: string
}

export type MatchLogError =
  | { error: 'unreachable'; detail: string }
  | { error: 'upstream'; status: number }
  | { error: 'no-matches' }

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

export interface ParsedMatch {
  match: LogMatch
  entries: Record<string, LogEntry>
}

/** One finished match's summary -> the match (from Arsenal's side) plus every Arsenal player's line. Throws on anything unusable. */
export function parseMatch(summary: Json, league: string, competition: string, eventId: string): ParsedMatch {
  const comp = summary?.header?.competitions?.[0]
  const sides: Json[] = comp?.competitors ?? []
  const us = sides.find((c) => String(c.team?.id) === ARSENAL_ID)
  const them = sides.find((c) => String(c.team?.id) !== ARSENAL_ID)
  if (!comp || !us || !them) throw new Error('no-arsenal')

  const roster: Json[] | undefined = (summary.rosters ?? []).find((r: Json) => String(r.team?.id) === ARSENAL_ID)?.roster
  if (!Array.isArray(roster)) throw new Error('no-roster')

  const entries: Record<string, LogEntry> = {}
  for (const p of roster) {
    const id = String(p.athlete?.id ?? '')
    if (!id) continue
    const stat = (name: string) => num(p.stats?.find((s: Json) => s.name === name)?.value)
    entries[id] = {
      // Probed: starters have subbedIn=false (a replaced starter has subbedOut=true), so the flags never overlap
      // in real data. If a feed ever sent both, a starter is a starter.
      role: p.starter ? 'started' : p.subbedIn ? 'sub' : 'unused',
      goals: stat('totalGoals'), assists: stat('goalAssists'), shots: stat('totalShots'),
      yellow: stat('yellowCards'), red: stat('redCards'), saves: stat('saves'), conceded: stat('goalsConceded'),
    }
  }

  // `winner` also covers cup ties settled on penalties, where the scores alone would read as a draw.
  const result = us.winner ? 'W' : them.winner ? 'L' : 'D'
  return {
    match: {
      id: eventId, league, competition, date: String(comp.date ?? ''),
      opponent: them.team?.abbreviation ?? '', away: us.homeAway === 'away',
      score: `${num(us.score)}-${num(them.score)}`, result,
    },
    entries,
  }
}

/** Pure assembly, separate from the network so it can be tested: newest match first, players keyed by id. */
export function assemble(parsed: ParsedMatch[], failed: number, fetchedAt: string): MatchLogBody {
  const matches = parsed.map((p) => p.match).sort((a, b) => b.date.localeCompare(a.date))
  const players: MatchLogBody['players'] = {}
  for (const { match, entries } of parsed) {
    for (const [playerId, entry] of Object.entries(entries)) (players[playerId] ??= {})[match.id] = entry
  }
  return { matches, players, failed, fetchedAt }
}

// Finished matches are immutable, so a parsed one is good for the life of the instance.
const memo = new Map<string, ParsedMatch>()

/** Test hook: lets a test start from a cold instance instead of depending on test order. */
export const clearMatchMemo = () => memo.clear()

async function getJson(url: string): Promise<Json> {
  const res = await fetch(url, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw Object.assign(new Error(`status ${res.status}`), { status: res.status })
  return res.json()
}

const reply = (body: unknown, status: number, cache: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
  })

export async function GET(): Promise<Response> {
  const schedules = await Promise.allSettled(LEAGUES.map((l) => getJson(`${BASE}/${l.slug}/teams/${ARSENAL_ID}/schedule`)))

  // Which finished matches exist. A league whose schedule fails is simply missing, and counted below.
  const wanted: { id: string; league: string; competition: string }[] = []
  let scheduleFailures = 0
  schedules.forEach((s, i) => {
    if (s.status === 'rejected') { scheduleFailures++; return }
    for (const ev of s.value.events ?? []) {
      if (ev.competitions?.[0]?.status?.type?.state === 'post') {
        wanted.push({ id: String(ev.id), league: LEAGUES[i].slug, competition: LEAGUES[i].name })
      }
    }
  })

  if (scheduleFailures === LEAGUES.length) {
    const first = schedules[0] as PromiseRejectedResult
    const status = (first.reason as { status?: number })?.status
    const body: MatchLogError = status
      ? { error: 'upstream', status }
      : { error: 'unreachable', detail: first.reason instanceof Error ? first.reason.name : 'unknown' }
    return reply(body, 502, CACHE_ERROR)
  }
  if (wanted.length === 0) return reply({ error: 'no-matches' } satisfies MatchLogError, 502, CACHE_ERROR)

  const results = await Promise.allSettled(
    wanted.map(async (w): Promise<ParsedMatch> => {
      const key = `${w.league}:${w.id}`
      const hit = memo.get(key)
      if (hit) return hit
      const parsed = parseMatch(await getJson(`${BASE}/${w.league}/summary?event=${w.id}`), w.league, w.competition, w.id)
      memo.set(key, parsed)
      return parsed
    }),
  )

  const parsed = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  const failed = results.length - parsed.length + scheduleFailures
  if (parsed.length === 0) return reply({ error: 'no-matches' } satisfies MatchLogError, 502, CACHE_ERROR)

  return reply(assemble(parsed, failed, new Date().toISOString()), 200, failed === 0 ? CACHE_COMPLETE : CACHE_PARTIAL)
}
