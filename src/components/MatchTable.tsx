import { useCallback, useMemo } from 'react'
import { fetchMatchTable, liveScores } from '../lib/matchTable'
import { applyLiveScores, ordinal, outcomeRanks, type LiveRow } from '../lib/liveTable'
import { fmtDay, fmtTime } from '../lib/format'
import { ARSENAL_ID } from '../lib/espn'
import { matchHref, teamHref } from '../lib/route'
import type { Match, RoundGame } from '../lib/types'
import { usePolled } from '../lib/usePolled'
import { Crest, ErrorNote, LiveBadge, Skeleton } from './ui'

const LIVE_POLL_MS = 30_000
const WAITING_POLL_MS = 5 * 60_000

const signed = (n: number) => (n > 0 ? `+${n}` : String(n))

function Move({ moved }: { moved: number }) {
  if (moved === 0) return <span className="text-dim/50" aria-label="no change">–</span>
  const up = moved > 0
  return (
    <span className={`tnum text-[11px] font-semibold ${up ? 'text-emerald-400' : 'text-rose-400'}`} aria-label={`${up ? 'up' : 'down'} ${Math.abs(moved)}`}>
      {up ? '▲' : '▼'}{Math.abs(moved)}
    </span>
  )
}

function TableRows({ rows, match, live }: { rows: LiveRow[]; match: Match; live: boolean }) {
  const mine = new Set([match.home.id, match.away.id])
  return (
    <table className="tnum w-full text-sm">
      <thead className="text-xs text-dim">
        <tr className="border-b border-line">
          <th className="w-9 py-2 pl-4 text-left font-medium">#</th>
          {live && <th className="w-10 py-2 text-left font-medium"><span className="sr-only">Change</span></th>}
          <th className="py-2 text-left font-medium">Team</th>
          <th className="w-9 py-2 text-center font-medium">P</th>
          <th className="w-11 py-2 text-center font-medium">GD</th>
          <th className="w-12 py-2 pr-4 text-right font-bold text-ink">Pts</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const arsenal = r.teamId === ARSENAL_ID
          const inThisMatch = mine.has(r.teamId)
          return (
            <tr key={r.teamId} className={`border-b border-line/60 last:border-0 ${arsenal ? 'bg-gun/12 font-semibold' : inThisMatch ? 'bg-card-hi font-semibold' : ''}`}>
              <td className="py-2 pl-4">{r.rank}</td>
              {live && <td><Move moved={r.moved} /></td>}
              <td className="py-2">
                <a href={teamHref(r.teamId)} className="flex items-center gap-2.5 hover:underline">
                  <Crest src={r.logo} name={r.abbr || r.team} size={22} />
                  <span className="truncate">{r.team}</span>
                  {live && r.playing && <span className="live-dot size-1.5 shrink-0 rounded-full bg-gun" title="Playing now" />}
                </a>
              </td>
              <td className="text-center">{r.played}</td>
              <td className="text-center">{signed(r.gd)}</td>
              <td className="py-2 pr-4 text-right font-bold">{r.points}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function Outcomes({ rows, match }: { rows: ReturnType<typeof applyLiveScores>; match: Match }) {
  const o = outcomeRanks(rows, match.home.id, match.away.id)
  if (!o) return null
  const cols = [
    { id: 'homeWin' as const, label: `${match.home.short} win` },
    { id: 'draw' as const, label: 'Draw' },
    { id: 'awayWin' as const, label: `${match.away.short} win` },
  ]
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-card">
      <h2 className="border-b border-line px-4 py-3 text-xs font-semibold uppercase tracking-wide text-dim">Where each club would finish the day</h2>
      <table className="tnum w-full text-sm">
        <thead className="text-xs text-dim">
          <tr className="border-b border-line">
            <th className="py-2 pl-4 text-left font-medium"><span className="sr-only">Club</span></th>
            {cols.map((c) => <th key={c.id} className="py-2 text-center font-medium">{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {([['home', match.home], ['away', match.away]] as const).map(([k, side]) => (
            <tr key={k} className="border-b border-line/60 last:border-0">
              <td className="py-2 pl-4 font-semibold">{side.short}</td>
              {cols.map((c) => <td key={c.id} className="py-2 text-center">{ordinal(o[c.id][k])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-line px-4 py-2 text-[11px] text-dim">Assumes a 1-0 or 0-0 scoreline, and no other results moving the table. Goal difference can shift clubs level on points.</p>
    </section>
  )
}

function RoundList({ games, match, complete }: { games: RoundGame[]; match: Match; complete: boolean }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-card">
      <h2 className="border-b border-line px-4 py-3 text-xs font-semibold uppercase tracking-wide text-dim">Games this round</h2>
      <ul className="divide-y divide-line/60">
        {games.map((g) => {
          const me = g.id === match.id
          const live = g.state === 'in'
          return (
            <li key={g.id}>
              <a href={matchHref(match.league, g.id)} className={`flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-card-hi ${me ? 'bg-card-hi font-semibold' : ''}`}>
                <span className="flex min-w-0 flex-1 items-center justify-end gap-2 text-right">
                  <span className="truncate">{g.home.short}</span>
                  <Crest src={g.home.logo} name={g.home.abbr || g.home.short} size={20} />
                </span>
                {/* Score with its status underneath, so the club names get the width. */}
                <span className="tnum flex w-14 shrink-0 flex-col items-center leading-tight">
                  {g.state === 'pre' ? (
                    <>
                      <span className="text-xs">{fmtTime(g.date)}</span>
                      <span className="text-[10px] text-dim">{fmtDay(g.date).split(',')[0]}</span>
                    </>
                  ) : (
                    <>
                      <span className={live ? 'font-bold text-gun' : ''}>{g.home.score ?? 0}<span className="px-1 text-dim">-</span>{g.away.score ?? 0}</span>
                      <span className={`text-[10px] ${live ? 'font-bold text-gun' : 'text-dim'}`}>{g.statusText}</span>
                    </>
                  )}
                </span>
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <Crest src={g.away.logo} name={g.away.abbr || g.away.short} size={20} />
                  <span className="truncate">{g.away.short}</span>
                </span>
              </a>
            </li>
          )
        })}
      </ul>
      {!complete && <p className="border-t border-line px-4 py-2 text-[11px] text-dim">Part of the week could not be loaded, so this list may be missing games.</p>}
    </section>
  )
}

export function MatchTable({ match }: { match: Match }) {
  const fetcher = useCallback((signal: AbortSignal) => fetchMatchTable(match, signal), [match.id, match.league]) // eslint-disable-line react-hooks/exhaustive-deps
  const { data, error, loading, refresh } = usePolled(`mtable:${match.id}`, fetcher, (d) => {
    const anyLive = match.state === 'in' || d?.round?.games.some((g) => g.state === 'in')
    return anyLive ? LIVE_POLL_MS : match.state === 'pre' ? WAITING_POLL_MS : null
  })

  const scored = useMemo(() => (data ? liveScores(data.round?.games ?? null, match) : []), [data, match])
  const rows = useMemo(() => (data?.rows ? applyLiveScores(data.rows, scored) : null), [data, scored])
  const live = scored.length > 0

  if (loading && !data) return <><Skeleton className="h-40" /><Skeleton className="h-64" /></>
  if (error && !data) return <ErrorNote message={error} onRetry={refresh} />
  if (!data) return null

  return (
    <div className="space-y-5">
      {match.state === 'pre' && data.rows && <Outcomes rows={applyLiveScores(data.rows, [])} match={match} />}

      {rows ? (
        <section className="overflow-hidden rounded-2xl border border-line bg-card">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-dim">{live ? 'Live table' : 'Table'}</h2>
            {live && <LiveBadge />}
          </div>
          {live && <p className="border-b border-line px-4 py-2 text-[11px] text-dim">As it would stand if every game in progress finished with its current score.</p>}
          <TableRows rows={rows} match={match} live={live} />
        </section>
      ) : (
        <p className="rounded-xl border border-line bg-card px-4 py-6 text-center text-sm text-dim">The league table is unavailable right now.</p>
      )}

      {data.round && data.round.games.length > 0 && <RoundList games={data.round.games} match={match} complete={data.round.complete} />}
      {data.missing.length > 0 && <p className="text-center text-xs text-dim">Could not load: {data.missing.join('; ')}.</p>}
    </div>
  )
}
