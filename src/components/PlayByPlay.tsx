import { useState } from 'react'
import type { Play } from '../lib/types'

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

function PlayRow({ play }: { play: Play }) {
  const icon = play.isGoal ? '⚽' : ICON[play.kind]
  return (
    <li
      className={`slide-in flex gap-3 rounded-xl px-3.5 py-2.5 ${
        play.isGoal ? 'border border-gun/50 bg-gun/12' : play.isKey ? 'bg-card-hi' : ''
      }`}
    >
      <span className="tnum w-14 shrink-0 pt-0.5 text-right text-sm font-semibold text-gold">{play.minute}</span>
      <span className="w-5 shrink-0 text-center">{icon}</span>
      <p className={`min-w-0 text-sm leading-snug ${play.isGoal ? 'font-semibold' : play.isKey ? '' : 'text-ink/80'}`}>{play.text}</p>
    </li>
  )
}

export function PlayByPlay({ plays, live }: { plays: Play[]; live: boolean }) {
  const [keyOnly, setKeyOnly] = useState(false)
  const shown = keyOnly ? plays.filter((p) => p.isKey) : plays

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-dim">{live ? 'Updates automatically every 15s' : `${plays.length} entries`}</p>
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-dim">
          <input type="checkbox" checked={keyOnly} onChange={(e) => setKeyOnly(e.target.checked)} className="accent-gun" />
          Key moments only
        </label>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-xl border border-line bg-card px-4 py-8 text-center text-sm text-dim">
          Nothing to show yet. Commentary starts around lineup announcement.
        </p>
      ) : (
        <ol className="space-y-1">
          {shown.map((p) => <PlayRow key={p.key} play={p} />)}
        </ol>
      )}
    </div>
  )
}
