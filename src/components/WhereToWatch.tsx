import type { Broadcast, MatchState } from '../lib/types'

/** US listings from ESPN. They appear roughly a week before kickoff, so an empty list means "not announced", not "not on TV". */
export function WhereToWatch({ broadcasts, state }: { broadcasts: Broadcast[] | undefined; state: MatchState }) {
  if (state === 'post') return null
  return (
    <section className="rounded-2xl border border-line bg-card p-4">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-dim">Where to watch · US</h2>
      {broadcasts && broadcasts.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {broadcasts.map((b) => (
            <li key={b.name} className="rounded-lg bg-card-hi px-3 py-1.5 text-sm font-semibold">
              {b.name}
              {b.stream && <span className="ml-1.5 text-[10px] font-bold uppercase tracking-wide text-dim">Stream</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-dim">Not announced yet. US listings usually appear about a week before kickoff.</p>
      )}
    </section>
  )
}
