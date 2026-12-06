import { useCallback } from 'react'
import { fetchMatchInsights } from '../lib/matchInsights'
import type { H2HGame, Match } from '../lib/types'
import { usePolled } from '../lib/usePolled'
import { Crest, Skeleton } from './ui'

/** One-line facts about both clubs, worked out from their results. Quiet when there is nothing worth saying. */
export function MatchInsights({ match, meetings }: { match: Match; meetings: H2HGame[] }) {
  const fetcher = useCallback((signal: AbortSignal) => fetchMatchInsights(match, meetings, signal), [match.id, match.home.id, match.away.id, meetings]) // eslint-disable-line react-hooks/exhaustive-deps
  // Facts are counted from games before kickoff, so they never change while the page is open: fetch once.
  const { data, error, loading } = usePolled(`insights:${match.id}`, fetcher, () => null)

  if (loading && !data) return <Skeleton className="h-28" />
  if (error && !data) {
    return <p className="rounded-xl border border-line bg-card px-4 py-3 text-xs text-dim">Match insights are unavailable right now ({error}).</p>
  }
  if (!data) return null
  const { insights, missing } = data
  const crest = (id: string) => (id === match.home.id ? match.home : match.away)

  if (insights.length === 0 && missing.length === 0) return null
  return (
    <section className="rounded-2xl border border-line bg-card p-4">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-dim">Insights</h2>
      {insights.length === 0 ? (
        <p className="text-sm text-dim">Nothing stands out about either club right now.</p>
      ) : (
        <ul className="space-y-2.5">
          {insights.map((i) => {
            const side = crest(i.teamId)
            return (
              <li key={i.id} className="flex items-start gap-3 text-sm leading-snug">
                <span className="mt-0.5 shrink-0"><Crest src={side.logo} name={side.abbr || side.short} size={20} /></span>
                <span>{i.text}</span>
              </li>
            )
          })}
        </ul>
      )}
      {missing.length > 0 && <p className="mt-3 text-xs text-dim">Could not load: {missing.join(', ')}. Some facts may be missing.</p>}
    </section>
  )
}
