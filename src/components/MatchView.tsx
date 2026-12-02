import { useState } from 'react'
import { ARSENAL_ID, fetchMatchDetail } from '../lib/espn'
import { usePolled } from '../lib/usePolled'
import { Lineups, MatchStats } from './MatchStats'
import { PlayByPlay } from './PlayByPlay'
import { Scoreboard } from './Scoreboard'
import { ErrorNote, Skeleton, Tabs } from './ui'

type Tab = 'plays' | 'stats' | 'lineups'

export function MatchView({ league, id }: { league: string; id: string }) {
  const [tab, setTab] = useState<Tab>('plays')
  const { data, error, loading, refresh, updatedAt } = usePolled(
    `match:${league}:${id}`,
    (signal) => fetchMatchDetail(league, id, signal),
    // Fast while in play, slow while waiting for kickoff, nothing once it's over.
    (d) => (d?.match.state === 'in' ? 15_000 : d?.match.state === 'post' ? null : 60_000),
  )

  return (
    <div className="space-y-5">
      <a href="#/" className="inline-block text-sm text-dim hover:text-ink">← All matches</a>
      {error && <ErrorNote message={error} onRetry={refresh} />}
      {loading && !data ? (
        <>
          <Skeleton className="h-60" />
          <Skeleton className="h-64" />
        </>
      ) : (
        data && (
          <>
            <Scoreboard match={data.match} clock={data.clock} />
            <div className="flex items-center justify-between">
              <Tabs
                value={tab}
                onChange={setTab}
                items={[
                  { id: 'plays', label: 'Play-by-play' },
                  { id: 'stats', label: 'Stats' },
                  { id: 'lineups', label: 'Lineups' },
                ]}
              />
              {data.match.state === 'in' && updatedAt && (
                <span className="tnum hidden text-xs text-dim sm:block">
                  Updated {new Date(updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}
                </span>
              )}
            </div>
            {tab === 'plays' && <PlayByPlay plays={data.plays} live={data.match.state === 'in'} />}
            {tab === 'stats' && <MatchStats stats={data.stats} home={data.match.home.short} away={data.match.away.short} arsenalIsHome={data.match.home.id === ARSENAL_ID} />}
            {tab === 'lineups' && <Lineups lineups={data.lineups} />}
          </>
        )
      )}
    </div>
  )
}
