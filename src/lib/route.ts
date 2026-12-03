import { useEffect, useState } from 'react'

export type Route =
  | { page: 'matches' }
  | { page: 'tables' }
  | { page: 'news' }
  | { page: 'match'; league: string; id: string }

export function parseHash(hash: string): Route {
  const [, page, league, id] = hash.replace(/^#/, '').split('/')
  if (page === 'tables') return { page: 'tables' }
  if (page === 'news') return { page: 'news' }
  if (page === 'match' && league && id) return { page: 'match', league, id }
  return { page: 'matches' }
}

export const matchHref = (league: string, id: string) => `#/match/${league}/${id}`

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash))
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
