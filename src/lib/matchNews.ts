// Stories about one match, picked from the news we already fetch for the News tab. Pure, type-only
// imports, so it runs under `node --test`.
//
// Every source is an Arsenal feed, so a story that names the opponent in its headline is nearly always
// about this fixture. "Nearly": a roundup like "Arsenal, Chelsea and Spurs await next" also names them,
// so real match coverage (previews, "v", live blogs) is ranked above passing mentions.
import type { NewsItem } from './news'
import type { Match } from './types'

const ARSENAL_ID = '359' // the one club whose feeds these are

const DAY_MS = 86_400_000
const BEFORE_KICKOFF_MS = 7 * DAY_MS
const AFTER_KICKOFF_MS = 2 * DAY_MS
const MAX_STORIES = 5

// What fans call clubs, beyond the name ESPN gives. Keyed by the normalised ESPN name.
const NICKNAMES: Record<string, string[]> = {
  'tottenham hotspur': ['Spurs'],
  'manchester city': ['Man City'],
  'manchester united': ['Man United', 'Man Utd'],
  'wolverhampton wanderers': ['Wolves'],
  'nottingham forest': ["Nott'm Forest", 'Nottm Forest'],
  'brighton & hove albion': ['Brighton'],
  'west ham united': ['West Ham'],
  'newcastle united': ['Newcastle'],
}
// Endings that fans drop ("Newcastle United" -> "Newcastle"), unless what is left is a city shared by two clubs.
const DROPPABLE_ENDING = /\s+(united|city|town|hotspur|albion|wanderers|athletic|rovers|fc|afc)$/i
const SHARED_NAMES = new Set(['manchester', 'sheffield', 'birmingham'])

const strip = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Names a headline might use for a club: the full name, ESPN's short name, the name minus "United/City/...", and nicknames. */
export function clubAliases(name: string, short: string): string[] {
  const out = new Set<string>()
  const add = (s: string) => {
    const t = strip(s).replace(/^afc\s+/i, '').trim()
    if (t.length >= 4) out.add(t)
  }
  for (const n of [name, short]) {
    add(n)
    const bare = n.replace(DROPPABLE_ENDING, '')
    if (bare !== n && !SHARED_NAMES.has(bare.toLowerCase())) add(bare)
  }
  for (const nick of NICKNAMES[name.toLowerCase()] ?? []) add(nick)
  return [...out]
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** One regex for a set of aliases: whole words only, so "Spurs" does not match "Spursy" or "responses". */
const anyOf = (aliases: string[]) => new RegExp(`(?<![\\p{L}])(?:${aliases.map(escape).join('|')})(?![\\p{L}])`, 'iu')

// Words that mark a story as being about a fixture rather than just naming a club.
const MATCH_WORDS = /\b(vs?\.?|clash|derby|preview|predicted|team news|line-?ups?|confirmed|live|player ratings|reaction|report)\b/i

/** Stories for this match, best first, at most five. Empty when neither side is Arsenal (these feeds say nothing about other fixtures). */
export function newsForMatch(items: NewsItem[], match: Match, now: number): NewsItem[] {
  const mine = match.home.id === ARSENAL_ID ? match.home : match.away.id === ARSENAL_ID ? match.away : null
  if (!mine) return []
  const opponent = mine === match.home ? match.away : match.home
  const kickoff = Date.parse(match.date)
  if (!Number.isFinite(kickoff)) return []

  const opp = anyOf(clubAliases(opponent.name, opponent.short))
  const arsenal = anyOf(clubAliases(mine.name || 'Arsenal', mine.short || 'Arsenal').concat('Gunners'))

  return items
    .filter((n) => n.published <= now && n.published >= kickoff - BEFORE_KICKOFF_MS && n.published <= kickoff + AFTER_KICKOFF_MS)
    .filter((n) => opp.test(strip(n.title)))
    .map((n) => ({ n, rank: (MATCH_WORDS.test(n.title) ? 2 : 0) + (arsenal.test(strip(n.title)) ? 1 : 0) }))
    .sort((a, b) => b.rank - a.rank || b.n.published - a.n.published)
    .slice(0, MAX_STORIES)
    .map((x) => x.n)
}
