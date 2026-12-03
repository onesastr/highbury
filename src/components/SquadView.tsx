import { useMemo } from 'react'
import { fetchSquad } from '../lib/espn'
import { leaderboard, type Metric } from '../lib/leaders'
import { playerHref } from '../lib/route'
import type { Availability, Player, Position } from '../lib/types'
import { useSquadExtras } from '../lib/useSquadExtras'
import { usePolled } from '../lib/usePolled'
import { AvailabilityBadge } from './AvailabilityBadge'
import { PlayerPhoto } from './PlayerPhoto'
import { ErrorNote, Skeleton } from './ui'

const REFRESH_MS = 10 * 60_000

const GROUPS: { position: Position; title: string }[] = [
  { position: 'GK', title: 'Goalkeepers' },
  { position: 'DEF', title: 'Defenders' },
  { position: 'MID', title: 'Midfielders' },
  { position: 'FWD', title: 'Forwards' },
]

function Board({ title, metric, players }: { title: string; metric: Metric; players: Player[] }) {
  const { rows, hidden } = leaderboard(players, metric)
  return (
    <section className="rounded-2xl border border-line bg-card p-4">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-dim">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-dim">None yet.</p>
      ) : (
        <ol className="space-y-1">
          {rows.map((p, i) => {
            const value = p.stats![metric]
            // Players on the same number share a rank ("T-3") instead of implying an order that is not there.
            const tied = rows.filter((r) => r.stats![metric] === value).length > 1
            const rank = rows.findIndex((r) => r.stats![metric] === value) + 1
            return (
              <li key={p.id}>
                <a href={playerHref(p.id)} className="flex items-center gap-3 rounded-lg py-1.5 hover:text-gold">
                  <span className="tnum w-6 text-sm text-dim">{tied ? `T${rank}` : i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
                  <span className="tnum font-display text-lg font-bold">{value}</span>
                </a>
              </li>
            )
          })}
        </ol>
      )}
      {hidden > 0 && <p className="mt-2 text-xs text-dim">+{hidden} more on the same number</p>}
    </section>
  )
}

function AvailabilityReport({ rows }: { rows: { player: Player; availability: Availability }[] }) {
  if (rows.length === 0) return null
  return (
    <section className="overflow-hidden rounded-2xl border border-gun/40 bg-card">
      <h2 className="border-b border-line px-4 py-3 text-xs font-semibold uppercase tracking-wide text-dim">Injuries &amp; availability</h2>
      <ul className="divide-y divide-line/60">
        {rows.map(({ player, availability }) => (
          <li key={player.id}>
            <a href={playerHref(player.id)} className="flex items-start gap-3 px-4 py-3 hover:bg-card-hi">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{player.name}</span>
                  <AvailabilityBadge availability={availability} />
                </div>
                {availability.news && <p className="mt-1 text-sm text-dim">{availability.news}</p>}
              </div>
              {availability.chance !== null && (
                <span className="tnum shrink-0 text-xs text-dim">{availability.chance}% chance</span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function SquadRow({ player, availability, photoCode }: { player: Player; availability?: Availability; photoCode?: number }) {
  const s = player.stats
  const keeper = player.position === 'GK'
  return (
    <li>
      <a href={playerHref(player.id)} className="flex items-center gap-3 px-4 py-2.5 hover:bg-card-hi">
        <PlayerPhoto code={photoCode} jersey={player.jersey} name={player.name} size="sm" />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm ${s && s.apps > 0 ? 'font-semibold' : 'text-ink/70'}`}>{player.name}</span>
          <span className="mt-0.5 flex items-center gap-2 text-xs text-dim">
            {availability && <AvailabilityBadge availability={availability} />}
            <span className="truncate">{[player.jersey ? `#${player.jersey}` : '', player.age ? `${player.age}` : '', player.nationality].filter(Boolean).join(' · ')}</span>
          </span>
        </span>
        {s ? (
          <span className="tnum flex shrink-0 gap-4 text-sm">
            <Stat label="Apps" value={s.apps} />
            {keeper ? <Stat label="Saves" value={s.saves} /> : <Stat label="G" value={s.goals} />}
            {keeper ? <Stat label="GA" value={s.conceded} /> : <Stat label="A" value={s.assists} />}
          </span>
        ) : (
          <span className="text-xs text-dim">No league apps</span>
        )}
      </a>
    </li>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <span className="flex w-9 flex-col items-center leading-tight">
      <span className="font-semibold">{value}</span>
      <span className="text-[10px] text-dim">{label}</span>
    </span>
  )
}

export function SquadView() {
  const { data, error, loading, refresh } = usePolled('squad', fetchSquad, () => REFRESH_MS)
  const { availability: byPlayer, photoCodes, failed: extrasFailed, reason } = useSquadExtras(data)

  const report = useMemo(
    () => (data ?? []).flatMap((p) => { const a = byPlayer.get(p.id); return a ? [{ player: p, availability: a }] : [] }),
    [data, byPlayer],
  )

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40" />
        <Skeleton className="h-64" />
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {error && <ErrorNote message={error} onRetry={refresh} />}
      {extrasFailed && (
        <p className="rounded-xl border border-line bg-card px-4 py-3 text-xs text-dim">
          Injury news and photos are unavailable right now{reason ? ` (${reason})` : ''}.
        </p>
      )}
      <AvailabilityReport rows={report} />

      <div className="grid gap-3 sm:grid-cols-2">
        <Board title="Top scorers" metric="goals" players={data ?? []} />
        <Board title="Most assists" metric="assists" players={data ?? []} />
      </div>
      <p className="-mt-2 text-xs text-dim">Premier League 2026-27</p>

      {GROUPS.map(({ position, title }) => {
        const group = (data ?? [])
          .filter((p) => p.position === position)
          .sort((a, b) => (b.stats?.apps ?? -1) - (a.stats?.apps ?? -1) || a.name.localeCompare(b.name))
        if (group.length === 0) return null
        return (
          <section key={position} className="overflow-hidden rounded-2xl border border-line bg-card">
            <h2 className="border-b border-line px-4 py-3 text-xs font-semibold uppercase tracking-wide text-dim">{title}</h2>
            <ul className="divide-y divide-line/60">
              {group.map((p) => <SquadRow key={p.id} player={p} availability={byPlayer.get(p.id)} photoCode={photoCodes.get(p.id)} />)}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
