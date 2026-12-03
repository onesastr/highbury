import type { Match } from '../lib/types'
import { ARSENAL_ID, competitionShort } from '../lib/espn'
import { fmtDay, fmtTime } from '../lib/format'
import { matchHref } from '../lib/route'
import { Crest, LiveBadge } from './ui'

function Team({ side, align }: { side: Match['home']; align: 'left' | 'right' }) {
  const isArsenal = side.id === ARSENAL_ID
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-2.5 ${align === 'right' ? 'flex-row-reverse text-right' : ''}`}>
      <Crest src={side.logo} name={side.abbr || side.short} size={28} />
      <span className={`truncate text-[15px] ${isArsenal ? 'font-bold' : 'font-medium text-ink/90'}`}>{side.short}</span>
    </div>
  )
}

export function MatchCard({ match }: { match: Match }) {
  const live = match.state === 'in'
  const played = match.state !== 'pre'
  return (
    <a
      href={matchHref(match.league, match.id)}
      className={`block rounded-xl border bg-card px-4 py-3 transition-colors hover:bg-card-hi ${
        live ? 'border-gun/60' : 'border-line'
      }`}
    >
      <div className="mb-2 flex items-center justify-between text-xs text-dim">
        <span>{competitionShort(match.league)} · {fmtDay(match.date)}</span>
        {live ? (
          <LiveBadge text={match.statusText} />
        ) : (
          <span className="text-right">
            {played ? match.statusText : fmtTime(match.date)}
            {!played && match.broadcasts && <span className="font-semibold text-gold"> · {match.broadcasts.map((b) => b.name).join(', ')}</span>}
          </span>
        )}
      </div>
      <div className="flex items-center gap-3">
        <Team side={match.home} align="left" />
        <div className="tnum flex min-w-16 items-center justify-center gap-1.5 text-xl font-bold">
          {played ? (
            <>
              <span>{match.home.score ?? 0}</span>
              <span className="text-dim">-</span>
              <span>{match.away.score ?? 0}</span>
            </>
          ) : (
            <span className="text-sm font-medium text-dim">vs</span>
          )}
        </div>
        <Team side={match.away} align="right" />
      </div>
    </a>
  )
}
