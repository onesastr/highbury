import { useCallback } from 'react'
import { fetchClubAbsences, type Absence, type AbsenceStatus } from '../lib/teamNews'
import type { Match } from '../lib/types'
import { usePolled } from '../lib/usePolled'
import { Crest, Skeleton } from './ui'

const REFRESH_MS = 10 * 60_000

const STATUS_STYLE: Record<AbsenceStatus, string> = {
  injured: 'bg-rose-500/15 text-rose-400',
  doubtful: 'bg-amber-500/15 text-amber-400',
  suspended: 'bg-white/10 text-ink/80',
}
const STATUS_LABEL: Record<AbsenceStatus, string> = { injured: 'Injured', doubtful: 'Doubtful', suspended: 'Suspended' }

function Row({ a }: { a: Absence }) {
  return (
    <li className="flex items-start gap-3 py-2 text-sm">
      <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[a.status]}`}>{STATUS_LABEL[a.status]}</span>
      <span className="min-w-0">
        <span className="font-medium">{a.name}</span>
        {a.news && <span className="block text-xs text-dim">{a.news}{a.status === 'doubtful' && a.chance !== null ? ` · ${a.chance}% chance of playing` : ''}</span>}
      </span>
    </li>
  )
}

function Club({ side }: { side: Match['home'] }) {
  const fetcher = useCallback((signal: AbortSignal) => fetchClubAbsences(side.name, signal), [side.name])
  const { data, error, loading } = usePolled(`absent:${side.id}`, fetcher, () => REFRESH_MS)

  return (
    <div className="px-4 py-3">
      <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
        <Crest src={side.logo} name={side.abbr || side.short} size={20} />
        {side.short}
      </h3>
      {loading && !data ? (
        <Skeleton className="h-10" />
      ) : error && data === undefined ? (
        <p className="py-2 text-xs text-dim">Could not load the injury list ({error}).</p>
      ) : data === null ? (
        // null = FPL does not cover this club. That is "no data", which must not read as "nobody is out".
        <p className="py-2 text-xs text-dim">No injury list for {side.short}: this source only covers Premier League clubs.</p>
      ) : data && data.players.length === 0 ? (
        <p className="py-2 text-xs text-dim">No injuries or suspensions reported.</p>
      ) : (
        <ul className="divide-y divide-line/60">{data?.players.map((a) => <Row key={a.name} a={a} />)}</ul>
      )}
    </div>
  )
}

/** Who is out for each club, from Fantasy Premier League. */
export function Unavailable({ match }: { match: Match }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-card">
      <h2 className="border-b border-line px-4 py-3 text-xs font-semibold tracking-wide text-dim uppercase">Unavailable players</h2>
      <div className="divide-y divide-line">
        <Club side={match.home} />
        <Club side={match.away} />
      </div>
      <p className="border-t border-line px-4 py-2 text-[11px] text-dim">Source: Fantasy Premier League. Return dates are its estimates and can differ from other sites.</p>
    </section>
  )
}
