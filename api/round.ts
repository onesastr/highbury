// Vercel Function: GET /api/round?league=eng.1&event=401879209&date=2026-12-06
//
// "The other games this round", for the match page. ESPN has no round number in soccer and its scoreboard
// takes one day at a time (80KB each, and date ranges are rejected), so the server reads a week around the
// match, picks out the one round it belongs to, and sends back ~2KB. The phone never sees the other days.
//
// Self-contained on purpose: no relative runtime imports, so it bundles the same under Vercel, Vite's dev
// server (see vite.config.ts) and `node --test`.

const SCOREBOARD = 'https://site.api.espn.com/apis/site/v2/sports/soccer'
const DAYS_EACH_SIDE = 3
const TIMEOUT_MS = 8_000
// Kick-offs inside one round are never more than about a day and a half apart; the next round is days away.
const MAX_GAP_MS = 36 * 3_600_000
const USER_AGENT = 'Highbury/0.1 (personal Arsenal fan app)'

// Live scores should be fresh; the rest of the round hardly changes. Errors are never cached.
const CACHE_OK = 'public, max-age=15, s-maxage=30, stale-while-revalidate=300'
const CACHE_ERROR = 'no-store'

export type RoundState = 'pre' | 'in' | 'post'

export interface RoundSide {
  id: string
  name: string
  short: string
  abbr: string
  logo: string
  score: number | null
}

export interface RoundGame {
  id: string
  date: string // ISO
  state: RoundState
  statusText: string
  home: RoundSide
  away: RoundSide
}

export type RoundError =
  | { error: 'bad-request'; detail: string }
  | { error: 'unreachable' }
  | { error: 'no-match' }

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

const STATES = new Set<RoundState>(['pre', 'in', 'post'])

function toSide(c: Json): RoundSide {
  const t = c?.team ?? {}
  const n = c?.score === undefined || c?.score === null || c.score === '' ? NaN : Number(c.score)
  return {
    id: String(t.id ?? ''),
    name: t.displayName ?? '',
    short: t.shortDisplayName ?? t.displayName ?? '',
    abbr: t.abbreviation ?? '',
    logo: typeof t.logo === 'string' && t.logo.startsWith('http') ? t.logo : '',
    score: Number.isFinite(n) ? n : null,
  }
}

/** One scoreboard event as a game, or null when it is missing something we cannot do without. */
export function toGame(ev: Json): RoundGame | null {
  const comp = ev?.competitions?.[0]
  const home = (comp?.competitors ?? []).find((c: Json) => c.homeAway === 'home')
  const away = (comp?.competitors ?? []).find((c: Json) => c.homeAway === 'away')
  const state = comp?.status?.type?.state ?? ev?.status?.type?.state
  if (!ev?.id || !home || !away || !STATES.has(state) || !(comp.date ?? ev.date)) return null
  const h = toSide(home)
  const a = toSide(away)
  if (!h.id || !a.id) return null
  return {
    id: String(ev.id),
    date: String(comp.date ?? ev.date),
    state,
    statusText: String(comp?.status?.type?.shortDetail ?? ''),
    home: h,
    away: a,
  }
}

/**
 * The round `eventId` belongs to: walk outward through time from that match, taking each neighbouring game
 * until it is clearly a different round. A neighbour is a different round when a club in it has already been
 * taken (a midweek game, or next weekend) or when it kicks off more than 36 hours after the last game taken
 * on that side (a stray rescheduled fixture, or the next round after a quiet spell). Returns [] when the match
 * is not in the list.
 *
 * Known limit: a Monday-night game followed by a Tuesday-night game of the NEXT round, with no clubs in
 * common, would be read as one round. ESPN gives no round number for soccer to rule that out.
 */
export function pickRound(games: RoundGame[], eventId: string): RoundGame[] {
  const sorted = [...games].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const at = sorted.findIndex((g) => g.id === eventId)
  if (at < 0) return []

  const time = (i: number) => Date.parse(sorted[i].date)
  const taken = new Set([sorted[at].home.id, sorted[at].away.id])
  const round = [sorted[at]]
  let before = at - 1
  let after = at + 1
  let lastBefore = at // the game last taken on each side: the gap is measured from it
  let lastAfter = at

  while (before >= 0 || after < sorted.length) {
    // Whichever side is closer in time goes first, so a clash is found on the nearer side before the farther.
    const gapBefore = before >= 0 ? time(lastBefore) - time(before) : Infinity
    const gapAfter = after < sorted.length ? time(after) - time(lastAfter) : Infinity
    const takeBefore = gapBefore <= gapAfter
    const i = takeBefore ? before : after
    const g = sorted[i]
    const gap = takeBefore ? gapBefore : gapAfter
    if (gap > MAX_GAP_MS || taken.has(g.home.id) || taken.has(g.away.id)) {
      if (takeBefore) before = -1
      else after = sorted.length
      continue
    }
    taken.add(g.home.id)
    taken.add(g.away.id)
    round.push(g)
    if (takeBefore) { lastBefore = i; before-- } else { lastAfter = i; after++ }
  }
  return round.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
}

const yyyymmdd = (d: Date) => d.toISOString().slice(0, 10).replaceAll('-', '')

/** The seven day-codes around a date, e.g. for 2026-12-06: 20261203 ... 20261209. */
export function windowDays(date: string): string[] {
  const base = new Date(`${date}T12:00:00Z`)
  return Array.from({ length: DAYS_EACH_SIDE * 2 + 1 }, (_, i) => yyyymmdd(new Date(base.getTime() + (i - DAYS_EACH_SIDE) * 86_400_000)))
}

const reply = (body: unknown, status: number, cache: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
  })

async function readDay(league: string, day: string): Promise<Json[] | null> {
  try {
    const r = await fetch(`${SCOREBOARD}/${league}/scoreboard?dates=${day}`, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!r.ok) return null
    const j: Json = await r.json()
    return Array.isArray(j?.events) ? j.events : null
  } catch {
    return null
  }
}

export async function GET(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams
  const league = q.get('league') ?? ''
  const event = q.get('event') ?? ''
  const date = q.get('date') ?? ''
  // These end up in a URL we call, so only plain shapes get through.
  if (!/^[a-z0-9.]{2,30}$/.test(league)) return reply({ error: 'bad-request', detail: 'league' } satisfies RoundError, 400, CACHE_ERROR)
  if (!/^\d{3,12}$/.test(event)) return reply({ error: 'bad-request', detail: 'event' } satisfies RoundError, 400, CACHE_ERROR)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return reply({ error: 'bad-request', detail: 'date' } satisfies RoundError, 400, CACHE_ERROR)

  const days = windowDays(date)
  const results = await Promise.all(days.map((d) => readDay(league, d)))
  const failed = results.filter((r) => r === null).length
  if (failed === days.length) return reply({ error: 'unreachable' } satisfies RoundError, 502, CACHE_ERROR)

  // The same game can appear under two days when it kicks off close to midnight.
  const byId = new Map<string, RoundGame>()
  for (const events of results) for (const ev of events ?? []) {
    const g = toGame(ev)
    if (g) byId.set(g.id, g)
  }
  const round = pickRound([...byId.values()], event)
  if (round.length === 0) return reply({ error: 'no-match' } satisfies RoundError, 404, CACHE_ERROR)

  // `complete` is false when a day could not be read, so the page can say the list may be short.
  return reply({ games: round, complete: failed === 0, fetchedAt: new Date().toISOString() }, 200, CACHE_OK)
}
