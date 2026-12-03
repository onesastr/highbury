import { competitionName } from '../lib/espn'
import { downloadText } from '../lib/download'
import { buildIcs, matchEvent } from '../lib/ics'
import type { Match } from '../lib/types'

/** Downloads an .ics for the given upcoming matches. One match = one event; many = a mini calendar. */
export function CalendarButton({ matches, label }: { matches: Match[]; label?: string }) {
  if (matches.length === 0) return null
  const single = matches.length === 1

  const onClick = () => {
    const ics = buildIcs(matches.map((m) => matchEvent(m, competitionName(m.league))), 'Arsenal fixtures')
    const name = single ? `${matches[0].home.abbr}-v-${matches[0].away.abbr}-${matches[0].date.slice(0, 10)}` : 'arsenal-fixtures'
    downloadText(`${name}.ics`, 'text/calendar;charset=utf-8', ics)
  }

  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-dim transition-colors hover:border-gold hover:text-gold"
    >
      <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
        <rect x="2" y="3" width="12" height="11" rx="2" />
        <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" strokeLinecap="round" />
      </svg>
      {label ?? (single ? 'Add to calendar' : `Add ${matches.length} fixtures to calendar`)}
    </button>
  )
}
