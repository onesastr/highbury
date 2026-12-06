import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { clearClubResults, fetchClubResults, hasTable, isDomesticLeague, fetchTeamMatches } from '../src/lib/espn.ts'
import { fetchMatchInsights } from '../src/lib/matchInsights.ts'
import { toPreview } from '../src/lib/espn.ts'
import type { Match } from '../src/lib/types.ts'

const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
const schedules = load('schedules-arsenal-spurs-2026-12-05').schedules
const tableJson = load('table-pl-2026-12-05')
const meetings = toPreview(load('summary-pre-spurs'), '367', '359').meetings
const infoFor = (id: string) => ({ team: { id, displayName: id === '359' ? 'Arsenal' : 'Tottenham Hotspur', shortDisplayName: id === '359' ? 'Arsenal' : 'Spurs', defaultLeague: { slug: 'eng.1' } } })

const side = (id: string, short: string): Match['home'] => ({ id, name: short, short, abbr: short.slice(0, 3).toUpperCase(), logo: '', score: null })
const derby: Match = { id: '401879209', league: 'eng.1', date: '2026-12-06T16:30Z', state: 'pre', statusText: '', home: side('367', 'Spurs'), away: side('359', 'Arsenal') }

interface Net { calls: string[]; restore: () => void }
function net(opts: { failClub?: string; failTable?: boolean; failAll?: boolean; delayMs?: number } = {}): Net {
  const calls: string[] = []
  const real = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = String(input)
    calls.push(url)
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs))
    if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError')
    if (opts.failAll) return new Response('down', { status: 503 })
    if (/standings/.test(url)) return opts.failTable ? new Response('x', { status: 500 }) : new Response(JSON.stringify(tableJson), { status: 200 })
    const info = /\/all\/teams\/(\d+)$/.exec(url)
    if (info) return opts.failClub === info[1] ? new Response('x', { status: 500 }) : new Response(JSON.stringify(infoFor(info[1])), { status: 200 })
    const m = /\/soccer\/([^/]+)\/teams\/(\d+)\/schedule(\?fixture=true)?/.exec(url)
    const s = m && schedules[m[2]]?.[m[1]]
    if (!s) return new Response('{}', { status: 404 })
    return new Response(JSON.stringify({ events: m![3] ? s.next : s.past }), { status: 200 })
  }) as typeof fetch
  return { calls, restore: () => { globalThis.fetch = real } }
}

test('results-only fetch makes no upcoming-fixture requests', async () => {
  const n = net()
  try {
    await fetchTeamMatches('359', ['eng.1', 'uefa.champions'], undefined, { fixtures: false })
    assert.equal(n.calls.length, 2)
    assert.ok(n.calls.every((u) => !u.includes('fixture=true')))
    await fetchTeamMatches('359', ['eng.1', 'uefa.champions'])
    assert.equal(n.calls.length, 2 + 4) // the default still asks for both
  } finally { n.restore() }
})

test('fetchClubResults is shared: a second ask makes no new requests, and each club is fetched once', async () => {
  clearClubResults()
  const n = net()
  try {
    const [a, b] = await Promise.all([fetchClubResults('359'), fetchClubResults('359')])
    assert.strictEqual(a, b)
    const after = n.calls.length
    assert.ok(after > 0 && after <= 1 + 6, `${after} requests`) // 1 info + up to six schedules, no fixtures
    await fetchClubResults('359')
    assert.equal(n.calls.length, after)
  } finally { n.restore() }
})

test('one caller leaving does not cancel the request another caller is waiting on', async () => {
  clearClubResults()
  const n = net({ delayMs: 20 })
  try {
    const gone = new AbortController()
    const first = fetchClubResults('359', gone.signal)
    const second = fetchClubResults('359')
    gone.abort()
    await assert.rejects(first)
    const matches = await second
    assert.ok(matches.length > 10)
  } finally { n.restore() }
})

test('a failed fetch is not remembered: the next ask tries again', async () => {
  clearClubResults()
  let n = net({ failClub: '359' })
  try { await assert.rejects(fetchClubResults('359'), /500|Team not found|ESPN/) } finally { n.restore() }
  n = net()
  try { assert.ok((await fetchClubResults('359')).length > 10) } finally { n.restore() }
})

test('INSIGHTS END TO END from the network: the same four facts FotMob printed', async () => {
  clearClubResults()
  const n = net()
  try {
    const out = await fetchMatchInsights(derby, meetings)
    assert.deepEqual(out.missing, [])
    const t = out.insights.map((i) => i.text)
    assert.ok(t.includes('Arsenal are unbeaten in 13 matches in all competitions'), t.join(' | '))
    assert.ok(t.includes('Arsenal have drawn their last 4 matches'))
    assert.ok(t.includes('Spurs have conceded just 2 goals in their last 5 matches'))
  } finally { n.restore() }
})

test('one club failing: the other still reports and the page is told what is missing', async () => {
  clearClubResults()
  const n = net({ failClub: '367' })
  try {
    const out = await fetchMatchInsights(derby, [])
    assert.deepEqual(out.missing, ['Spurs results'])
    assert.ok(out.insights.length > 0 && out.insights.every((i) => i.teamId === '359'))
  } finally { n.restore() }
})

test('a failed table is reported, and the rest still builds', async () => {
  clearClubResults()
  const n = net({ failTable: true })
  try {
    const out = await fetchMatchInsights(derby, meetings)
    assert.deepEqual(out.missing, ['league table'])
    assert.ok(out.insights.length > 0)
  } finally { n.restore() }
})

test('nothing loads at all: an error, not an empty list that reads as "no insights"', async () => {
  clearClubResults()
  const n = net({ failAll: true })
  try { await assert.rejects(fetchMatchInsights(derby, []), /Could not load/) } finally { n.restore() }
})

test('a Champions League match gets club facts but no "best in the league" claims', async () => {
  clearClubResults()
  const n = net()
  try {
    await fetchMatchInsights({ ...derby, league: 'uefa.champions' }, [])
    assert.ok(!n.calls.some((u) => /standings/.test(u)))
  } finally { n.restore() }
})

test('which competitions have a table, and which are plain domestic leagues', () => {
  assert.deepEqual(['eng.1', 'esp.1', 'ger.1', 'uefa.champions', 'eng.league_cup', 'eng.fa', 'uefa.europa'].map(isDomesticLeague), [true, true, true, false, false, false, false])
  assert.deepEqual(['eng.1', 'uefa.champions', 'eng.league_cup', 'eng.fa'].map(hasTable), [true, true, false, false])
})
