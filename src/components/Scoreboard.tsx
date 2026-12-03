import { useEffect, useState } from 'react'
import type { ClockAnchor, Match } from '../lib/types'
import { countdown, fmtLong } from '../lib/format'
import { competitionName } from '../lib/espn'
import { LiveClock } from './LiveClock'
import { Crest, LiveBadge } from './ui'

function Team({ side }: { side: Match['home'] }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
      <Crest src={side.logo} name={side.abbr || side.short} size={72} />
      <span className="font-display text-base font-semibold sm:text-lg">{side.short}</span>
    </div>
  )
}

/** The big centrepiece: crests, score (or kickoff time), status, venue. */
export function Scoreboard({ match, eyebrow, clock }: { match: Match; eyebrow?: string; clock?: ClockAnchor | null }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (match.state !== 'pre') return
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [match.state])

  const live = match.state === 'in'
  return (
    <section className={`rounded-2xl border bg-card p-5 sm:p-7 ${live ? 'border-gun/60' : 'border-line'}`}>
      <div className="mb-5 flex items-center justify-between text-xs text-dim sm:text-sm">
        <span>{eyebrow ?? competitionName(match.league)}</span>
        {live ? <LiveBadge /> : <span>{match.state === 'post' ? match.statusText : ''}</span>}
      </div>
      <div className="flex items-center gap-2 sm:gap-6">
        <Team side={match.home} />
        <div className="tnum flex min-w-28 flex-col items-center gap-1 sm:min-w-40">
          {match.state === 'pre' ? (
            <>
              <span className="font-display text-3xl font-bold sm:text-4xl">{countdown(match.date, now)}</span>
              <span className="text-xs text-dim">until kickoff</span>
            </>
          ) : (
            <span className="font-display text-5xl font-extrabold tracking-tight sm:text-6xl">
              {match.home.score ?? 0}
              <span className="px-2 text-dim">-</span>
              {match.away.score ?? 0}
            </span>
          )}
          {live && (
            <LiveClock
              clock={clock}
              fallback={match.statusText}
              className="font-display text-lg font-bold text-gold sm:text-xl"
            />
          )}
        </div>
        <Team side={match.away} />
      </div>
      <div className="mt-5 text-center text-xs text-dim sm:text-sm">
        {fmtLong(match.date)}
        {match.venue ? ` · ${match.venue}` : ''}
      </div>
      {match.state === 'pre' && match.broadcasts && (
        <div className="mt-1 text-center text-xs font-semibold text-gold sm:text-sm">
          On {match.broadcasts.map((b) => b.name).join(' · ')}
        </div>
      )}
    </section>
  )
}
