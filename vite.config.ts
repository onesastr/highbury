import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, type Plugin } from 'vite'
import { GET as availability } from './api/availability.ts'
import { GET as matchlog } from './api/matchlog.ts'
import { GET as round } from './api/round.ts'

// The browser talks to same-origin /espn/*; Vite forwards to ESPN. This avoids depending on
// an unofficial API's CORS policy, and gives us one place to add caching or swap providers.
// We also send our own plain User-Agent: ESPN's CDN (Akamai) 403s headless/automated browser
// UAs, and there's no reason to leak the visitor's browser fingerprint upstream anyway.
const espnProxy = {
  '/espn': {
    target: 'https://site.api.espn.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/espn/, '/apis'),
    headers: { 'user-agent': 'Highbury/0.1 (personal Arsenal fan app)' },
  },
}

// News feeds: one same-origin path per publisher (RSS has no CORS headers). The upstream URLs must be
// the final ones, since a proxy does not follow redirects (arsenalinsider.com 301s to www.).
// Keep in sync with the /feeds/* rewrites in vercel.json.
const feedProxy = (target: string, path: string) => ({
  target,
  changeOrigin: true,
  rewrite: () => path,
  headers: { 'user-agent': 'Highbury/0.1 (personal Arsenal fan app)' },
})
const newsProxy = {
  '/feeds/bbc': feedProxy('https://feeds.bbci.co.uk', '/sport/football/teams/arsenal/rss.xml'),
  '/feeds/football-london': feedProxy('https://www.football.london', '/arsenal-fc/?service=rss'),
  '/feeds/arseblog': feedProxy('https://arseblog.com', '/feed/'),
  '/feeds/justarsenal': feedProxy('https://www.justarsenal.com', '/feed'),
  '/feeds/arsenalinsider': feedProxy('https://www.arsenalinsider.com', '/feed/'),
}

// Squad data: ESPN's player endpoints live on a second host. NOT named /espn-web: Vite matches proxy keys by prefix, so '/espn' would swallow it.
const squadProxy = {
  '/webapi': {
    target: 'https://site.web.api.espn.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/webapi/, '/apis'),
    headers: { 'user-agent': 'Highbury/0.1 (personal Arsenal fan app)' },
  },
}

// The /api/* handlers are Vercel Functions in production (api/*.ts). Run the very same handlers under
// `dev` and `preview` so what we test locally is the code that ships.
const apiRoutes: Record<string, (req: Request) => Promise<Response>> = {
  '/api/availability': availability,
  '/api/matchlog': matchlog,
  '/api/round': round,
}
const serve = (handler: (req: Request) => Promise<Response>) => async (req: IncomingMessage, res: ServerResponse) => {
  // `originalUrl` still has the /api/... prefix that connect strips from `url`; handlers read the query from it.
  const r = await handler(new Request(`http://localhost${(req as IncomingMessage & { originalUrl?: string }).originalUrl ?? req.url ?? ''}`))
  res.statusCode = r.status
  r.headers.forEach((value, key) => res.setHeader(key, value))
  res.end(await r.text())
}
const localApi = (): Plugin => ({
  name: 'highbury-local-api',
  configureServer: (server) => void Object.entries(apiRoutes).forEach(([path, h]) => server.middlewares.use(path, serve(h))),
  configurePreviewServer: (server) => void Object.entries(apiRoutes).forEach(([path, h]) => server.middlewares.use(path, serve(h))),
})

export default defineConfig({
  plugins: [react(), tailwindcss(), localApi()],
  server: { proxy: { ...espnProxy, ...newsProxy, ...squadProxy } },
  preview: { proxy: { ...espnProxy, ...newsProxy, ...squadProxy } },
})
