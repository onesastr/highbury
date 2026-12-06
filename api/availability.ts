// Vercel Function: GET /api/availability
//
// Fetches the Fantasy Premier League feed (~1.8MB, every player in the league) on the server and
// returns only what we need for Arsenal: who is injured/doubtful/suspended, plus each player's photo
// code (FPL's player code is the key to the Premier League's headshot images). The phone never downloads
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

export interface PhotoRow {
  dob: string // yyyy-mm-dd: the same join key as availability
  code: number // FPL player code; the image address is built from it on the client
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

/** Every Arsenal player FPL knows, available or not, so the squad page can show faces for the whole squad. */
export function toPhotos(bootstrap: Json): PhotoRow[] {
  const team = (bootstrap?.teams ?? []).find((t: Json) => t.name === TEAM_NAME)
  if (!team || !Array.isArray(bootstrap?.elements)) throw new Error('no-team')
  const rows: PhotoRow[] = []
  for (const p of bootstrap.elements) {
    const dob = String(p.birth_date ?? '')
    if (p.team === team.id && dob && Number.isInteger(p.code) && p.code > 0) rows.push({ dob, code: p.code })
  }
  return rows
}

// ---------- any Premier League club's absentees: GET /api/availability?team=Tottenham%20Hotspur ----------
//
// The match page shows who is out for BOTH clubs, so the same FPL feed answers for any club. ESPN and FPL
// name clubs differently ("Manchester City" v "Man City", "Tottenham Hotspur" v "Spurs"), so the club is
// matched by name here, on the server, and a name that matches nothing (a club from another league) is
// reported as such rather than as an empty "everyone is fit".

export interface TeamNewsRow {
  name: string
  status: 'injured' | 'doubtful' | 'suspended'
  news: string
  chance: number | null
  addedAt: string
}

export type TeamNewsError = AvailabilityError | { error: 'unknown-team' } | { error: 'bad-request' }

/** Only these three mean "might miss the next game". 'u' covers departures and loans ("Has joined Juventus"), which are not news here. */
const MISSING: Record<string, TeamNewsRow['status']> = { i: 'injured', d: 'doubtful', s: 'suspended' }
const SEVERITY: Record<TeamNewsRow['status'], number> = { suspended: 0, injured: 1, doubtful: 2 }

// FPL says "Spurs" and ESPN says "Tottenham Hotspur": the one club whose two names share no word.
const ALIASES: Record<string, string> = { 'tottenham hotspur': 'spurs' }

/** Lower case, no accents or punctuation, and the short forms FPL uses ("Man", "Utd", "Nottm"). */
export function normaliseClub(name: string): string {
  return String(name)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/['.]/g, '')
    .replace(/\b(afc|fc|and)\b/g, ' ')
    .replace(/\bmanchester\b/g, 'man')
    .replace(/\bunited\b/g, 'utd')
    .replace(/\bnottingham\b/g, 'nottm')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The one FPL team whose name's words are all in the ESPN name ("Newcastle" in "Newcastle United"); null if none or several. */
export function findFplTeam(teams: Json[], espnName: string): Json | null {
  const wanted = normaliseClub(ALIASES[normaliseClub(espnName)] ?? espnName)
  const words = new Set(wanted.split(' '))
  const hits = (teams ?? []).filter((t: Json) => {
    const own = normaliseClub(t.name).split(' ')
    return own.length > 0 && own.every((w) => words.has(w))
  })
  return hits.length === 1 ? hits[0] : null
}

/** "Bukayo Saka", "Xavi Simons", "Micky Van de Ven"; FPL's `known_name` where it has one ("Sávio"). */
export function displayName(p: Json): string {
  if (p.known_name) return String(p.known_name)
  const first = String(p.first_name ?? '').split(' ')[0]
  const web = String(p.web_name ?? '')
  if (!first) return web
  if (web === first) return `${first} ${String(p.second_name ?? '').split(' ')[0]}`.trim() // "Xavi" is both names
  return `${first} ${web}`
}

/** Throws when the club is not in the payload: an empty list there would read as "everyone is fit". */
export function toTeamNews(bootstrap: Json, espnName: string): { team: string; players: TeamNewsRow[] } {
  if (!Array.isArray(bootstrap?.teams) || !Array.isArray(bootstrap?.elements)) throw new Error('no-team')
  const team = findFplTeam(bootstrap.teams, espnName)
  if (!team) throw new Error('unknown-team')
  const players: TeamNewsRow[] = bootstrap.elements
    .filter((p: Json) => p.team === team.id && MISSING[p.status])
    .map((p: Json): TeamNewsRow => ({
      name: displayName(p),
      status: MISSING[p.status],
      news: String(p.news ?? ''),
      chance: typeof p.chance_of_playing_next_round === 'number' ? p.chance_of_playing_next_round : null,
      addedAt: String(p.news_added ?? ''),
    }))
    .sort((a: TeamNewsRow, b: TeamNewsRow) => SEVERITY[a.status] - SEVERITY[b.status] || a.name.localeCompare(b.name))
  return { team: team.name, players }
}

const reply = (body: unknown, status: number, cache: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
  })

const fail = (body: TeamNewsError) => reply(body, body.error === 'bad-request' ? 400 : 502, CACHE_ERROR)

export async function GET(req?: Request): Promise<Response> {
  const asked = req ? new URL(req.url).searchParams.get('team') : null
  if (asked !== null && (asked.trim() === '' || asked.length > 60)) return fail({ error: 'bad-request' })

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

  if (asked !== null) {
    try {
      return reply({ ...toTeamNews(json, asked), fetchedAt: new Date().toISOString() }, 200, CACHE_OK)
    } catch (e) {
      return e instanceof Error && e.message === 'unknown-team' ? reply({ error: 'unknown-team' } satisfies TeamNewsError, 404, CACHE_ERROR) : fail({ error: 'no-team' })
    }
  }

  try {
    return reply({ players: toAvailability(json), photos: toPhotos(json), fetchedAt: new Date().toISOString() }, 200, CACHE_OK)
  } catch {
    return fail({ error: 'no-team' })
  }
}
