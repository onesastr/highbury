// Vercel Function: GET /api/availability
//
// Fetches the Fantasy Premier League feed (~1.8MB, every player in the league) on the server and
// returns only Arsenal's injured/doubtful/suspended players (a few KB). The phone never downloads
// the big file, Vercel's CDN caches the answer for everyone, and when FPL misbehaves we can say WHY
// instead of the browser guessing from an opaque proxy failure.
//
// Self-contained on purpose: no relative runtime imports, so it bundles the same under Vercel,
// Vite's dev server (see vite.config.ts) and `node --test`.

const FPL_URL = 'https://fantasy.premierleague.com/api/bootstrap-static/'
const TEAM_NAME = 'Arsenal'
const TIMEOUT_MS = 8_000
const USER_AGENT = 'Highbury/0.1 (personal Arsenal fan app)'

// Successful answers are shared by the CDN for 5 minutes (stale copies served for an hour while it
// refreshes); errors are never cached, so one bad moment can't stick.
const CACHE_OK = 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600'
const CACHE_ERROR = 'no-store'

export type AvailabilityStatus = 'injured' | 'doubtful' | 'suspended' | 'unavailable'

export interface AvailabilityRow {
  dob: string // yyyy-mm-dd: the join key to ESPN's roster (names differ between the two feeds)
  status: AvailabilityStatus
  news: string
  chance: number | null
  addedAt: string
}

export type AvailabilityError =
  | { error: 'unreachable'; detail: string }
  | { error: 'upstream'; status: number }
  | { error: 'bad-json' }
  | { error: 'no-team' }

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

// FPL status codes: a available, d doubtful, i injured, s suspended, u unavailable (loan, sold, other), n not in squad.
const STATUS: Record<string, AvailabilityStatus> = {
  d: 'doubtful', i: 'injured', s: 'suspended', u: 'unavailable', n: 'unavailable',
}

/** Throws when the payload has no Arsenal: an empty list there would read as "everyone is fit". */
export function toAvailability(bootstrap: Json): AvailabilityRow[] {
  const team = (bootstrap?.teams ?? []).find((t: Json) => t.name === TEAM_NAME)
  if (!team || !Array.isArray(bootstrap?.elements)) throw new Error('no-team')

  const rows: AvailabilityRow[] = []
  for (const p of bootstrap.elements) {
    const status = STATUS[p.status]
    const dob = String(p.birth_date ?? '')
    if (p.team !== team.id || !status || !dob) continue
    rows.push({
      dob,
      status,
      news: String(p.news ?? ''),
      chance: typeof p.chance_of_playing_next_round === 'number' ? p.chance_of_playing_next_round : null,
      addedAt: String(p.news_added ?? ''),
    })
  }
  return rows
}

const reply = (body: unknown, status: number, cache: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
  })

const fail = (body: AvailabilityError) => reply(body, 502, CACHE_ERROR)

export async function GET(): Promise<Response> {
  let upstream: Response
  try {
    upstream = await fetch(FPL_URL, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (e) {
    return fail({ error: 'unreachable', detail: e instanceof Error ? e.name : 'unknown' })
  }
  if (!upstream.ok) return fail({ error: 'upstream', status: upstream.status })

  let json: Json
  try {
    json = await upstream.json()
  } catch {
    return fail({ error: 'bad-json' })
  }

  try {
    return reply({ players: toAvailability(json), fetchedAt: new Date().toISOString() }, 200, CACHE_OK)
  } catch {
    return fail({ error: 'no-team' })
  }
}
