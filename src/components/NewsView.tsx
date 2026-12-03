import { useCallback, useMemo, useState } from 'react'
import { clusterStories, type Cluster } from '../lib/cluster'
import { fetchNews, SOURCES, type NewsItem, type NewsResult } from '../lib/news'
import { loadCachedNews, saveCachedNews, useLastSeen, useMutedSources } from '../lib/newsPrefs'
import { timeAgo } from '../lib/timeAgo'
import { useNow } from '../lib/useNow'
import { usePolled } from '../lib/usePolled'
import { ErrorNote, Skeleton } from './ui'

const POLL_MS = 5 * 60_000

type Filter = 'all' | 'transfers' | 'press' | 'fans'

const FILTERS: { id: Filter; label: string; test: (n: NewsItem) => boolean }[] = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'transfers', label: 'Transfers', test: (n) => n.topic === 'transfers' },
  { id: 'press', label: 'Press', test: (n) => n.group === 'press' },
  { id: 'fans', label: 'Fan sites', test: (n) => n.group === 'fans' },
]

type Story = Cluster<NewsItem>

function Meta({ item, now, isNew }: { item: NewsItem; now: number; isNew: boolean }) {
  return (
    <div className="flex items-center gap-1.5 text-xs text-dim">
      {isNew && <span className="size-2 shrink-0 rounded-full bg-gun" role="img" aria-label="New since your last visit" />}
      <span className={`font-semibold ${item.group === 'fans' ? 'text-gold' : 'text-ink/80'}`}>{item.source}</span>
      {item.kind !== 'article' && (
        <span className="rounded bg-card-hi px-1.5 py-px text-[10px] font-bold uppercase tracking-wide">{item.kind}</span>
      )}
      <span aria-hidden>·</span>
      <time dateTime={new Date(item.published).toISOString()}>{timeAgo(item.published, now)}</time>
    </div>
  )
}

// `bare` list cards collapse to text-only when there is no usable image; the hero keeps a placeholder to hold its shape.
function Thumb({ item, className, bare = false }: { item: NewsItem; className: string; bare?: boolean }) {
  const [broken, setBroken] = useState(false)
  if (!item.image || broken) {
    if (bare) return null
    return (
      <div className={`flex items-center justify-center bg-card-hi text-xs font-bold text-dim ${className}`} aria-hidden>
        {item.source.slice(0, 3).toUpperCase()}
      </div>
    )
  }
  return (
    <img
      src={item.image}
      alt=""
      loading="lazy"
      // Publishers' hotlink rules often key off the Referer; sending none is also kinder to readers' privacy.
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={`object-cover ${className}`}
    />
  )
}

// timeAgo() reads "Just now" / "5h" / "3 Dec"; in a sentence it needs "just now" / "5h ago" / "3 Dec".
const ago = (ts: number, now: number) => {
  const t = timeAgo(ts, now)
  return t === 'Just now' ? 'just now' : /^\d+[mhd]$/.test(t) ? `${t} ago` : t
}

const external = { target: '_blank', rel: 'noopener noreferrer' } as const

// The headline link is stretched over the whole card (::after), so the card is one big tap target
// without nesting <a> inside <a>, which HTML forbids and which the "Also" links below would need.
const stretched = 'after:absolute after:inset-0 after:content-[""] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-gold after:rounded-[inherit]'

/** Same story, other outlets. Sits above the stretched link so each outlet is its own tap target. */
function Also({ others }: { others: NewsItem[] }) {
  if (others.length === 0) return null
  return (
    <p className="relative z-10 flex flex-wrap items-center gap-x-2 text-xs text-dim">
      <span>Also:</span>
      {others.map((o) => (
        <a key={o.id} href={o.url} {...external} className="-my-2 inline-block py-2 font-semibold text-ink/80 underline decoration-line underline-offset-2 hover:text-gold">
          {o.source}
        </a>
      ))}
    </p>
  )
}

function Hero({ story, now, isNew }: { story: Story; now: number; isNew: boolean }) {
  const item = story.lead
  return (
    <article className="group relative overflow-hidden rounded-2xl border border-line bg-card">
      <Thumb item={item} className="aspect-video w-full transition-transform duration-300 group-hover:scale-[1.02]" />
      <div className="space-y-2 p-4">
        <Meta item={item} now={now} isNew={isNew} />
        <h2 className="font-display text-xl font-extrabold leading-tight tracking-tight">
          <a href={item.url} {...external} className={stretched}>{item.title}</a>
        </h2>
        {item.summary && <p className="line-clamp-2 text-sm text-dim">{item.summary}</p>}
        <Also others={story.others} />
      </div>
    </article>
  )
}

function NewsCard({ story, now, isNew }: { story: Story; now: number; isNew: boolean }) {
  const item = story.lead
  return (
    <article className="relative flex gap-3 rounded-xl border border-line bg-card p-3 transition-colors hover:bg-card-hi">
      <div className="min-w-0 flex-1 space-y-1.5">
        <Meta item={item} now={now} isNew={isNew} />
        <h3 className="line-clamp-3 text-[15px] font-semibold leading-snug">
          <a href={item.url} {...external} className={stretched}>{item.title}</a>
        </h3>
        {item.summary && <p className="line-clamp-2 hidden text-sm text-dim sm:block">{item.summary}</p>}
        <Also others={story.others} />
      </div>
      <Thumb bare item={item} className="h-20 w-28 shrink-0 self-center rounded-lg sm:h-24 sm:w-36" />
    </article>
  )
}

function SourceToggles({ muted, onToggle }: { muted: Set<string>; onToggle: (name: string) => void }) {
  return (
    <details className="rounded-xl border border-line bg-card px-4 py-3 text-sm">
      <summary className="cursor-pointer select-none text-xs font-semibold text-dim">
        Sources{muted.size > 0 ? ` · ${muted.size} hidden` : ''}
      </summary>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {SOURCES.map((s) => {
          const on = !muted.has(s.name)
          return (
            <button
              key={s.name}
              onClick={() => onToggle(s.name)}
              aria-pressed={on}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                on ? 'border-gold text-gold' : 'border-line text-dim line-through hover:text-ink'
              }`}
            >
              {s.name}
            </button>
          )
        })}
      </div>
    </details>
  )
}

export function NewsView() {
  // Last good copy from the previous visit: shown instantly, replaced as soon as the network answers.
  const [cached] = useState(loadCachedNews)
  const fetcher = useCallback(async (signal: AbortSignal): Promise<NewsResult> => {
    const result = await fetchNews(signal)
    saveCachedNews(result)
    return result
  }, [])
  const { data, error, loading, refresh } = usePolled('news', fetcher, () => POLL_MS)

  const now = useNow(60_000)
  const lastSeen = useLastSeen()
  const [muted, toggleMuted] = useMutedSources()
  const [filter, setFilter] = useState<Filter>('all')

  const result: NewsResult | undefined = data ?? cached ?? undefined
  const showingSaved = !data && !!cached

  const stories = useMemo(() => {
    const test = FILTERS.find((f) => f.id === filter)?.test ?? (() => true)
    // Mute and filter first, then group: a hidden outlet must not lead a card or appear under "Also".
    return clusterStories((result?.items ?? []).filter((n) => !muted.has(n.source) && test(n)))
  }, [result, muted, filter])

  if (loading && !result) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-72" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
    )
  }

  // First visit has no baseline, so nothing is marked new rather than everything.
  const isNew = (s: Story) => lastSeen !== null && s.latest > lastSeen
  const newCount = stories.filter(isNew).length
  // Lead with a story that has a picture; a hero with a grey placeholder looks broken.
  const hero = stories.find((s) => s.lead.image)
  const rest = stories.filter((s) => s !== hero)
  const failed = result?.failed ?? []

  return (
    <div className="space-y-5">
      {error && <ErrorNote message={error} onRetry={refresh} />}

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter news">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
              filter === f.id ? 'border-gold text-gold' : 'border-line text-dim hover:text-ink'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {(showingSaved || newCount > 0) && (
        <p className="text-xs text-dim">
          {showingSaved && cached ? `${error ? 'Showing a' : 'A'} saved copy from ${ago(cached.at, now)}${error ? '' : ', refreshing…'}` : ''}
          {showingSaved && newCount > 0 ? ' · ' : ''}
          {newCount > 0 ? `${newCount} new since your last visit` : ''}
        </p>
      )}

      {stories.length === 0 ? (
        <p className="rounded-xl border border-line bg-card px-4 py-8 text-center text-sm text-dim">
          {muted.size === SOURCES.length ? 'Every source is hidden. Turn some back on below.' : 'Nothing here right now.'}
        </p>
      ) : (
        <div className="space-y-3">
          {hero && <Hero story={hero} now={now} isNew={isNew(hero)} />}
          {rest.map((s) => <NewsCard key={s.lead.id} story={s} now={now} isNew={isNew(s)} />)}
        </div>
      )}

      <SourceToggles muted={muted} onToggle={toggleMuted} />

      <p className="text-center text-xs text-dim">
        {failed.length > 0
          ? `${SOURCES.length - failed.length} of ${SOURCES.length} sources loaded (${failed.join(', ')} unavailable). `
          : ''}
        Headlines link to the original publishers.
      </p>
    </div>
  )
}
