// Availability (injuries, suspensions) from the Fantasy Premier League API. ESPN's injury feed is
// empty for soccer (probed: zero entries league-wide), and FPL publishes news with return dates.
// Unofficial and unlicensed like ESPN's feed, so this file is the one place that knows its shape.
import type { Availability, AvailabilityStatus, Player } from './types'

const ARSENAL_FPL_NAME = 'Arsenal'
const BASE = typeof window === 'undefined' ? 'https://fantasy.premierleague.com/api' : '/fpl'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

// FPL status codes: a available, d doubtful, i injured, s suspended, u unavailable (loan, sold, other), n not in squad.
const STATUS: Record<string, AvailabilityStatus> = { d: 'doubtful', i: 'injured', s: 'suspended', u: 'unavailable', n: 'unavailable' }

/** Players with a non-available status, keyed by date of birth. */
export function toAvailability(bootstrap: Json): Map<string, Availability> {
  const team = (bootstrap.teams ?? []).find((t: Json) => t.name === ARSENAL_FPL_NAME)
  const out = new Map<string, Availability>()
  if (!team) return out
  for (const p of bootstrap.elements ?? []) {
    const status = STATUS[p.status]
    const dob = String(p.birth_date ?? '')
    if (p.team !== team.id || !status || !dob) continue
    out.set(dob, {
      status,
      news: String(p.news ?? ''),
      chance: typeof p.chance_of_playing_next_round === 'number' ? p.chance_of_playing_next_round : null,
      addedAt: String(p.news_added ?? ''),
    })
  }
  return out
}

/**
 * FPL and ESPN spell names differently ("Bruno G." vs "Bruno Guimarães"; probed: name matching missed
 * him), but date of birth is exact and unique within a squad. A bonus: FPL still lists players who
 * have since left. They have no match in the current ESPN roster, so they drop out here by themselves.
 */
export function attachAvailability(players: Player[], availability: Map<string, Availability>): Map<string, Availability> {
  const byPlayer = new Map<string, Availability>()
  for (const p of players) {
    const a = p.dob ? availability.get(p.dob) : undefined
    if (a) byPlayer.set(p.id, a)
  }
  return byPlayer
}

export async function fetchAvailability(signal?: AbortSignal): Promise<Map<string, Availability>> {
  const res = await fetch(`${BASE}/bootstrap-static/`, { signal })
  if (!res.ok) throw new Error(`FPL ${res.status}`)
  return toAvailability(await res.json())
}
