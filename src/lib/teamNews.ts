// Client side of "who is out" for any Premier League club. The data comes from our own function,
// /api/availability?team=..., which reads the Fantasy Premier League feed (see api/availability.ts).
// No relative runtime imports other than apiFetch, so it runs under `node --test`.
import { apiFetch } from './apiFetch.ts'

const ENDPOINT = '/api/availability'

export type AbsenceStatus = 'injured' | 'doubtful' | 'suspended'

export interface Absence {
  name: string
  status: AbsenceStatus
  news: string // FPL's own words, e.g. "Hamstring injury - Expected back 13 Dec"
  chance: number | null // FPL's chance of playing the next round, 0-100, when it gives one
}

export interface ClubAbsences {
  club: string // FPL's name for it, e.g. "Spurs"
  players: Absence[]
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

const STATUSES = new Set(['injured', 'doubtful', 'suspended'])

export function describeTeamNewsFailure(httpStatus: number, body: Json): string {
  switch (body?.error) {
    case 'upstream': return `Fantasy Premier League answered ${body.status}`
    case 'unreachable': return "the server couldn't reach Fantasy Premier League"
    case 'bad-json': return 'Fantasy Premier League sent something unreadable'
    case 'no-team': return 'Fantasy Premier League has no data for this club right now'
    case 'bad-request': return 'the request was malformed'
    default: return `the injuries service answered ${httpStatus}`
  }
}

/** Validates every row: the reply crosses a network, and one bad row must not take the list down. */
export function parseTeamNews(body: Json): ClubAbsences {
  if (typeof body?.team !== 'string' || !Array.isArray(body?.players)) throw new Error('the injuries service sent an unexpected reply')
  const players = body.players.flatMap((p: Json): Absence[] => {
    if (!p || typeof p.name !== 'string' || p.name === '' || !STATUSES.has(p.status)) return []
    const chance = typeof p.chance === 'number' && p.chance >= 0 && p.chance <= 100 ? p.chance : null
    return [{ name: p.name, status: p.status, news: typeof p.news === 'string' ? p.news : '', chance }]
  })
  return { club: body.team, players }
}

/**
 * Who is out for a club, or null when FPL does not cover it (a club outside the Premier League). Null is
 * "no data", never "nobody is out": callers must say so.
 */
export async function fetchClubAbsences(espnName: string, signal?: AbortSignal): Promise<ClubAbsences | null> {
  const res = await apiFetch(`${ENDPOINT}?team=${encodeURIComponent(espnName)}`, signal)
  const body: Json = await res.json().catch(() => null)
  if (res.status === 404 && body?.error === 'unknown-team') return null
  if (!res.ok) throw new Error(describeTeamNewsFailure(res.status, body))
  return parseTeamNews(body)
}
