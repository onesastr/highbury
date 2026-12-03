// Client side of availability (injuries, suspensions). The data comes from our own function,
// /api/availability, which fetches the Fantasy Premier League feed server-side and trims it to
// Arsenal. ESPN's own injury feed is empty for soccer (probed: zero entries league-wide).
import type { Availability, AvailabilityStatus, Player } from './types'

const ENDPOINT = '/api/availability'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

const STATUSES = new Set<string>(['injured', 'doubtful', 'suspended', 'unavailable'])

/** Turns the function's error body into something a fan can read. Pure, so it is unit-tested. */
export function describeFailure(httpStatus: number, body: Json): string {
  switch (body?.error) {
    case 'upstream': return `the Premier League's data feed answered ${body.status}`
    case 'unreachable': return "couldn't reach the Premier League's data feed"
    case 'bad-json': return "the Premier League's data feed sent an unreadable reply"
    case 'no-team': return "the Premier League's data had no Arsenal squad in it"
    default: return `injury service answered ${httpStatus}`
  }
}

/**
 * The payload is the function's own output, but it still crosses a network: validate every row and
 * keep a joinable date of birth, or drop the row. Players are keyed by DOB because FPL and ESPN spell
 * names differently ("Bruno G." vs "Bruno Guimarães"; DOB matched 23/23 in probing).
 */
export function parseAvailability(payload: Json): Map<string, Availability> {
  if (!Array.isArray(payload?.players)) throw new Error('injury service sent an unexpected reply')
  const out = new Map<string, Availability>()
  for (const p of payload.players) {
    if (!p || typeof p.dob !== 'string' || !p.dob || !STATUSES.has(p.status)) continue
    out.set(p.dob, {
      status: p.status as AvailabilityStatus,
      news: typeof p.news === 'string' ? p.news : '',
      chance: typeof p.chance === 'number' ? p.chance : null,
      addedAt: typeof p.addedAt === 'string' ? p.addedAt : '',
    })
  }
  return out
}

/**
 * Availability by date of birth -> by ESPN player id. Anyone FPL still lists but ESPN's roster no
 * longer has (sold, loaned out) has nothing to attach to, so they drop out here by themselves.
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
  let res: Response
  try {
    res = await fetch(ENDPOINT, { signal })
  } catch (e) {
    if (signal?.aborted) throw e // a cancelled request is not a failure to report
    throw new Error('no connection to the Highbury server')
  }
  let body: Json
  try {
    body = await res.json()
  } catch {
    // An HTML page here usually means the route doesn't exist on this server at all.
    throw new Error(res.ok ? 'injury service sent an unreadable reply' : describeFailure(res.status, null))
  }
  if (!res.ok) throw new Error(describeFailure(res.status, body))
  return parseAvailability(body)
}
