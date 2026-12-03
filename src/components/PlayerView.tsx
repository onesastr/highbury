import { useCallback } from 'react'
import { fetchPlayerDetail, fetchSquad } from '../lib/espn'
import { fmtDayMonth } from '../lib/format'
import type { FormResult, Player, PlayerDetail } from '../lib/types'
import { fetchMatchLog } from '../lib/matchLog'
import { useSquadExtras } from '../lib/useSquadExtras'
import { usePolled } from '../lib/usePolled'
import { AvailabilityBadge } from './AvailabilityBadge'
import { MatchLogList } from './MatchLogList'
import { PlayerPhoto } from './PlayerPhoto'
import { ErrorNote, Skeleton } from './ui'

const POSITION_NAME = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' } as const
const RESULT_STYLE: Record<FormResult, string> = {
  W: 'bg-emerald-500/20 text-emerald-400',
  D: 'bg-white/10 text-ink/70',
  L: 'bg-rose-500/20 text-rose-400',
}
const ROLE_LABEL = { started: 'Started', sub: 'Sub', unused: 'Unused sub' } as const
const REFRESH_MS = 10 * 60_000

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-card-hi px-3 py-3 text-center">
      <div className="tnum font-display text-2xl font-bold">{value}</div>
      <div className="text-[11px] text-dim">{label}</div>
    </div>
  )
}

function SeasonTiles({ player }: { player: Player }) {
  const s = player.stats
  if (!s) return <p className="text-sm text-dim">No Premier League appearances this season.</p>
  const tiles = player.position === 'GK'
    ? [['Apps', s.apps], ['Saves', s.saves], ['Conceded', s.conceded], ['Yellow', s.yellow], ['Red', s.red]]
    : [['Apps', s.apps], ['Goals', s.goals], ['Assists', s.assists], ['Yellow', s.yellow], ['Red', s.red]]
  return (
    <div className="grid grid-cols-5 gap-2">
      {tiles.map(([label, value]) => <Tile key={label} label={String(label)} value={Number(value)} />)}
    </div>
  )
}

function Competitions({ detail }: { detail: PlayerDetail }) {
  if (detail.competitions.length === 0) return null
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-card">
      <h2 className="border-b border-line px-4 py-3 text-xs font-semibold uppercase tracking-wide text-dim">By competition</h2>
      <table className="tnum w-full text-sm">
        <thead className="text-xs text-dim">
          <tr className="border-b border-line">
            <th className="py-2 pl-4 text-left font-medium">Competition</th>
            <th className="w-12 py-2 text-center font-medium">Starts</th>
            <th className="w-9 py-2 text-center font-medium">G</th>
            <th className="w-9 py-2 text-center font-medium">A</th>
            <th className="w-9 py-2 text-center font-medium">YC</th>
            <th className="w-9 py-2 pr-4 text-center font-medium">RC</th>
          </tr>
        </thead>
        <tbody>
          {detail.competitions.map((c) => (
            <tr key={c.name} className="border-b border-line/60 last:border-0">
              <td className="py-2 pl-4">{c.name}</td>
              <td className="text-center">{c.starts}</td>
              <td className="text-center">{c.goals}</td>
              <td className="text-center">{c.assists}</td>
              <td className="text-center">{c.yellow}</td>
              <td className="pr-4 text-center">{c.red}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function RecentGames({ detail }: { detail: PlayerDetail }) {
  if (detail.recent.length === 0) return null
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-card">
      <h2 className="border-b border-line px-4 py-3 text-xs font-semibold uppercase tracking-wide text-dim">Recent games</h2>
      <ul className="divide-y divide-line/60">
        {detail.recent.map((g) => {
          const notes = [
            g.goals > 0 && `${g.goals} goal${g.goals > 1 ? 's' : ''}`,
            g.assists > 0 && `${g.assists} assist${g.assists > 1 ? 's' : ''}`,
            g.yellow > 0 && 'Yellow card',
            g.red > 0 && 'Red card',
          ].filter(Boolean)
          return (
            <li key={g.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${RESULT_STYLE[g.result]}`}>{g.result}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{g.away ? '@ ' : ''}{g.opponent}</span>
                <span className="tnum px-2 text-dim">{g.score}</span>
                <span className="block text-xs text-dim">{fmtDayMonth(g.date)} · {g.competition} · {ROLE_LABEL[g.role]}</span>
              </span>
              {notes.length > 0 && <span className="shrink-0 text-right text-xs font-semibold text-gold">{notes.join(', ')}</span>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function PlayerView({ id }: { id: string }) {
  const squad = usePolled('squad', fetchSquad, () => 10 * 60_000)
  const detailFetch = useCallback((signal: AbortSignal) => fetchPlayerDetail(id, signal), [id])
  const detail = usePolled(`player:${id}`, detailFetch, () => 10 * 60_000)
  const { availability: injuries, photoCodes } = useSquadExtras(squad.data)
  const log = usePolled('matchlog', fetchMatchLog, () => REFRESH_MS)

  const player = squad.data?.find((p) => p.id === id)
  const availability = player ? injuries.get(player.id) : undefined

  return (
    <div className="space-y-5">
      <a href="#/squad" className="inline-block text-sm text-dim hover:text-ink">← Squad</a>
      {squad.error && <ErrorNote message={squad.error} onRetry={squad.refresh} />}

      {squad.loading && !squad.data ? (
        <Skeleton className="h-56" />
      ) : !player ? (
        !squad.error && <p className="rounded-xl border border-line bg-card px-4 py-8 text-center text-sm text-dim">This player is not in the current squad.</p>
      ) : (
        <>
          <section className="space-y-4 rounded-2xl border border-line bg-card p-5">
            <div className="flex items-center gap-4">
              <PlayerPhoto code={photoCodes.get(player.id)} jersey={player.jersey} name={player.name} size="lg" />
              <div className="min-w-0">
                <h1 className="font-display text-2xl font-extrabold leading-tight tracking-tight">{player.name}</h1>
                <p className="text-sm text-dim">
                  {[POSITION_NAME[player.position], player.jersey ? `#${player.jersey}` : '', player.age ? `${player.age} years` : '', player.nationality].filter(Boolean).join(' · ')}
                </p>
              </div>
            </div>
            {availability && (
              <div className="rounded-xl border border-gun/40 bg-gun/10 px-4 py-3">
                <div className="mb-1 flex items-center gap-2">
                  <AvailabilityBadge availability={availability} />
                  {availability.chance !== null && <span className="tnum text-xs text-dim">{availability.chance}% chance next round</span>}
                </div>
                {availability.news && <p className="text-sm">{availability.news}</p>}
              </div>
            )}
            <div>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-dim">Premier League 2026-27</h2>
              <SeasonTiles player={player} />
            </div>
          </section>

          {detail.error && !detail.data && <ErrorNote message="Could not load this player's detailed stats." onRetry={detail.refresh} />}
          {detail.loading && !detail.data ? <Skeleton className="h-40" /> : detail.data && <Competitions detail={detail.data} />}

          {/* The full log is the real thing and independent of the player feed above. The 5-game list is its fallback. */}
          {log.data ? (
            <MatchLogList log={log.data} player={player} />
          ) : log.loading ? (
            <Skeleton className="h-64" />
          ) : (
            <>
              <p className="rounded-xl border border-line bg-card px-4 py-3 text-xs text-dim">
                The full match log is unavailable right now{log.error ? ` (${log.error})` : ''}.
                {detail.data ? ' Showing the latest games instead.' : ''}
              </p>
              {detail.data && <RecentGames detail={detail.data} />}
            </>
          )}
        </>
      )}
    </div>
  )
}
