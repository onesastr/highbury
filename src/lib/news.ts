// News aggregation. Unlike espn.ts this deliberately knows several providers: each entry in
// SOURCES owns its URL and its normalizer, so adding or dropping an outlet is one object.
// We only ever store headline, a short plain-text teaser, a thumbnail URL and the link back
// to the publisher. We never render publisher HTML and never copy full article bodies.

import { sharedRequests } from './shared.ts'

export type NewsGroup = 'press' | 'fans'
export type NewsTopic = 'transfers' | 'general'
export type NewsKind = 'article' | 'video' | 'podcast'

export interface NewsItem {
  id: string
  title: string
  summary: string
  url: string
  image?: string
  source: string // display name, e.g. "BBC Sport"
  group: NewsGroup
  published: number // epoch ms
  topic: NewsTopic
  kind: NewsKind
}

interface Source {
  name: string
  group: NewsGroup
  // Same-origin path; the dev/preview proxy (vite.config.ts) and Vercel rewrite (vercel.json) forward it.
  url: string
  parse: (body: string, source: Source) => NewsItem[]
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

const SUMMARY_MAX = 200
const MAX_ITEMS = 60
const FETCH_TIMEOUT_MS = 10_000

// ---------- helpers ----------

// Feeds are third-party input: only http(s) URLs may reach an href/src (blocks `javascript:`).
const safeUrl = (raw: string | null | undefined): string | undefined => {
  if (!raw) return undefined
  try {
    const u = new URL(raw.trim())
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined
  } catch {
    return undefined
  }
}

// Descriptions arrive as plain text, HTML fragments, or HTML-escaped HTML. Parsing into an inert
// document and reading textContent is the safe way to strip markup and decode entities.
function toPlainText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return (doc.body.textContent ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\s*The post .+? appeared first on .+$/i, '') // WordPress boilerplate
    .trim()
}

function teaser(html: string): string {
  const text = toPlainText(html)
  if (text.length <= SUMMARY_MAX) return text
  const cut = text.slice(0, SUMMARY_MAX)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 120 ? cut.lastIndexOf(' ') : SUMMARY_MAX)}…`
}

// Keyword heuristic, not an editorial tag: good enough to power a "Transfers" filter, and
// it errs toward missing a story over mislabelling one (hence the word boundaries).
const TRANSFER_RE =
  /\b(transfers?|signs?|signing|signings|bids?|loan|loans|linked|january window|summer window|medical|release clause|[£€]\d+(\.\d+)?m|agent|contract|deadline day)\b/i
const classify = (title: string, extra = ''): NewsTopic =>
  TRANSFER_RE.test(`${title} ${extra}`) ? 'transfers' : 'general'

const urlKey = (url: string) => {
  const u = new URL(url)
  return `${u.host}${u.pathname}`.replace(/\/$/, '')
}

// ---------- normalizers ----------

function parseRss(body: string, source: Source): NewsItem[] {
  const doc = new DOMParser().parseFromString(body, 'text/xml')
  if (doc.querySelector('parsererror')) throw new Error(`${source.name}: feed is not valid XML`)

  const text = (el: Element, tag: string) => el.getElementsByTagName(tag)[0]?.textContent ?? ''
  const out: NewsItem[] = []

  for (const item of Array.from(doc.getElementsByTagName('item'))) {
    const title = toPlainText(text(item, 'title'))
    const url = safeUrl(text(item, 'link'))
    const published = Date.parse(text(item, 'pubDate'))
    if (!title || !url || Number.isNaN(published)) continue

    const categories = Array.from(item.getElementsByTagName('category')).map((c) => c.textContent ?? '')
    const encoded = text(item, 'content:encoded')
    const enclosure = item.getElementsByTagName('enclosure')[0]

    // Image candidates, best first. BBC only offers a 240px thumb but the same CDN path serves larger sizes.
    const mediaUrl =
      item.getElementsByTagName('media:content')[0]?.getAttribute('url') ??
      item.getElementsByTagName('media:thumbnail')[0]?.getAttribute('url') ??
      /<img[^>]+src=["']([^"']+)["']/i.exec(encoded)?.[1]
    const image = safeUrl(mediaUrl?.replace('/ace/standard/240/', '/ace/standard/624/'))

    out.push({
      id: `${source.name}:${urlKey(url)}`,
      title,
      summary: teaser(text(item, 'description') || encoded),
      url,
      image,
      source: source.name,
      group: source.group,
      published,
      topic: classify(title, categories.join(' ')),
      kind: enclosure?.getAttribute('type')?.startsWith('audio/') ? 'podcast' : 'article',
    })
  }
  return out
}

function parseEspn(body: string, source: Source): NewsItem[] {
  const json: Json = JSON.parse(body)
  const out: NewsItem[] = []
  for (const a of json.articles ?? []) {
    const url = safeUrl(a.links?.web?.href)
    const published = Date.parse(a.published)
    if (!a.headline || !url || Number.isNaN(published)) continue
    // `Media` entries are video clips; their image has no `type`, so take any image with a width.
    const img = (a.images ?? []).find((i: Json) => i.url && i.width)
    out.push({
      id: `${source.name}:${urlKey(url)}`,
      title: String(a.headline),
      summary: teaser(a.description ?? ''),
      url,
      image: safeUrl(img?.url),
      source: source.name,
      group: source.group,
      published,
      topic: classify(a.headline),
      kind: a.type === 'Media' ? 'video' : 'article',
    })
  }
  return out
}

// ---------- registry ----------

export const SOURCES: Source[] = [
  { name: 'ESPN', group: 'press', url: '/espn/site/v2/sports/soccer/eng.1/news?team=359&limit=30', parse: parseEspn },
  { name: 'BBC Sport', group: 'press', url: '/feeds/bbc', parse: parseRss },
  { name: 'football.london', group: 'press', url: '/feeds/football-london', parse: parseRss },
  { name: 'Arseblog', group: 'fans', url: '/feeds/arseblog', parse: parseRss },
  { name: 'Just Arsenal', group: 'fans', url: '/feeds/justarsenal', parse: parseRss },
  { name: 'Arsenal Insider', group: 'fans', url: '/feeds/arsenalinsider', parse: parseRss },
]

export interface NewsResult {
  items: NewsItem[]
  failed: string[] // sources that errored, so the UI can say "3 of 6 sources loaded" instead of lying
}

async function fetchSource(source: Source, signal?: AbortSignal): Promise<NewsItem[]> {
  const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS)
  const res = await fetch(source.url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  if (!res.ok) throw new Error(`${source.name} ${res.status}`)
  return source.parse(await res.text(), source)
}

export async function fetchNews(signal?: AbortSignal): Promise<NewsResult> {
  const settled = await Promise.allSettled(SOURCES.map((s) => fetchSource(s, signal)))
  signal?.throwIfAborted()

  const failed = SOURCES.filter((_, i) => settled[i].status === 'rejected').map((s) => s.name)
  if (failed.length === SOURCES.length) throw new Error('Could not reach any news source')

  const now = Date.now()
  const byId = new Map<string, NewsItem>()
  for (const r of settled) {
    if (r.status !== 'fulfilled') continue
    for (const n of r.value) {
      // A publisher clock a few minutes ahead should not pin an item to the top forever.
      if (n.published < now + 10 * 60_000) byId.set(n.id, n)
    }
  }
  const items = [...byId.values()].sort((a, b) => b.published - a.published).slice(0, MAX_ITEMS)

  return { items, failed }
}

/** The match page asks for the news each time its Preview tab opens, so a recent copy is shared (see shared.ts). */
const sharedNews = sharedRequests<NewsResult>(2 * 60_000)
export const fetchNewsShared = (signal?: AbortSignal) => sharedNews.get('all', () => fetchNews(), signal)
export const clearSharedNews = () => sharedNews.clear()

// ---------- offline cache ----------

export interface CachedNews extends NewsResult {
  at: number // epoch ms the copy was saved
}

const GROUPS = new Set<string>(['press', 'fans'])
const TOPICS = new Set<string>(['transfers', 'general'])
const KINDS = new Set<string>(['article', 'video', 'podcast'])

function revive(raw: Json): NewsItem | null {
  if (!raw || typeof raw !== 'object') return null
  const url = safeUrl(raw.url)
  if (
    !url || typeof raw.id !== 'string' || typeof raw.title !== 'string' || typeof raw.source !== 'string' ||
    typeof raw.published !== 'number' || !GROUPS.has(raw.group) || !TOPICS.has(raw.topic) || !KINDS.has(raw.kind)
  ) return null
  return {
    id: raw.id, title: raw.title, summary: typeof raw.summary === 'string' ? raw.summary : '', url,
    image: safeUrl(raw.image), source: raw.source, group: raw.group, published: raw.published,
    topic: raw.topic, kind: raw.kind,
  }
}

export const serializeNews = (result: NewsResult, at: number) => JSON.stringify({ ...result, at })

/**
 * Storage is untrusted input (old app versions, hand edits, corruption): validate every field,
 * drop bad items individually, and return null rather than ever throwing during render.
 */
export function parseCachedNews(raw: string | null): CachedNews | null {
  if (!raw) return null
  try {
    const json: Json = JSON.parse(raw)
    if (!json || !Array.isArray(json.items) || typeof json.at !== 'number') return null
    const items = json.items.map(revive).filter((n: NewsItem | null): n is NewsItem => n !== null)
    if (items.length === 0) return null
    const failed = Array.isArray(json.failed) ? json.failed.filter((f: unknown) => typeof f === 'string') : []
    return { items, failed, at: json.at }
  } catch {
    return null
  }
}
