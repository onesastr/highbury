import type { Lineup, StatRow } from '../lib/types'

function Bar({ row, homeColor, awayColor }: { row: StatRow; homeColor: string; awayColor: string }) {
  const total = row.home + row.away
  const homePct = total === 0 ? 50 : (row.home / total) * 100
  const fmt = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)}${row.suffix ?? ''}`
  return (
    <div className="space-y-1.5">
      <div className="tnum flex items-baseline justify-between text-sm">
        <span className="font-bold">{fmt(row.home)}</span>
        <span className="text-xs text-dim">{row.label}</span>
        <span className="font-bold">{fmt(row.away)}</span>
      </div>
      <div className="flex h-1.5 gap-1 overflow-hidden rounded-full">
        <div className="rounded-full" style={{ width: `${homePct}%`, background: homeColor }} />
        <div className="flex-1 rounded-full" style={{ background: awayColor }} />
      </div>
    </div>
  )
}

const RED = 'var(--color-gun)'
const GOLD = 'var(--color-gold)'

/** Arsenal is always red; the opposition is gold, whichever end of the bar they're on. */
export function MatchStats({ stats, home, away, arsenalIsHome }: { stats: StatRow[]; home: string; away: string; arsenalIsHome: boolean }) {
  const homeColor = arsenalIsHome ? RED : GOLD
  const awayColor = arsenalIsHome ? GOLD : RED
  if (stats.length === 0) {
    return <p className="rounded-xl border border-line bg-card px-4 py-8 text-center text-sm text-dim">Stats appear once the match starts.</p>
  }
  return (
    <div className="space-y-4 rounded-2xl border border-line bg-card p-5">
      <div className="flex justify-between text-xs font-semibold">
        <span style={{ color: homeColor }}>{home}</span>
        <span style={{ color: awayColor }}>{away}</span>
      </div>
      {stats.map((r) => <Bar key={r.label} row={r} homeColor={homeColor} awayColor={awayColor} />)}
    </div>
  )
}

export function Lineups({ lineups }: { lineups: Lineup[] }) {
  if (lineups.length === 0) {
    return <p className="rounded-xl border border-line bg-card px-4 py-8 text-center text-sm text-dim">Lineups are announced about an hour before kickoff.</p>
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {lineups.map((l) => (
        <section key={l.side} className="rounded-2xl border border-line bg-card p-4">
          <h3 className="mb-3 flex items-baseline justify-between text-sm font-semibold">
            {l.team}
            <span className="text-xs font-normal text-dim">{l.formation}</span>
          </h3>
          <PlayerList title="Starting XI" players={l.players.filter((p) => p.starter)} />
          <PlayerList title="Bench" players={l.players.filter((p) => !p.starter)} />
        </section>
      ))}
    </div>
  )
}

function PlayerList({ title, players }: { title: string; players: Lineup['players'] }) {
  if (players.length === 0) return null
  return (
    <div className="mb-3 last:mb-0">
      <p className="mb-1 text-[11px] font-semibold tracking-wider text-dim uppercase">{title}</p>
      <ul className="space-y-0.5 text-sm">
        {players.map((p) => (
          <li key={`${p.jersey}-${p.name}`} className="flex items-center gap-2">
            <span className="tnum w-6 text-right text-dim">{p.jersey}</span>
            <span className={p.subbedOut ? 'text-dim line-through' : ''}>{p.name}</span>
            <span className="ml-auto text-xs text-dim">
              {p.subbedIn && '↑ '}
              {p.subbedOut && '↓ '}
              {p.position}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
