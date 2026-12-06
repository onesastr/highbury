import { useMemo, useState } from 'react'
import { COMPETITIONS, fetchArsenalMatches, fetchMatchDetail } from '../lib/espn'
import { usePolled } from '../lib/usePolled'
import type { Match } from '../lib/types'
import { matchHref } from '../lib/route'
import { CalendarButton } from './CalendarButton'
import { MatchCard } from './MatchCard'
import { Scoreboard } from './Scoreboard'
import { ErrorNote, Skeleton, Tabs } from './ui'

const LIVE_POLL_MS = 30_000
const IDLE_POLL_MS = 5 * 60_000

/** Live hero: the schedule feed has no clock data, so pull the match detail to drive the ticking clock. */
function LiveHero({ match, href }: { match: Match; href: string }) {
  const { data } = usePolled(
    `hero:${match.id}`,
    (signal) => fetchMatchDetail(match.league, match.id, signal),
    () => 15_000,
  )
  return <Scoreboard match={data?.match ?? match} eyebrow="Happening now" clock={data?.clock} href={href} />
}

export function MatchesView() {
  const { data, error, loading, refresh } = usePolled('matches', fetchArsenalMatches, (d) =>
    d?.some((m) => m.state === 'in') ? LIVE_POLL_MS : IDLE_POLL_MS,
  )
  const [tab, setTab] = useState<'fixtures' | 'results'>('fixtures')
  const [comp, setComp] = useState<string>('all')

  const { live, hero, fixtures, results } = useMemo(() => {
    const all = data ?? []
    const filtered = comp === 'all' ? all : all.filter((m) => m.league === comp)
    const liveNow = all.filter((m) => m.state === 'in')
    return {
      live: liveNow,
      hero: liveNow[0] ?? all.find((m) => m.state === 'pre'),
      fixtures: filtered.filter((m) => m.state === 'pre'),
      results: filtered.filter((m) => m.state === 'post').reverse(),
    }
  }, [data, comp])

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-56" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
    )
  }

  const shown: Match[] = tab === 'fixtures' ? fixtures : results
  const present = new Set((data ?? []).map((m) => m.league))

  return (
    <div className="space-y-6">
      {error && <ErrorNote message={error} onRetry={refresh} />}

      {hero && (
        hero.state === 'in'
          ? <LiveHero match={hero} href={matchHref(hero.league, hero.id)} />
          : <Scoreboard match={hero} eyebrow="Next up" href={matchHref(hero.league, hero.id)} />
      )}

      {live.length > 1 && (
        <div className="space-y-2">
          {live.slice(1).map((m) => <MatchCard key={m.id} match={m} />)}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'fixtures', label: 'Fixtures' },
            { id: 'results', label: 'Results' },
          ]}
        />
        <div className="flex flex-wrap gap-1.5">
          {[{ slug: 'all', short: 'All' }, ...COMPETITIONS.filter((c) => present.has(c.slug))].map((c) => (
            <button
              key={c.slug}
              onClick={() => setComp(c.slug)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                comp === c.slug ? 'border-gold text-gold' : 'border-line text-dim hover:text-ink'
              }`}
            >
              {c.short}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-line bg-card px-4 py-8 text-center text-sm text-dim">
          No {tab} for this competition.
        </p>
      ) : (
        <div className="space-y-2">
          {tab === 'fixtures' && (
            <div className="flex justify-end pb-1">
              <CalendarButton matches={shown} />
            </div>
          )}
          {shown.map((m) => <MatchCard key={m.id} match={m} />)}
        </div>
      )}
    </div>
  )
}
