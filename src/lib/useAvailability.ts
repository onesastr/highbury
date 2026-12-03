import { useMemo } from 'react'
import { attachAvailability, fetchAvailability } from './fpl'
import type { Availability, Player } from './types'
import { usePolled } from './usePolled'

const REFRESH_MS = 10 * 60_000

/**
 * Availability is a bonus layer: it comes from a different provider than the squad, so when it
 * fails the squad still renders and `failed` lets the page say so instead of implying "all fit".
 */
export function useAvailability(players: Player[] | undefined) {
  const { data, error, loading } = usePolled('availability', fetchAvailability, () => REFRESH_MS)
  const byPlayer = useMemo(
    () => (players && data ? attachAvailability(players, data) : new Map<string, Availability>()),
    [players, data],
  )
  return { byPlayer, loading: loading && !data, failed: !data && !!error, reason: error }
}
