import { useCallback } from 'react'
import { fetchNewsShared } from '../lib/news'
import { newsForMatch } from '../lib/matchNews'
import type { Match } from '../lib/types'
import { timeAgo } from '../lib/timeAgo'
import { usePolled } from '../lib/usePolled'

const REFRESH_MS = 5 * 60_000

/** Headlines about this fixture from the news sources, newest relevant first. Says nothing when there are none. */
export function MatchNews({ match }: { match: Match }) {
  const fetcher = useCallback((signal: AbortSignal) => fetchNewsShared(signal), [])
  const { data, error, updatedAt } = usePolled('match-news', fetcher, () => REFRESH_MS)

  if (!data) {
    // Loading shows nothing (it is a bonus section); a failure says so rather than looking like "no news".
    return error ? <p className="rounded-xl border border-line bg-card px-4 py-3 text-xs text-dim">Match news is unavailable right now ({error}).</p> : null
  }
  // "Now" is when the news was fetched: nothing in it can be newer, and reading the clock mid-render would not be stable.
  const stories = newsForMatch(data.items, match, updatedAt ?? 0)
  if (stories.length === 0) return null

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-card">
      <h2 className="border-b border-line px-4 py-3 text-xs font-semibold tracking-wide text-dim uppercase">In the news</h2>
      <ul className="divide-y divide-line/60">
        {stories.map((n) => (
          <li key={n.id}>
            <a href={n.url} target="_blank" rel="noopener noreferrer" className="block px-4 py-3 hover:bg-card-hi">
              <span className="block text-sm leading-snug font-medium">{n.title}</span>
              <span className="mt-1 block text-xs text-dim">{n.source} · {timeAgo(n.published)}</span>
            </a>
          </li>
        ))}
      </ul>
      {data.failed.length > 0 && <p className="border-t border-line px-4 py-2 text-[11px] text-dim">Could not load: {data.failed.join(', ')}.</p>}
    </section>
  )
}
