import { teamHref } from '../lib/route'
import { raceHeadline } from '../lib/titleRace'
import type { TitleRace, TitleRival } from '../lib/types'
import { Crest, LiveBadge } from './ui'

function Rival({ rival }: { rival: TitleRival }) {
  // `behind` is Arsenal's points minus theirs. Show it from Arsenal's side: +4 means Arsenal are ahead.
  const diff = rival.behind
  const hand = rival.gamesInHand
  return (
    <div className="rounded-xl bg-card-hi p-3">
      <div className="flex items-center gap-2">
        <a href={teamHref(rival.teamId)} className="flex min-w-0 flex-1 items-center gap-2 hover:underline">
          <Crest src={rival.logo} name={rival.team} size={22} />
          <span className="truncate text-sm font-semibold">{rival.team}</span>
        </a>
        <span className="tnum text-xs text-dim">#{rival.rank}</span>
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className={`tnum font-display text-2xl font-extrabold ${diff > 0 ? 'text-emerald-400' : diff < 0 ? 'text-rose-400' : ''}`}>
          {diff > 0 ? `+${diff}` : diff}
        </span>
        <span className="text-xs text-dim">{diff > 0 ? 'Arsenal ahead' : diff < 0 ? 'Arsenal behind' : 'level on points'}</span>
      </div>
      <p className="tnum mt-1 text-xs text-dim">
        {rival.points} pts · {rival.played} played · max {rival.maxPoints}
      </p>
      {hand !== 0 && (
        <p className="mt-1 text-xs font-semibold text-gold">
          {hand > 0 ? `${hand} game${hand > 1 ? 's' : ''} in hand` : `Arsenal have ${-hand} in hand`}
        </p>
      )}
    </div>
  )
}


/** `live`: the numbers include games in progress, as if they ended now. */
export function TitleRaceCard({ race, live = false }: { race: TitleRace; live?: boolean }) {
  return (
    <section className="rounded-2xl border border-line bg-card p-4" aria-label="Title race">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-dim">Title race {live && <LiveBadge />}</h2>
        <span className="tnum text-xs text-dim">{race.remaining} games left · max {race.maxPoints} pts</span>
      </div>
      <p className="mb-3 font-display text-lg font-bold">{raceHeadline(race)}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {race.rivals.map((r) => <Rival key={r.teamId} rival={r} />)}
      </div>
    </section>
  )
}
