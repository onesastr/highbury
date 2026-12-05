import { useEffect, useState } from 'react'
import { ARSENAL_ID } from './espn'

export type Route =
  | { page: 'matches' }
  | { page: 'tables' }
  | { page: 'news' }
  | { page: 'squad' }
  | { page: 'player'; id: string }
  | { page: 'team'; id: string }
  | { page: 'match'; league: string; id: string }

export function parseHash(hash: string): Route {
  const [, page, league, id] = hash.replace(/^#/, '').split('/')
  if (page === 'tables') return { page: 'tables' }
  if (page === 'news') return { page: 'news' }
  if (page === 'squad') return { page: 'squad' }
  if (page === 'player' && league) return { page: 'player', id: league } // 2nd segment is the id here
  if (page === 'team' && league) return { page: 'team', id: league } // 2nd segment is the id here
  if (page === 'match' && league && id) return { page: 'match', league, id }
  return { page: 'matches' }
}

// Arsenal already have the Squad tab, which is richer than a generic club page.
export const teamHref = (id: string) => (id === ARSENAL_ID ? '#/squad' : `#/team/${encodeURIComponent(id)}`)
export const playerHref = (id: string) => `#/player/${id}`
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
