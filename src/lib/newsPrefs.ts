import { useCallback, useEffect, useState } from 'react'
import { parseCachedNews, serializeNews, type CachedNews, type NewsResult } from './news'
import { readStored, writeStored } from './storage'

const CACHE_KEY = 'highbury:news:cache'
const MUTED_KEY = 'highbury:news:muted'
const SEEN_KEY = 'highbury:news:lastSeen'

export const loadCachedNews = (): CachedNews | null => parseCachedNews(readStored(CACHE_KEY))
export const saveCachedNews = (result: NewsResult) => writeStored(CACHE_KEY, serializeNews(result, Date.now()))

/** Outlets the user has hidden. Persisted; a corrupt value just means "nothing muted". */
export function useMutedSources(): [Set<string>, (name: string) => void] {
  const [muted, setMuted] = useState<Set<string>>(() => {
    try {
      const raw: unknown = JSON.parse(readStored(MUTED_KEY) ?? '[]')
      return new Set(Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string') : [])
    } catch {
      return new Set()
    }
  })
  const toggle = useCallback((name: string) => {
    setMuted((prev) => {
      const next = new Set(prev)
      if (!next.delete(name)) next.add(name)
      writeStored(MUTED_KEY, JSON.stringify([...next]))
      return next
    })
  }, [])
  return [muted, toggle]
}

/**
 * When the user last left the News tab (null on the very first visit, so nothing is "new" yet).
 * The previous value is captured once at mount; the fresh timestamp is written on leave/hide, so the
 * unread markers stay put for the whole visit instead of vanishing the moment you look at them.
 */
export function useLastSeen(): number | null {
  const [previous] = useState(() => {
    const t = Number(readStored(SEEN_KEY))
    return t > 0 ? t : null
  })
  useEffect(() => {
    const mark = () => writeStored(SEEN_KEY, String(Date.now()))
    const onVisibility = () => document.visibilityState === 'hidden' && mark()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', mark)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', mark)
      mark()
    }
  }, [])
  return previous
}
