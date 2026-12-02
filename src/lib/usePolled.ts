import { useCallback, useEffect, useRef, useState } from 'react'

export interface Polled<T> {
  data: T | undefined
  error: string | null
  loading: boolean
  updatedAt: number | null
  refresh: () => void
}

/**
 * Fetch, then re-fetch on a schedule the caller controls.
 * `nextDelay` sees the latest data and returns ms until the next poll, or null to stop
 * (so finished matches and idle pages cost zero requests). Polling pauses while the tab is hidden.
 */
export function usePolled<T>(
  key: string,
  fetcher: (signal: AbortSignal) => Promise<T>,
  nextDelay: (data: T | undefined) => number | null,
): Polled<T> {
  const [state, setState] = useState<Omit<Polled<T>, 'refresh'>>({
    data: undefined, error: null, loading: true, updatedAt: null,
  })
  const [tick, setTick] = useState(0)
  const fetcherRef = useRef(fetcher)
  const delayRef = useRef(nextDelay)
  fetcherRef.current = fetcher
  delayRef.current = nextDelay

  useEffect(() => {
    const ctrl = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let latest: T | undefined
    setState({ data: undefined, error: null, loading: true, updatedAt: null })

    const run = async () => {
      try {
        latest = await fetcherRef.current(ctrl.signal)
        setState({ data: latest, error: null, loading: false, updatedAt: Date.now() })
      } catch (e) {
        if (ctrl.signal.aborted) return
        // Keep stale data on screen; a failed poll shouldn't blank a live scoreboard.
        setState((s) => ({ ...s, error: e instanceof Error ? e.message : String(e), loading: false }))
      }
      schedule()
    }
    const schedule = () => {
      const ms = delayRef.current(latest)
      if (ms !== null && !ctrl.signal.aborted) timer = setTimeout(run, ms)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !ctrl.signal.aborted) {
        clearTimeout(timer)
        void run()
      }
    }
    void run()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      ctrl.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [key, tick])

  const refresh = useCallback(() => setTick((t) => t + 1), [])
  return { ...state, refresh }
}
