import { useMemo, useState } from 'react'
import { fetchNews, SOURCES, type NewsItem } from '../lib/news'
import { timeAgo } from '../lib/timeAgo'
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

function Meta({ item, now }: { item: NewsItem; now: number }) {
  return (
    <div className="flex items-center gap-1.5 text-xs text-dim">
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

const external = { target: '_blank', rel: 'noopener noreferrer' } as const

function Hero({ item, now }: { item: NewsItem; now: number }) {
  return (
    <a href={item.url} {...external} className="group block overflow-hidden rounded-2xl border border-line bg-card">
      <Thumb item={item} className="aspect-video w-full transition-transform duration-300 group-hover:scale-[1.02]" />
      <div className="space-y-2 p-4">
        <Meta item={item} now={now} />
        <h2 className="font-display text-xl font-extrabold leading-tight tracking-tight">{item.title}</h2>
        {item.summary && <p className="line-clamp-2 text-sm text-dim">{item.summary}</p>}
      </div>
    </a>
  )
}

function NewsCard({ item, now }: { item: NewsItem; now: number }) {
  return (
    <a
      href={item.url}
      {...external}
      className="flex gap-3 rounded-xl border border-line bg-card p-3 transition-colors hover:bg-card-hi"
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <Meta item={item} now={now} />
        <h3 className="line-clamp-3 text-[15px] font-semibold leading-snug">{item.title}</h3>
        {item.summary && <p className="line-clamp-2 hidden text-sm text-dim sm:block">{item.summary}</p>}
      </div>
      <Thumb bare item={item} className="h-20 w-28 shrink-0 self-center rounded-lg sm:h-24 sm:w-36" />
    </a>
  )
}

export function NewsView() {
  const { data, error, loading, updatedAt, refresh } = usePolled('news', fetchNews, () => POLL_MS)
  const [filter, setFilter] = useState<Filter>('all')

  const shown = useMemo(() => {
    const test = FILTERS.find((f) => f.id === filter)?.test ?? (() => true)
    return (data?.items ?? []).filter(test)
  }, [data, filter])

  if (loading && !data) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-72" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
    )
  }

  // Relative times are measured from the last fetch, not wall-clock, so render stays pure.
  const now = updatedAt ?? 0
  // Lead with a story that has a picture; a hero with a grey placeholder looks broken.
  const heroIndex = shown.findIndex((n) => n.image)
  const hero = heroIndex >= 0 ? shown[heroIndex] : undefined
  const rest = shown.filter((n) => n !== hero)
  const failed = data?.failed ?? []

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

      {shown.length === 0 ? (
        <p className="rounded-xl border border-line bg-card px-4 py-8 text-center text-sm text-dim">
          Nothing here right now.
        </p>
      ) : (
        <div className="space-y-3">
          {hero && <Hero item={hero} now={now} />}
          {rest.map((n) => <NewsCard key={n.id} item={n} now={now} />)}
        </div>
      )}

      <p className="text-center text-xs text-dim">
        {failed.length > 0
          ? `${SOURCES.length - failed.length} of ${SOURCES.length} sources loaded (${failed.join(', ')} unavailable). `
          : ''}
        Headlines link to the original publishers.
      </p>
    </div>
  )
}
