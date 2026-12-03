import { useMemo } from 'react'
import { attachAvailability, attachPhotoCodes, fetchSquadExtras } from './fpl'
import type { Availability, Player } from './types'
import { usePolled } from './usePolled'

const REFRESH_MS = 10 * 60_000

/**
 * Injuries and photos come from a different provider than the squad, so they are a bonus layer: when
 * the call fails the squad still renders, and `failed` + `reason` let the page say so instead of
 * implying "everyone is fit" or silently showing no faces.
 */
export function useSquadExtras(players: Player[] | undefined) {
  const { data, error, loading } = usePolled('squad-extras', fetchSquadExtras, () => REFRESH_MS)
  const availability = useMemo(
    () => (players && data ? attachAvailability(players, data.availability) : new Map<string, Availability>()),
    [players, data],
  )
  const photoCodes = useMemo(
    () => (players && data ? attachPhotoCodes(players, data.photoCodes) : new Map<string, number>()),
    [players, data],
  )
  return { availability, photoCodes, loading: loading && !data, failed: !data && !!error, reason: error }
}
