import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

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

// Squad data: ESPN's player endpoints live on a second host, and availability comes from the Fantasy
// Premier League API. NOT named /espn-web: Vite matches proxy keys by prefix, so '/espn' would swallow it.
const squadProxy = {
  '/webapi': {
    target: 'https://site.web.api.espn.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/webapi/, '/apis'),
    headers: { 'user-agent': 'Highbury/0.1 (personal Arsenal fan app)' },
  },
  '/fpl': {
    target: 'https://fantasy.premierleague.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/fpl/, '/api'),
    headers: { 'user-agent': 'Highbury/0.1 (personal Arsenal fan app)' },
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: { ...espnProxy, ...newsProxy, ...squadProxy } },
  preview: { proxy: { ...espnProxy, ...newsProxy, ...squadProxy } },
})
