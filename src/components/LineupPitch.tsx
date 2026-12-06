import { ARSENAL_ID } from '../lib/espn'
import { onPitch, placeStarters, surname, type PlacedPlayer } from '../lib/formation'
import type { Lineup, Match } from '../lib/types'

// One portrait pitch, the home side at the top attacking down and the away side at the bottom attacking up.
function Markings() {
  return (
    <svg viewBox="0 0 68 105" preserveAspectRatio="none" className="absolute inset-0 size-full text-white/15" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth={0.35}>
        <rect x={0.5} y={0.5} width={67} height={104} rx={1} />
        <line x1={0.5} y1={52.5} x2={67.5} y2={52.5} />
        <circle cx={34} cy={52.5} r={9.15} />
        <rect x={13.85} y={0.5} width={40.3} height={16.5} />
        <rect x={24.85} y={0.5} width={18.3} height={5.5} />
        <rect x={13.85} y={88} width={40.3} height={16.5} />
        <rect x={24.85} y={99} width={18.3} height={5.5} />
        <path d="M26.7 17a9.15 9.15 0 0 0 14.6 0M26.7 88a9.15 9.15 0 0 1 14.6 0" />
      </g>
    </svg>
  )
}

function Dot({ placed, side, red }: { placed: PlacedPlayer; side: 'home' | 'away'; red: boolean }) {
  const { left, top } = onPitch(placed.slot, side)
  const p = placed.player
  return (
    <li className="absolute flex w-16 -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={{ left: `${left}%`, top: `${top}%` }}>
      <span
        className={`tnum relative flex size-7 items-center justify-center rounded-full text-xs font-bold shadow ${
          red ? 'bg-gun text-white' : 'bg-white text-slate-900'
        }`}
      >
        {p.jersey}
        {p.subbedOut && (
          <span className="absolute -top-1.5 -right-2 flex size-4 items-center justify-center rounded-full bg-card text-[10px] font-bold text-gold ring-1 ring-line" title="Substituted" aria-label="substituted off">↓</span>
        )}
      </span>
      <span className="mt-0.5 w-full truncate text-center text-[10px] leading-tight font-medium text-ink [text-shadow:0_1px_2px_rgb(0_0_0/0.9)]">
        {surname(p.name)}
      </span>
    </li>
  )
}

/** Both starting elevens in formation, or null when either cannot be drawn reliably (the page then shows lists). */
export function LineupPitch({ lineups, match }: { lineups: Lineup[]; match: Match }) {
  const home = lineups.find((l) => l.side === 'home')
  const away = lineups.find((l) => l.side === 'away')
  const homePlaced = home && placeStarters(home)
  const awayPlaced = away && placeStarters(away)
  if (!home || !away || !homePlaced || !awayPlaced) return null

  const redIsHome = match.away.id !== ARSENAL_ID
  return (
    <section className="relative mx-auto aspect-[68/105] w-full max-w-md overflow-hidden rounded-2xl border border-line bg-emerald-950/70">
      <Markings />
      <span className="absolute top-2 left-3 z-10 rounded-full bg-black/40 px-2.5 py-0.5 text-[11px] font-semibold text-ink">{match.home.short} · {home.formation}</span>
      <span className="absolute bottom-2 left-3 z-10 rounded-full bg-black/40 px-2.5 py-0.5 text-[11px] font-semibold text-ink">{match.away.short} · {away.formation}</span>
      {/* A real list for screen readers; the dots are its visual form. */}
      <ol aria-label={`Starting elevens in formation: ${match.home.short} at the top, ${match.away.short} at the bottom`}>
        {homePlaced.map((p) => <Dot key={`h${p.slot.place}`} placed={p} side="home" red={redIsHome} />)}
        {awayPlaced.map((p) => <Dot key={`a${p.slot.place}`} placed={p} side="away" red={!redIsHome} />)}
      </ol>
    </section>
  )
}
