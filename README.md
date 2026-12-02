# Highbury

Arsenal matchday app: fixtures and results across every competition, league tables,
and a live scoreline with play-by-play.

## Run it

```sh
npm install
npm run dev                         # http://localhost:5173
npm run build && npm run preview    # production build, proxy included
```

## What's in it

- **Matches**: live match hero, upcoming fixtures, results, filter by competition (PL, UCL, EFL, FA Cup).
- **Tables**: Premier League and Champions League league phase, Arsenal highlighted, qualification zones.
- **Match page**: scoreline, play-by-play (with a key-moments filter), team stats, lineups.
  Polls every 15s while the match is live, once a minute before kickoff, and not at all after full time.

## How the data flows

Data comes from ESPN's public JSON endpoints (no API key). **It is an unofficial API** and can
change without notice, so everything that knows its shape lives in one file: `src/lib/espn.ts`.

The browser never calls ESPN directly. It calls same-origin `/espn/*`, which Vite proxies to
`site.api.espn.com` (see `vite.config.ts`), because:

- ESPN's CDN returns 403 to headless/automated browser user agents; the proxy sends its own.
- It keeps CORS policy out of the picture and gives us one place to add caching.

The proxy exists only in `vite dev` and `vite preview`. If this ever gets deployed as static
files, it needs an equivalent (a small server, or a Cloudflare/Vercel rewrite).

## Layout

```
src/lib/espn.ts       ESPN fetch + normalize into our own types (the only provider-aware file)
src/lib/types.ts      Domain types: Match, Play, Table, ...
src/lib/usePolled.ts  Fetch + adaptive polling hook (pauses on hidden tab, keeps stale data on error)
src/lib/route.ts      Tiny hash router
src/components/       MatchesView, MatchView, TablesView, PlayByPlay, MatchStats, Scoreboard, ...
```

## Known gaps

- FA Cup is wired up but ESPN returns no Arsenal fixtures for it yet.
- Hash routing, no service worker / PWA yet.
- No tests yet. The normalizers in `espn.ts` are the part worth covering first.
