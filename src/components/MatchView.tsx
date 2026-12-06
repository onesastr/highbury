import { useState } from 'react'
import { ARSENAL_ID, fetchMatchDetail, hasTable } from '../lib/espn'
import { usePolled } from '../lib/usePolled'
import { Lineups, MatchStats } from './MatchStats'
import { CalendarButton } from './CalendarButton'
import { MatchPreview } from './MatchPreview'
import { MatchTable } from './MatchTable'
import { PlayByPlay } from './PlayByPlay'
import { Scoreboard } from './Scoreboard'
import { ErrorNote, Skeleton, Tabs } from './ui'

type Tab = 'preview' | 'plays' | 'stats' | 'lineups' | 'table'

export function MatchView({ league, id }: { league: string; id: string }) {
  // null = the user hasn't chosen: show the preview before kickoff, the live feed otherwise.
  const [picked, setPicked] = useState<Tab | null>(null)
  const { data, error, loading, refresh, updatedAt } = usePolled(
    `match:${league}:${id}`,
    (signal) => fetchMatchDetail(league, id, signal),
    // Fast while in play, slow while waiting for kickoff, nothing once it's over.
    (d) => (d?.match.state === 'in' ? 15_000 : d?.match.state === 'post' ? null : 60_000),
  )

  const tab: Tab = picked ?? (data?.match.state === 'pre' ? 'preview' : 'plays')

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
            {data.match.state === 'pre' && (
              <div className="flex justify-center">
                <CalendarButton matches={[data.match]} />
              </div>
            )}
            <div className="flex items-center justify-between">
              <Tabs
                value={tab}
                onChange={setPicked}
                items={[
                  { id: 'preview', label: 'Preview' },
                  { id: 'plays', label: 'Play-by-play' },
                  { id: 'stats', label: 'Stats' },
                  { id: 'lineups', label: 'Lineups' },
                  ...(hasTable(league) ? [{ id: 'table' as const, label: 'Table' }] : []),
                ]}
              />
              {data.match.state === 'in' && updatedAt && (
                <span className="tnum hidden text-xs text-dim sm:block">
                  Updated {new Date(updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}
                </span>
              )}
            </div>
            {tab === 'preview' && <MatchPreview preview={data.preview} match={data.match} odds={data.odds} />}
            {tab === 'plays' && <PlayByPlay plays={data.plays} match={data.match} live={data.match.state === 'in'} />}
            {tab === 'stats' && <MatchStats stats={data.stats} home={data.match.home.short} away={data.match.away.short} arsenalIsHome={data.match.home.id === ARSENAL_ID} />}
            {tab === 'lineups' && <Lineups lineups={data.lineups} match={data.match} />}
            {tab === 'table' && <MatchTable match={data.match} />}
          </>
        )
      )}
    </div>
  )
}
