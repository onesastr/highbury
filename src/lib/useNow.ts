import { useEffect, useState } from 'react'

/** Current time in ms, re-rendering every `everyMs`. Pass null to stop ticking. */
export function useNow(everyMs: number | null): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (everyMs === null) return
    // Refresh immediately on (re)start, otherwise the first frame after a pause (e.g. halftime)
    // would render with a stale timestamp for up to a second.
    const kick = setTimeout(() => setNow(Date.now()), 0)
    const t = setInterval(() => setNow(Date.now()), everyMs)
    return () => {
      clearTimeout(kick)
      clearInterval(t)
    }
  }, [everyMs])
  return now
}
