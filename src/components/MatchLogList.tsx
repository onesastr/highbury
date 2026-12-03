import { useMemo, useState } from 'react'
import { competitionShort } from '../lib/espn'
import { fmtDayMonth } from '../lib/format'
import { buildLogRows, summariseLog, type LogRow } from '../lib/matchLog'
import { matchHref } from '../lib/route'
import type { FormResult, LogRole, MatchLog, Player } from '../lib/types'

const RESULT_STYLE: Record<FormResult, string> = {
  W: 'bg-emerald-500/20 text-emerald-400',
  D: 'bg-white/10 text-ink/70',
  L: 'bg-rose-500/20 text-rose-400',
}
const ROLE_LABEL: Record<LogRole, string> = { started: 'Started', sub: 'Sub', unused: 'Unused sub', out: 'Not in squad' }

const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`

function notes(row: LogRow, keeper: boolean): string[] {
  const e = row.entry
  if (!e) return []
  if (keeper) return [e.saves > 0 && plural(e.saves, 'save'), e.conceded > 0 && `${e.conceded} conceded`, e.yellow > 0 && 'Yellow card', e.red > 0 && 'Red card'].filter((x): x is string => !!x)
  return [e.goals > 0 && plural(e.goals, 'goal'), e.assists > 0 && plural(e.assists, 'assist'), e.yellow > 0 && 'Yellow card', e.red > 0 && 'Red card'].filter((x): x is string => !!x)
}

function Summary({ rows, keeper }: { rows: LogRow[]; keeper: boolean }) {
  const t = summariseLog(rows, keeper)
  const cells: [string, number][] = keeper
    ? [['Apps', t.apps], ['Starts', t.starts], ['Saves', t.saves], ['Conceded', t.conceded]]
    : [['Apps', t.apps], ['Starts', t.starts], ['Goals', t.goals], ['Assists', t.assists]]
  return (
    <div className="grid grid-cols-4 gap-2 border-b border-line px-4 py-3">
      {cells.map(([label, value]) => (
        <div key={label} className="text-center">
          <div className="tnum font-display text-xl font-bold">{value}</div>
          <div className="text-[11px] text-dim">{label}</div>
        </div>
      ))}
    </div>
  )
}

function MatchRows({ rows, keeper }: { rows: LogRow[]; keeper: boolean }) {
  return (
    <ul className="divide-y divide-line/60">
      {rows.map((r) => {
        const n = notes(r, keeper)
        const missed = r.role === 'out' || r.role === 'unused'
        return (
          <li key={r.match.id}>
            <a href={matchHref(r.match.league, r.match.id)} className={`flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-card-hi ${missed ? 'opacity-60' : ''}`}>
              <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${RESULT_STYLE[r.match.result]}`}>{r.match.result}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{r.match.away ? '@ ' : ''}{r.match.opponent}</span>
                <span className="tnum px-2 text-dim">{r.match.score}</span>
                <span className="block text-xs text-dim">
                  {fmtDayMonth(r.match.date)} · {competitionShort(r.match.league)} · {ROLE_LABEL[r.role]}
                  {r.entry && !keeper && r.entry.shots > 0 ? ` · ${plural(r.entry.shots, 'shot')}` : ''}
                </span>
              </span>
              {n.length > 0 && <span className="shrink-0 text-right text-xs font-semibold text-gold">{n.join(', ')}</span>}
            </a>
          </li>
        )
      })}
    </ul>
  )
}

/** Every Arsenal match this season, across competitions, with what this player did in each. */
export function MatchLogList({ log, player }: { log: MatchLog; player: Player }) {
  const [comp, setComp] = useState('all')
  const all = useMemo(() => buildLogRows(log, player.id), [log, player.id])
  const keeper = player.position === 'GK'

  const slugs = [...new Set(log.matches.map((m) => m.league))]
  const rows = comp === 'all' ? all : all.filter((r) => r.match.league === comp)
  // A player who has not played at all would otherwise get a wall of identical "Not in squad" rows.
  const dormant = summariseLog(all, keeper).apps === 0
  const benched = all.filter((r) => r.role === 'unused').length

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-dim">Match log</h2>
        {slugs.length > 1 && (
          <div className="flex gap-1.5" role="group" aria-label="Filter match log">
            {['all', ...slugs].map((s) => (
              <button
                key={s}
                onClick={() => setComp(s)}
                aria-pressed={comp === s}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${comp === s ? 'border-gold text-gold' : 'border-line text-dim hover:text-ink'}`}
              >
                {s === 'all' ? 'All' : competitionShort(s)}
              </button>
            ))}
          </div>
        )}
      </div>
      {dormant ? (
        <p className="border-b border-line px-4 py-3 text-sm text-dim">
          No appearances this season yet{benched > 0 ? `, on the bench ${plural(benched, 'time')}` : ''}.
        </p>
      ) : (
        <Summary rows={rows} keeper={keeper} />
      )}
      {dormant ? (
        <details className="px-4 py-3 text-sm">
          <summary className="cursor-pointer select-none text-xs font-semibold text-dim">Show all {rows.length} matches</summary>
          <div className="-mx-4 mt-3"><MatchRows rows={rows} keeper={keeper} /></div>
        </details>
      ) : (
        <MatchRows rows={rows} keeper={keeper} />
      )}
      {log.failed > 0 && (
        <p className="border-t border-line px-4 py-2.5 text-xs text-dim">
          {plural(log.failed, 'match', 'matches')} could not be loaded, so this log may be missing games.
        </p>
      )}
    </section>
  )
}
