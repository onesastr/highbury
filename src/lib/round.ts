// Client side of "other games this round". The data comes from our own function, /api/round, which reads a
// week of ESPN scoreboards and keeps just this match's round (see api/round.ts). No relative runtime
// imports other than apiFetch, so it runs under `node --test`.
import { apiFetch } from './apiFetch.ts'
import { toDarkLogo } from './espn.ts'
import type { Match, RoundGame, RoundInfo, RoundSide } from './types'

const ENDPOINT = '/api/round'
const STATES = new Set(['pre', 'in', 'post'])

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

export function describeRoundFailure(httpStatus: number, body: Json): string {
  switch (body?.error) {
    case 'unreachable': return "the server couldn't reach ESPN"
    case 'no-match': return 'ESPN has no scoreboard entry for this match'
    case 'bad-request': return 'the round request was malformed'
    default: return `round service answered ${httpStatus}`
  }
}

function toSide(raw: Json): RoundSide | null {
  if (!raw || typeof raw.id !== 'string' || raw.id === '') return null
  const score = typeof raw.score === 'number' && Number.isFinite(raw.score) && raw.score >= 0 ? raw.score : null
  return {
    id: raw.id,
    name: String(raw.name ?? ''),
    short: String(raw.short ?? raw.name ?? ''),
    abbr: String(raw.abbr ?? ''),
    logo: typeof raw.logo === 'string' && /^https?:\/\//.test(raw.logo) ? toDarkLogo(raw.logo) : '',
    score,
  }
}

/** Validates every game: one malformed row is dropped rather than taking the page down. */
export function parseRound(body: Json): RoundInfo {
  if (!Array.isArray(body?.games)) throw new Error('round service sent an unexpected reply')
  const games = body.games.flatMap((g: Json): RoundGame[] => {
    const home = toSide(g?.home)
    const away = toSide(g?.away)
    if (!g || typeof g.id !== 'string' || typeof g.date !== 'string' || !STATES.has(g.state) || !home || !away) return []
    return [{ id: g.id, date: g.date, state: g.state, statusText: String(g.statusText ?? ''), home, away }]
  })
  return { games, complete: body.complete === true }
}

export async function fetchRound(match: Match, signal?: AbortSignal): Promise<RoundInfo> {
  const params = new URLSearchParams({ league: match.league, event: match.id, date: match.date.slice(0, 10) })
  const res = await apiFetch(`${ENDPOINT}?${params}`, signal)
  const body: Json = await res.json().catch(() => null)
  if (!res.ok) throw new Error(describeRoundFailure(res.status, body))
  return parseRound(body)
}
