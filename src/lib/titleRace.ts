// Pure maths for the title-race card. Type-only imports, so it runs under `node --test`.
import type { TableRow, TitleRace, TitleRival } from './types'

const WIN_POINTS = 3

/** Null when the table is too short to mean anything (e.g. a failed or partial fetch). */
export function buildTitleRace(rows: TableRow[], teamId: string, rivalCount = 2): TitleRace | null {
  const sorted = [...rows].sort((a, b) => a.rank - b.rank)
  const me = sorted.find((r) => r.teamId === teamId)
  if (!me || sorted.length < 3) return null

  // Double round-robin: every club plays every other club home and away.
  const totalGames = (sorted.length - 1) * 2
  const left = (r: TableRow) => Math.max(0, totalGames - r.played)
  const maxPoints = (r: TableRow) => r.points + left(r) * WIN_POINTS

  const rivals: TitleRival[] = sorted
    .filter((r) => r.teamId !== teamId)
    .slice(0, rivalCount)
    .map((r) => ({
      teamId: r.teamId, team: r.team, logo: r.logo, rank: r.rank, played: r.played, points: r.points,
      behind: me.points - r.points,
      gamesInHand: left(r) - left(me),
      maxPoints: maxPoints(r),
    }))

  return {
    rank: me.rank, points: me.points, played: me.played, remaining: left(me), maxPoints: maxPoints(me), totalGames, rivals,
  }
}

/** One sentence for the headline: who is ahead, by how much. */
export function raceHeadline(race: TitleRace): string {
  const leader = race.rivals[0]
  if (!leader) return ''
  if (race.rank === 1) {
    if (leader.behind === 0) return `Level on points with ${leader.team}`
    return `${leader.behind} point${leader.behind === 1 ? '' : 's'} clear of ${leader.team}`
  }
  const gap = -leader.behind
  return gap === 0 ? `Level on points with ${leader.team}` : `${gap} point${gap === 1 ? '' : 's'} behind ${leader.team}`
}
