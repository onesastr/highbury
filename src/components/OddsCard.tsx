import type { Match, MatchOdds } from '../lib/types'
import { ARSENAL_ID } from '../lib/espn'

function ChanceBar({ odds, match }: { odds: MatchOdds; match: Match }) {
  const { home, draw, away } = odds.chances
  const arsenalHome = match.home.id === ARSENAL_ID
  // Arsenal's share is red; the opponent's is neutral, so the bar reads at a glance as "us vs them".
  const segments = [
    { label: match.home.short, pct: home, color: arsenalHome ? 'bg-gun' : 'bg-white/35' },
    { label: 'Draw', pct: draw, color: 'bg-white/15' },
    { label: match.away.short, pct: away, color: arsenalHome ? 'bg-white/35' : 'bg-gun' },
  ]
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full" role="img" aria-label={segments.map((s) => `${s.label} ${s.pct}%`).join(', ')}>
        {segments.map((s) => <div key={s.label} className={s.color} style={{ width: `${s.pct}%` }} />)}
      </div>
      <div className="mt-2 grid grid-cols-3 text-center">
        {segments.map((s) => (
          <div key={s.label}>
            <div className="tnum font-display text-xl font-bold">{s.pct}%</div>
            <div className="truncate text-[11px] text-dim">{s.label}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Pre-match bookmaker prices, for information. Deliberately no links to any bookmaker and no
 * "bet now" affordance, even though the data feed offers them.
 */
export function OddsCard({ odds, match }: { odds: MatchOdds; match: Match }) {
  return (
    <section className="space-y-4 rounded-2xl border border-line bg-card p-4">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-dim">Bookmaker odds</h2>
      <ChanceBar odds={odds} match={match} />

      <table className="tnum w-full text-sm">
        <thead className="text-xs text-dim">
          <tr className="border-b border-line">
            <th className="py-1.5 text-left font-medium"></th>
            <th className="py-1.5 text-center font-medium">{match.home.short}</th>
            <th className="py-1.5 text-center font-medium">Draw</th>
            <th className="py-1.5 text-center font-medium">{match.away.short}</th>
          </tr>
        </thead>
        <tbody>
          {odds.lines.map((l) => (
            <tr key={l.provider} className="border-b border-line/60 last:border-0">
              <td className="py-2 text-xs text-dim">{l.provider}</td>
              <td className="text-center font-semibold">{l.home}</td>
              <td className="text-center font-semibold">{l.draw}</td>
              <td className="text-center font-semibold">{l.away}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {odds.total && (
        <p className="tnum text-sm">
          <span className="text-dim">Goals {odds.total.line}:</span>{' '}
          <span className="font-semibold">Over {odds.total.over}</span>
          <span className="px-2 text-dim">·</span>
          <span className="font-semibold">Under {odds.total.under}</span>
          <span className="ml-2 text-xs text-dim">{odds.total.provider}</span>
        </p>
      )}

      <p className="text-xs leading-relaxed text-dim">
        Chances are the bookmakers' prices with their margin removed, not a forecast. For information only. Betting is
        for adults (21+ in most US states, 18+ elsewhere): please gamble responsibly.
      </p>
    </section>
  )
}
