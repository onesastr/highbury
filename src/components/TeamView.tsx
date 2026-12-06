import { useCallback, useMemo, useState } from 'react'
import { ARSENAL_ID, competitionName, fetchTeamPage } from '../lib/espn'
import { leaderboard, type Metric } from '../lib/leaders'
import { splitMatches } from '../lib/teamStats'
import type { FormResult, Match, Player, SplitRecord, TeamPageData } from '../lib/types'
import { usePolled } from '../lib/usePolled'
import { MatchCard } from './MatchCard'
import { Crest, ErrorNote, Skeleton, Tabs } from './ui'

const REFRESH_MS = 10 * 60_000
const PAGE_SIZE = 8

type Tab = 'fixtures' | 'results' | 'stats'

const FORM_STYLE: Record<FormResult, string> = {
  W: 'bg-emerald-500/20 text-emerald-400',
  D: 'bg-white/10 text-ink/70',
  L: 'bg-rose-500/20 text-rose-400',
}

function MatchList({ matches, empty }: { matches: Match[]; empty: string }) {
  const [all, setAll] = useState(false)
  if (matches.length === 0) {
    return <p className="rounded-xl border border-line bg-card px-4 py-8 text-center text-sm text-dim">{empty}</p>
  }
  const shown = all ? matches : matches.slice(0, PAGE_SIZE)
  return (
    <div className="space-y-2">
      {shown.map((m) => <MatchCard key={m.id} match={m} />)}
      {!all && matches.length > PAGE_SIZE && (
        <button onClick={() => setAll(true)} className="w-full rounded-xl border border-line py-2.5 text-sm font-semibold text-dim hover:text-ink">
          Show all {matches.length}
        </button>
      )}
    </div>
  )
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n))
const perGame = (total: number, played: number) => (played === 0 ? '–' : (total / played).toFixed(1))

function RecordRow({ label, r }: { label: string; r: SplitRecord }) {
  return (
    <tr className="border-b border-line/60 last:border-0">
      <td className="py-2 pl-4 text-left">{label}</td>
      <td className="text-center">{r.played}</td>
      <td className="text-center">{r.won}</td>
      <td className="text-center">{r.drawn}</td>
      <td className="text-center">{r.lost}</td>
      <td className="text-center">{r.gf}</td>
      <td className="pr-4 text-center">{r.ga}</td>
    </tr>
  )
}

function Leaders({ title, metric, players }: { title: string; metric: Metric; players: Player[] }) {
  const { rows } = leaderboard(players, metric, 3)
  return (
    <section className="rounded-2xl border border-line bg-card p-4">
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-dim">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-dim">None yet.</p>
      ) : (
        <ol className="space-y-1.5">
          {rows.map((p) => (
            <li key={p.id} className="flex items-center gap-3 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
              <span className="tnum font-display text-lg font-bold">{p.stats![metric]}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function Stats({ data }: { data: TeamPageData }) {
  const { season, standing, scorers, info } = data
  const o = season.overall
  const league = competitionName(info.league)
  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-2xl border border-line bg-card">
        <h2 className="border-b border-line px-4 py-3 text-xs font-semibold uppercase tracking-wide text-dim">{league} 2026-27</h2>
        {standing ? (
          <div className="grid grid-cols-5 gap-2 px-4 py-3 text-center sm:grid-cols-9">
            {([['Pos', String(standing.rank)], ['P', standing.played], ['W', standing.won], ['D', standing.drawn], ['L', standing.lost], ['GF', standing.gf], ['GA', standing.ga], ['GD', signed(standing.gd)], ['Pts', standing.points]] as const).map(([label, value]) => (
              <div key={label}>
                <div className={`tnum font-display text-xl font-bold ${label === 'Pts' ? 'text-gold' : ''}`}>{value}</div>
                <div className="text-[11px] text-dim">{label}</div>
              </div>
            ))}
          </div>
        ) : (
          <p className="px-4 py-3 text-sm text-dim">The league table is unavailable right now. The record below is worked out from results.</p>
        )}
        <table className="tnum w-full border-t border-line text-sm">
          <thead className="text-xs text-dim">
            <tr className="border-b border-line">
              <th className="py-2 pl-4 text-left font-medium"></th>
              {['P', 'W', 'D', 'L', 'GF', 'GA'].map((h, i) => <th key={h} className={`w-10 py-2 text-center font-medium ${i === 5 ? 'pr-4' : ''}`}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            <RecordRow label="Home" r={season.home} />
            <RecordRow label="Away" r={season.away} />
          </tbody>
        </table>
        <dl className="tnum grid grid-cols-3 gap-2 border-t border-line px-4 py-3 text-center">
          {([['Goals / game', perGame(o.gf, o.played)], ['Conceded / game', perGame(o.ga, o.played)], ['Clean sheets', String(season.cleanSheets)]] as const).map(([label, value]) => (
            // Term first for screen readers; flex-col-reverse puts the number above its label on screen.
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-[11px] text-dim">{label}</dt>
              <dd className="font-display text-xl font-bold">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {scorers ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Leaders title="Top scorers" metric="goals" players={scorers} />
          <Leaders title="Most assists" metric="assists" players={scorers} />
        </div>
      ) : (
        <p className="rounded-xl border border-line bg-card px-4 py-3 text-xs text-dim">Squad stats are unavailable right now.</p>
      )}
    </div>
  )
}

export function TeamView({ id }: { id: string }) {
  const fetcher = useCallback((signal: AbortSignal) => fetchTeamPage(id, signal), [id])
  const { data, error, loading, refresh } = usePolled(`team:${id}`, fetcher, () => REFRESH_MS)
  const [tab, setTab] = useState<Tab>('fixtures')
  const split = useMemo(() => (data ? splitMatches(data.matches) : null), [data])

  return (
    <div className="space-y-5">
      <button onClick={() => (window.history.length > 1 ? window.history.back() : (window.location.hash = '#/'))} className="text-sm text-dim hover:text-ink">
        ← Back
      </button>

      {error && !data && <ErrorNote message={error === 'Team not found' ? 'We could not find that club.' : error} onRetry={refresh} />}
      {loading && !data ? (
        <>
          <Skeleton className="h-32" />
          <Skeleton className="h-64" />
        </>
      ) : (
        data && split && (
          <>
            <section className="flex items-center gap-4 rounded-2xl border border-line bg-card p-5">
              <Crest src={data.info.logo} name={data.info.short} size={64} />
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-2xl font-extrabold leading-tight tracking-tight">{data.info.name}</h1>
                {data.info.standingSummary && <p className="text-sm text-dim">{data.info.standingSummary}</p>}
                {data.season.form.length > 0 && (
                  <ol className="mt-2 flex gap-1.5" aria-label={`Form, oldest to latest: ${data.season.form.join(' ')}`}>
                    {data.season.form.map((r, i) => (
                      <li key={i} className={`flex size-6 items-center justify-center rounded-full text-xs font-bold ${FORM_STYLE[r]}`}>{r}</li>
                    ))}
                  </ol>
                )}
              </div>
            </section>

            <Tabs
              value={tab}
              onChange={setTab}
              items={[
                { id: 'fixtures', label: 'Fixtures' },
                { id: 'results', label: 'Results' },
                { id: 'stats', label: 'Stats' },
              ]}
            />
            {tab === 'fixtures' && <MatchList matches={split.fixtures} empty="No fixtures scheduled right now." />}
            {tab === 'results' && <MatchList matches={split.results} empty="No results yet." />}
            {tab === 'stats' && <Stats data={data} />}
            {/* The Squad tab has what a generic club page cannot: injuries, photos and per-player match logs. */}
            {data.info.id === ARSENAL_ID && (
              <a href="#/squad" className="block rounded-xl border border-line bg-card px-4 py-3 text-center text-sm font-semibold text-gold hover:bg-card-hi">
                Full squad, injuries and player pages →
              </a>
            )}
            {data.missing.length > 0 && <p className="text-center text-xs text-dim">Could not load: {data.missing.join(', ')}.</p>}
          </>
        )
      )}
    </div>
  )
}
