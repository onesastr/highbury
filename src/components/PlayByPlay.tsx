import { Fragment, useRef, useState } from 'react'
import { ARSENAL_ID } from '../lib/espn'
import { PLAY_FILTERS, filterPlays, periodHeadings, type PlayFilter } from '../lib/plays'
import type { Match, Play } from '../lib/types'
import { EventPitch } from './EventPitch'

const ICON: Record<string, string> = {
  'yellow-card': '🟨',
  'red-card': '🟥',
  'yellow-red-card': '🟥',
  substitution: '🔁',
  'shot-hit-woodwork': '🥅',
  'penalty---missed': '❌',
  'penalty---saved': '🧤',
  var: '📺',
}

function PlayRow({ play, selected, onSelect }: { play: Play; selected: boolean; onSelect?: () => void }) {
  const icon = play.isGoal ? '⚽' : ICON[play.kind]
  const style = `slide-in flex gap-3 rounded-xl px-3.5 py-2.5 text-left ${
    play.isGoal ? 'border border-gun/50 bg-gun/12' : play.isKey ? 'bg-card-hi' : ''
  } ${selected ? 'ring-2 ring-gold' : ''}`
  const body = (
    <>
      <span className="tnum w-14 shrink-0 pt-0.5 text-right text-sm font-semibold text-gold">{play.minute}</span>
      <span className="w-5 shrink-0 text-center">{icon}</span>
      <p className={`min-w-0 text-sm leading-snug ${play.isGoal ? 'font-semibold' : play.isKey ? '' : 'text-ink/80'}`}>{play.text}</p>
    </>
  )
  // Events with a spot on the pitch are buttons; everything else is plain text.
  return (
    <li>
      {onSelect ? (
        <button onClick={onSelect} aria-pressed={selected} aria-label={`Show on pitch: ${play.minute} ${play.text}`} className={`${style} w-full hover:bg-card-hi`}>
          {body}
        </button>
      ) : (
        <div className={style}>{body}</div>
      )}
    </li>
  )
}

export function PlayByPlay({ plays, match, live }: { plays: Play[]; match: Match; live: boolean }) {
  const [filter, setFilter] = useState<PlayFilter>('all')
  const [picked, setPicked] = useState<string | null>(null)
  const pitchRef = useRef<HTMLDivElement>(null)

  const shown = filterPlays(plays, filter)
  const located = shown.filter((p) => p.at && p.teamId)
  // Live: follow the newest located event until the user picks one. Finished: nothing selected until they do.
  const pickedStillShown = picked !== null && located.some((p) => p.key === picked)
  const selectedKey = pickedStillShown ? picked : live ? (located[0]?.key ?? null) : null
  const selected = located.find((p) => p.key === selectedKey)

  const select = (key: string) => {
    setPicked((cur) => (cur === key ? null : key))
    pitchRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) // no-op when the pitch is already on screen
  }

  const redIsHome = match.away.id !== ARSENAL_ID
  const headings = periodHeadings(shown)

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Filter events" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {PLAY_FILTERS.map((f) => (
          <button
            key={f.id}
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
              filter === f.id ? 'border-gun bg-gun text-white' : 'border-line text-dim hover:text-ink'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {located.length > 0 && (
        <div ref={pitchRef} className="space-y-2">
          <EventPitch plays={located} homeId={match.home.id} redIsHome={redIsHome} selectedKey={selectedKey} onSelect={select} />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-xs text-dim">
            <span className="flex items-center gap-3">
              <span className="flex items-center gap-1.5"><i className={`size-2.5 rounded-full ${redIsHome ? 'bg-gun' : 'bg-ink'}`} />{match.home.short}</span>
              <span className="flex items-center gap-1.5"><i className={`size-2.5 rounded-full ${redIsHome ? 'bg-ink' : 'bg-gun'}`} />{match.away.short}</span>
            </span>
            <span>● on target · ○ off or blocked · ◆ corner · ✕ offside</span>
          </div>
          <p aria-live="polite" className="min-h-5 px-1 text-sm">
            {selected ? (
              <>
                <span className="tnum font-semibold text-gold">{selected.minute}</span> {selected.text}
              </>
            ) : (
              <span className="text-dim">Tap a dot or an event to see where it happened.</span>
            )}
          </p>
        </div>
      )}

      <p className="text-xs text-dim">{live ? 'Updates automatically every 15s' : `${shown.length} entries`}</p>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-line bg-card px-4 py-8 text-center text-sm text-dim">
          {plays.length === 0 ? 'Nothing to show yet. Commentary starts around lineup announcement.' : 'No events of that kind in this match.'}
        </p>
      ) : (
        <ol className="space-y-1">
          {shown.map((p, i) => (
            <Fragment key={p.key}>
              {headings[i] && (
                <li aria-hidden className="px-3.5 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-dim">
                  {headings[i]}
                </li>
              )}
              <PlayRow play={p} selected={p.key === selectedKey} onSelect={p.at && p.teamId ? () => select(p.key) : undefined} />
            </Fragment>
          ))}
        </ol>
      )}
    </div>
  )
}
