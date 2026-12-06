import { useMemo, useState } from 'react'
import { ARSENAL_ID, TABLE_COMPETITIONS, fetchTables } from '../lib/espn'
import { usePolled } from '../lib/usePolled'
import type { Table } from '../lib/types'
import { teamHref } from '../lib/route'
import { buildTitleRace } from '../lib/titleRace'
import { TitleRaceCard } from './TitleRaceCard'
import { Crest, ErrorNote, Skeleton, Tabs } from './ui'

function TableCard({ table, showName }: { table: Table; showName: boolean }) {
  const zones = new Map<string, string>()
  table.rows.forEach((r) => r.zoneNote && r.zoneColor && zones.set(r.zoneNote, r.zoneColor))

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-card">
      {showName && <h2 className="border-b border-line px-4 py-2.5 text-sm font-semibold">{table.name}</h2>}
      <table className="tnum w-full text-sm">
        <thead className="text-xs text-dim">
          <tr className="border-b border-line">
            <th className="w-10 py-2 pl-4 text-left font-medium">#</th>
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
                <td className="py-2">
                  <a href={teamHref(r.teamId)} className="flex items-center gap-2.5 hover:underline">
                    <Crest src={r.logo} name={r.abbr || r.team} size={22} />
                    <span className="truncate">{r.team}</span>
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

export function TablesView() {
  const [slug, setSlug] = useState(TABLE_COMPETITIONS[0].slug)
  const { data, error, loading, refresh } = usePolled(`table:${slug}`, (s) => fetchTables(slug, s), () => 5 * 60_000)

  // Only a single league table is a "title race": the Champions League league phase is not.
  const race = useMemo(() => (slug === 'eng.1' && data?.length === 1 ? buildTitleRace(data[0].rows, ARSENAL_ID) : null), [slug, data])

  return (
    <div className="space-y-5">
      <Tabs value={slug} onChange={setSlug} items={TABLE_COMPETITIONS.map((c) => ({ id: c.slug, label: c.name }))} />
      {error && <ErrorNote message={error} onRetry={refresh} />}
      {race && <TitleRaceCard race={race} />}
      {loading && !data ? (
        <Skeleton className="h-[560px]" />
      ) : (
        data?.map((t) => <TableCard key={t.name} table={t} showName={data.length > 1} />)
      )}
    </div>
  )
}
