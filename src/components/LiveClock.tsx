import type { ClockAnchor } from '../lib/types'
import { formatMatchClock } from '../lib/format'
import { useNow } from '../lib/useNow'


/**
 * TV-style match clock: "64:37", and in stoppage "90:00 +2:13" (the clock stops at the
 * period end and the added time runs beside it, like the stadium board).
 * With no anchor (halftime, or a clock we can't trust) it shows the static label instead.
 */
export function LiveClock({ clock, fallback, className = '' }: { clock: ClockAnchor | null | undefined; fallback: string; className?: string }) {
  const now = useNow(clock ? 1000 : null)
  if (!clock) return <span className={className}>{fallback}</span>

  const { main, added } = formatMatchClock(clock.offsetSec + (now - clock.startedAtMs) / 1000, clock.periodEndSec)

  return (
    <span className={`tnum ${className}`} role="timer" aria-label={`Match clock ${main}${added ? ` plus ${added}` : ''}`}>
      {main}
      {added && <span className="ml-1.5 text-gun">+{added}</span>}
    </span>
  )
}
