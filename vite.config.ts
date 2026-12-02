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

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: espnProxy },
  preview: { proxy: espnProxy },
})
