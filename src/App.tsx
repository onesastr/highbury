import { MatchView } from './components/MatchView'
import { MatchesView } from './components/MatchesView'
import { NewsView } from './components/NewsView'
import { PlayerView } from './components/PlayerView'
import { SquadView } from './components/SquadView'
import { TeamView } from './components/TeamView'
import { TablesView } from './components/TablesView'
import { useRoute } from './lib/route'

function NavLink({ href, active, children }: { href: string; active: boolean; children: string }) {
  return (
    <a
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`rounded-lg px-2.5 py-1.5 text-sm font-semibold sm:px-3 transition-colors ${
        active ? 'bg-white/10 text-ink' : 'text-dim hover:text-ink'
      }`}
    >
      {children}
    </a>
  )
}

export default function App() {
  const route = useRoute()
  return (
    <div className="mx-auto min-h-dvh max-w-3xl px-4 pb-16">
      <header className="flex items-center justify-between py-5">
        <a href="#/" className="flex items-center gap-2.5">
          <img src="/favicon.svg" alt="" className="size-8" />
          <span className="hidden font-display text-lg font-extrabold tracking-tight sm:inline">Highbury</span>
        </a>
        <nav className="flex gap-1">
          <NavLink href="#/" active={route.page === 'matches' || route.page === 'match'}>Matches</NavLink>
          <NavLink href="#/tables" active={route.page === 'tables'}>Tables</NavLink>
          <NavLink href="#/news" active={route.page === 'news'}>News</NavLink>
          <NavLink href="#/squad" active={route.page === 'squad' || route.page === 'player'}>Squad</NavLink>
        </nav>
      </header>
      <main>
        {route.page === 'matches' && <MatchesView />}
        {route.page === 'tables' && <TablesView />}
        {route.page === 'news' && <NewsView />}
        {route.page === 'squad' && <SquadView />}
        {route.page === 'player' && <PlayerView key={route.id} id={route.id} />}
        {route.page === 'team' && <TeamView key={route.id} id={route.id} />}
        {route.page === 'match' && <MatchView key={route.id} league={route.league} id={route.id} />}
      </main>
    </div>
  )
}
