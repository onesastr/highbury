// Client side of the full match log. The data comes from our own function, /api/matchlog, which reads
// every finished Arsenal lineup server-side (see api/matchlog.ts for why). No relative runtime imports,
// so it runs under `node --test`.
import { apiFetch } from './apiFetch.ts'
import type { LogEntry, LogMatch, LogRole, MatchLog } from './types'

const ENDPOINT = '/api/matchlog'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

const ROLES = new Set(['started', 'sub', 'unused'])
const RESULTS = new Set(['W', 'D', 'L'])

export function describeLogFailure(httpStatus: number, body: Json): string {
  switch (body?.error) {
    case 'upstream': return `ESPN answered ${body.status}`
    case 'unreachable': return "the match log couldn't reach ESPN"
    case 'no-matches': return 'ESPN has no finished matches to build a log from yet'
    default: return `match log service answered ${httpStatus}`
  }
}

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)

function toMatch(raw: Json): LogMatch | null {
  if (!raw || typeof raw.id !== 'string' || typeof raw.league !== 'string' || typeof raw.date !== 'string' || !RESULTS.has(raw.result)) return null
  return {
    id: raw.id, league: raw.league, competition: String(raw.competition ?? ''), date: raw.date,
    opponent: String(raw.opponent ?? ''), away: raw.away === true, score: String(raw.score ?? ''), result: raw.result,
  }
}

function toEntry(raw: Json): LogEntry | null {
  if (!raw || !ROLES.has(raw.role)) return null
  return {
    role: raw.role, goals: count(raw.goals), assists: count(raw.assists), shots: count(raw.shots),
    yellow: count(raw.yellow), red: count(raw.red), saves: count(raw.saves), conceded: count(raw.conceded),
  }
}

/** Validates every row: the reply crosses a network, and one bad row must not take the page down. */
export function parseMatchLog(body: Json): MatchLog {
  if (!Array.isArray(body?.matches) || typeof body?.players !== 'object' || body.players === null) {
    throw new Error('match log service sent an unexpected reply')
  }
  const matches = body.matches.map(toMatch).filter((m: LogMatch | null): m is LogMatch => m !== null)
  const known = new Set(matches.map((m: LogMatch) => m.id))
  const byPlayer = new Map<string, Map<string, LogEntry>>()
  for (const [playerId, perMatch] of Object.entries<Json>(body.players)) {
    if (!perMatch || typeof perMatch !== 'object') continue
    const rows = new Map<string, LogEntry>()
    for (const [matchId, raw] of Object.entries<Json>(perMatch)) {
      const entry = toEntry(raw)
      if (entry && known.has(matchId)) rows.set(matchId, entry)
    }
    if (rows.size > 0) byPlayer.set(playerId, rows)
  }
  return { matches, byPlayer, failed: count(body.failed) }
}

export async function fetchMatchLog(signal?: AbortSignal): Promise<MatchLog> {
  const res = await apiFetch(ENDPOINT, signal)
  let body: Json
  try {
    body = await res.json()
  } catch {
    // HTML here usually means the route does not exist on this server at all.
    throw new Error(res.ok ? 'match log service sent an unreadable reply' : describeLogFailure(res.status, null))
  }
  if (!res.ok) throw new Error(describeLogFailure(res.status, body))
  return parseMatchLog(body)
}

export interface LogRow {
  match: LogMatch
  /** What the player did; `out` = not in the matchday squad of 20. */
  role: LogRole
  entry: LogEntry | null
}

/** One row per Arsenal match, newest first, so a game the player missed is visible as such instead of absent. */
export function buildLogRows(log: MatchLog, playerId: string): LogRow[] {
  const mine = log.byPlayer.get(playerId)
  return log.matches.map((match) => {
    const entry = mine?.get(match.id) ?? null
    return { match, role: entry?.role ?? 'out', entry }
  })
}

export interface LogTotals {
  apps: number
  starts: number
  goals: number
  assists: number
  yellow: number
  red: number
  saves: number
  conceded: number
}

/**
 * A player "appeared" if they started or came on; sitting on the bench does not count.
 * ESPN fills saves/goals-conceded for outfield players too (probed: Havertz "13 conceded"), so those two
 * are only counted for goalkeepers.
 */
export function summariseLog(rows: LogRow[], keeper: boolean): LogTotals {
  const t: LogTotals = { apps: 0, starts: 0, goals: 0, assists: 0, yellow: 0, red: 0, saves: 0, conceded: 0 }
  for (const { entry } of rows) {
    if (!entry) continue
    if (entry.role === 'started') t.starts++
    if (entry.role === 'started' || entry.role === 'sub') t.apps++
    t.goals += entry.goals
    t.assists += entry.assists
    t.yellow += entry.yellow
    t.red += entry.red
    if (keeper) {
      t.saves += entry.saves
      t.conceded += entry.conceded
    }
  }
  return t
}
