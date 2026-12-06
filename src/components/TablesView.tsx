import { useMemo, useState } from 'react'
import { ARSENAL_ID, TABLE_COMPETITIONS, fetchLiveGames, fetchTables } from '../lib/espn'
import { applyLiveScores, scoredGames, type LiveRow } from '../lib/liveTable'
import { usePolled } from '../lib/usePolled'
import type { TableRow } from '../lib/types'
import { teamHref } from '../lib/route'
import { buildTitleRace } from '../lib/titleRace'
import { TitleRaceCard } from './TitleRaceCard'
import { Crest, ErrorNote, LiveBadge, Skeleton, Tabs } from './ui'

function Move({ moved }: { moved: number }) {
  if (moved === 0) return <span className="text-dim/50" aria-label="no change">–</span>
  const up = moved > 0
  return (
    <span className={`tnum text-[11px] font-semibold ${up ? 'text-emerald-400' : 'text-rose-400'}`} aria-label={`${up ? 'up' : 'down'} ${Math.abs(moved)}`}>
      {up ? '▲' : '▼'}{Math.abs(moved)}
    </span>
  )
}

/** `live` rows carry how far each club has moved and whether it is playing; official rows do not. */
function TableCard({ table, showName, live }: { table: { name: string; rows: (TableRow | LiveRow)[] }; showName: boolean; live: boolean }) {
  const zones = new Map<string, string>()
  table.rows.forEach((r) => r.zoneNote && r.zoneColor && zones.set(r.zoneNote, r.zoneColor))

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-card">
      {showName && <h2 className="border-b border-line px-4 py-2.5 text-sm font-semibold">{table.name}</h2>}
      <table className="tnum w-full text-sm">
        <thead className="text-xs text-dim">
          <tr className="border-b border-line">
            <th className="w-10 py-2 pl-4 text-left font-medium">#</th>
            {live && <th className="w-9 py-2 text-left font-medium"><span className="sr-only">Change</span></th>}
            <th className="py-2 text-left font-medium">Team</th>
            <th className="w-9 py-2 text-center font-medium">P</th>
            <th className="hidden w-9 py-2 text-center font-medium sm:table-cell">W</th>
            <th className="hidden w-9 py-2 text-center font-medium sm:table-cell">D</th>
            <th className="hidden w-9 py-2 text-center font-medium sm:table-cell">L</th>
            <th className="hidden w-11 py-2 text-center font-medium sm:table-cell">GF</th>
            <th className="hidden w-11 py-2 text-center font-medium sm:table-cell">GA</th>
            <th className="w-11 py-2 text-center font-medium">GD</th>
            <th className="w-12 py-2 pr-4 text-right font-bold text-ink">Pts</th>
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r) => {
            const me = r.teamId === ARSENAL_ID
            return (
              <tr key={r.teamId} className={`border-b border-line/60 last:border-0 ${me ? 'bg-gun/12 font-semibold' : ''}`}>
                <td className="relative py-2 pl-4">
                  {r.zoneColor && (
                    <span className="absolute inset-y-1 left-0 w-1 rounded-r" style={{ background: r.zoneColor }} title={r.zoneNote} />
                  )}
                  {r.rank}
                </td>
                {live && <td><Move moved={'moved' in r ? r.moved : 0} /></td>}
                <td className="py-2">
                  <a href={teamHref(r.teamId)} className="flex items-center gap-2.5 hover:underline">
                    <Crest src={r.logo} name={r.abbr || r.team} size={22} />
                    <span className="truncate">{r.team}</span>
                    {live && 'playing' in r && r.playing && <span className="live-dot size-1.5 shrink-0 rounded-full bg-gun" title="Playing now" />}
                  </a>
                </td>
                <td className="text-center">{r.played}</td>
                <td className="hidden text-center sm:table-cell">{r.won}</td>
                <td className="hidden text-center sm:table-cell">{r.drawn}</td>
                <td className="hidden text-center sm:table-cell">{r.lost}</td>
                <td className="hidden text-center sm:table-cell">{r.gf}</td>
                <td className="hidden text-center sm:table-cell">{r.ga}</td>
                <td className="text-center">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                <td className="py-2 pr-4 text-right font-bold">{r.points}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {zones.size > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-xs text-dim">
          {[...zones].map(([note, color]) => (
            <li key={note} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: color }} />
              {note}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const LIVE_POLL_MS = 30_000
const IDLE_POLL_MS = 5 * 60_000

type View = 'live' | 'official'

export function TablesView() {
  const [slug, setSlug] = useState(TABLE_COMPETITIONS[0].slug)
  const [view, setView] = useState<View>('live')
  const tables = usePolled(`table:${slug}`, (s) => fetchTables(slug, s), () => IDLE_POLL_MS)
  // Games in progress: checked every 30s while there are some, every 5 minutes otherwise.
  const games = usePolled(`live-games:${slug}`, (s) => fetchLiveGames(slug, s), (g) => (g && g.length > 0 ? LIVE_POLL_MS : IDLE_POLL_MS))
  const { data, error, loading, refresh } = tables

  const scored = useMemo(() => scoredGames(games.data ?? []), [games.data])
  const anyLive = scored.length > 0
  // The tables with live scores added, or as ESPN has them. Official is also what you get when nothing is live.
  const shown = useMemo(() => {
    if (!data) return undefined
    const withLive = view === 'live' && anyLive
    return data.map((t) => ({ name: t.name, rows: withLive ? applyLiveScores(t.rows, scored) : t.rows }))
  }, [data, scored, view, anyLive])
  const showingLive = view === 'live' && anyLive && (shown?.some((t) => t.rows.some((r) => 'playing' in r && r.playing)) ?? false)

  // Only a single league table is a "title race": the Champions League league phase is not.
  const race = useMemo(() => (slug === 'eng.1' && shown?.length === 1 ? buildTitleRace(shown[0].rows, ARSENAL_ID) : null), [slug, shown])

  return (
    <div className="space-y-5">
      <Tabs value={slug} onChange={setSlug} items={TABLE_COMPETITIONS.map((c) => ({ id: c.slug, label: c.name }))} />
      {anyLive && (
        <div className="flex items-center justify-between gap-3">
          <Tabs value={view} onChange={setView} items={[{ id: 'live', label: 'Live' }, { id: 'official', label: 'Official' }]} />
          {showingLive && <LiveBadge />}
        </div>
      )}
      {showingLive && (
        <p className="-mt-2 text-xs text-dim">
          As it would stand if the {scored.length} game{scored.length === 1 ? '' : 's'} in progress finished with {scored.length === 1 ? 'its' : 'their'} current score. “Official” is the table ESPN has published.
        </p>
      )}
      {error && <ErrorNote message={error} onRetry={refresh} />}
      {games.error && !games.data && <p className="text-xs text-dim">Could not check for games in progress ({games.error}), so this is the official table.</p>}
      {race && <TitleRaceCard race={race} live={showingLive} />}
      {loading && !data ? (
        <Skeleton className="h-[560px]" />
      ) : (
        shown?.map((t) => <TableCard key={t.name} table={t} showName={shown.length > 1} live={showingLive} />)
      )}
    </div>
  )
}
