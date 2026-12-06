import type { FormGame, FormResult, H2HGame, Match, MatchOdds, PreviewData } from '../lib/types'
import { fmtDayMonth, fmtMonthYear } from '../lib/format'
import { MatchInsights } from './MatchInsights'
import { MatchNews } from './MatchNews'
import { OddsCard } from './OddsCard'
import { WhereToWatch } from './WhereToWatch'

const RESULT_STYLE: Record<FormResult, string> = {
  W: 'bg-emerald-500/20 text-emerald-400',
  D: 'bg-white/10 text-ink/70',
  L: 'bg-rose-500/20 text-rose-400',
}
const RESULT_WORD: Record<FormResult, string> = { W: 'Win', D: 'Draw', L: 'Loss' }

function FormRow({ team, games }: { team: string; games: FormGame[] }) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold">{team}</h3>
      {games.length === 0 ? (
        <p className="text-sm text-dim">No recent games.</p>
      ) : (
        <ol className="grid grid-cols-5 gap-2">
          {games.map((g) => (
            <li
              key={g.id}
              className="flex flex-col items-center gap-1"
              aria-label={`${RESULT_WORD[g.result]} ${g.goalsFor}-${g.goalsAgainst} ${g.away ? 'away at' : 'at home to'} ${g.opponentName}, ${fmtDayMonth(g.date)}`}
            >
              <span className={`flex size-9 items-center justify-center rounded-full text-sm font-bold ${RESULT_STYLE[g.result]}`}>
                {g.result}
              </span>
              <span className="tnum text-xs font-medium">{g.goalsFor}-{g.goalsAgainst}</span>
              <span className="text-[11px] text-dim">{g.away ? '@' : ''}{g.opponent}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function Meeting({ game }: { game: H2HGame }) {
  const { home, away } = game
  return (
    <li className="flex items-center gap-3 px-4 py-2.5 text-sm">
      <span className="w-20 shrink-0 text-xs text-dim">{fmtMonthYear(game.date)}</span>
      <span className="tnum flex-1 font-medium">
        {home.abbr} {home.score ?? '-'}<span className="px-1 text-dim">-</span>{away.score ?? '-'} {away.abbr}
      </span>
      <span className="hidden truncate text-xs text-dim sm:block">{game.competition.replace(/^\d{4}-\d{2} /, '')}</span>
      {game.arsenalResult && (
        <span
          className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${RESULT_STYLE[game.arsenalResult]}`}
          aria-label={`Arsenal: ${RESULT_WORD[game.arsenalResult]}`}
        >
          {game.arsenalResult}
        </span>
      )}
    </li>
  )
}

export function MatchPreview({ preview, match, odds }: { preview: PreviewData; match: Match; odds: MatchOdds | null }) {
  const { homeForm, awayForm, meetings } = preview
  const showWatch = match.state !== 'post'
  // Insights and news are worked out elsewhere, so a fixture with no form or head-to-head still gets them.
  if (homeForm.length + awayForm.length + meetings.length === 0 && !odds && !showWatch) {
    return (
      <div className="space-y-5">
        <p className="rounded-xl border border-line bg-card px-4 py-8 text-center text-sm text-dim">
          No form or head-to-head data for this fixture.
        </p>
        <MatchInsights match={match} meetings={meetings} />
        <MatchNews match={match} />
      </div>
    )
  }

  const tally = { W: 0, D: 0, L: 0 }
  meetings.forEach((g) => g.arsenalResult && tally[g.arsenalResult]++)
  const counted = tally.W + tally.D + tally.L

  return (
    <div className="space-y-5">
      <WhereToWatch broadcasts={match.broadcasts} state={match.state} />
      <MatchInsights match={match} meetings={meetings} />
      <section className="space-y-5 rounded-2xl border border-line bg-card p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-dim">Form · last 5 before this match</h2>
        <FormRow team={match.home.short} games={homeForm} />
        <FormRow team={match.away.short} games={awayForm} />
      </section>

      {meetings.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-line bg-card">
          <div className="flex items-baseline justify-between border-b border-line px-4 py-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-dim">Head to head · last {meetings.length}</h2>
            {counted > 0 && (
              <span className="tnum text-xs text-dim">
                Arsenal <span className="font-semibold text-ink">{tally.W}W {tally.D}D {tally.L}L</span>
              </span>
            )}
          </div>
          <ul className="divide-y divide-line/60">
            {meetings.map((g) => <Meeting key={g.id} game={g} />)}
          </ul>
        </section>
      )}

      {odds && <OddsCard odds={odds} match={match} />}
      <MatchNews match={match} />
    </div>
  )
}
