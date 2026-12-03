import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assemble, clearMatchMemo, GET, parseMatch } from '../api/matchlog.ts'
import { parseMatchLog, describeLogFailure } from '../src/lib/matchLog.ts'
import { toPlayerDetail } from '../src/lib/espn.ts'

// A full season of real Arsenal match lineups (trimmed), 3 Dec 2026: 13 PL, 5 UCL, 2 Carabao.
const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
const season = load('matchlog-season-2026-12-03')
const HAVERTZ = '231182'
const SAKA = '280555'

/** Replace the network with the saved season. Each URL the function asks for is answered from the fixture. */
async function runGET(opts: { failSummary?: (key: string) => boolean; failSchedules?: boolean | number } = {}) {
  clearMatchMemo() // every run is a cold instance
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input)
    const sched = /\/soccer\/([^/]+)\/teams\/359\/schedule/.exec(url)
    if (sched) {
      if (opts.failSchedules) return new Response('down', { status: typeof opts.failSchedules === 'number' ? opts.failSchedules : 503 })
      const events = season.schedules[sched[1]].map((e: { id: string; state: string }) => ({ id: e.id, competitions: [{ status: { type: { state: e.state } } }] }))
      return new Response(JSON.stringify({ events }), { status: 200 })
    }
    const sum = /\/soccer\/([^/]+)\/summary\?event=(\d+)/.exec(url)
    if (sum) {
      const key = `${sum[1]}:${sum[2]}`
      if (opts.failSummary?.(key)) return new Response('nope', { status: 500 })
      return new Response(JSON.stringify(season.summaries[key]), { status: 200 })
    }
    throw new Error(`unexpected url ${url}`)
  }) as typeof fetch
  try {
    const res = await GET()
    return { res, body: await res.json() }
  } finally {
    globalThis.fetch = realFetch
  }
}

test('function: reads every finished match across all competitions, newest first', async () => {
  const { res, body } = await runGET()
  assert.equal(res.status, 200)
  assert.equal(body.matches.length, 20)
  assert.equal(body.failed, 0)
  assert.deepEqual(body.matches.map((m: { date: string }) => m.date), [...body.matches.map((m: { date: string }) => m.date)].sort().reverse())
  const comps = body.matches.reduce((acc: Record<string, number>, m: { competition: string }) => ({ ...acc, [m.competition]: (acc[m.competition] ?? 0) + 1 }), {})
  assert.deepEqual(comps, { 'Premier League': 13, 'Champions League': 5, 'Carabao Cup': 2 })
  assert.match(res.headers.get('cache-control') ?? '', /s-maxage=3600/)
})

test('function: a match is described from Arsenal\'s side', async () => {
  const { body } = await runGET()
  const bre = body.matches.find((m: { opponent: string; competition: string }) => m.opponent === 'BRE')
  assert.deepEqual([bre.away, bre.score, bre.result, bre.league], [true, '1-1', 'D', 'eng.1'])
  const home = body.matches.find((m: { opponent: string }) => m.opponent === 'MNC')
  assert.deepEqual([home.away, home.score, home.result], [false, '2-2', 'D'])
})

test('function: a cup tie level on goals but lost on penalties is a loss, not a draw (real Carabao Cup match)', async () => {
  const { body } = await runGET()
  const fle = body.matches.find((m: { opponent: string }) => m.opponent === 'FLE')
  assert.deepEqual([fle.score, fle.result], ['1-1', 'L'])
})

test('function: roles distinguish started, sub, unused and not-in-squad (Havertz at Brentford was a sub)', async () => {
  const { body } = await runGET()
  const bre = body.matches.find((m: { opponent: string }) => m.opponent === 'BRE')
  assert.equal(body.players[HAVERTZ][bre.id].role, 'sub')
  const dor = body.matches.find((m: { opponent: string }) => m.opponent === 'DOR')
  assert.equal(body.players[HAVERTZ][dor.id].role, 'unused') // on the bench, never came on
  assert.equal(Object.keys(body.players[HAVERTZ]).length, 20)
  // Saka was not in every matchday squad: absence from the map is the "out" signal.
  assert.ok(Object.keys(body.players[SAKA]).length < 20)
})

test('function: totals CROSS-CHECK against ESPN\'s separate per-competition table (Havertz)', async () => {
  const { body } = await runGET()
  const detail = toPlayerDetail(load('overview-havertz')) // a different ESPN endpoint, captured earlier
  const byComp = new Map(detail.competitions.map((c) => [c.name, c]))
  for (const [competition, theirs] of byComp) {
    const ids = body.matches.filter((m: { competition: string }) => m.competition === competition).map((m: { id: string }) => m.id)
    const rows = ids.map((id: string) => body.players[HAVERTZ][id]).filter(Boolean)
    const mine = {
      starts: rows.filter((r: { role: string }) => r.role === 'started').length,
      goals: rows.reduce((n: number, r: { goals: number }) => n + r.goals, 0),
      assists: rows.reduce((n: number, r: { assists: number }) => n + r.assists, 0),
      yellow: rows.reduce((n: number, r: { yellow: number }) => n + r.yellow, 0),
      red: rows.reduce((n: number, r: { red: number }) => n + r.red, 0),
    }
    assert.deepEqual(mine, { starts: theirs.starts, goals: theirs.goals, assists: theirs.assists, yellow: theirs.yellow, red: theirs.red }, competition)
  }
  assert.ok(byComp.size >= 3, 'should have compared PL, UCL and Carabao')
})

test('function: one unreadable match is reported, the rest still come through, and the answer is cached only briefly', async () => {
  const oneUclMatch = Object.keys(season.summaries).find((k) => k.startsWith('uefa.champions:'))!
  const { res, body } = await runGET({ failSummary: (k) => k === oneUclMatch })
  assert.equal(res.status, 200)
  assert.equal(body.failed, 1)
  assert.equal(body.matches.length, 19)
  assert.match(res.headers.get('cache-control') ?? '', /s-maxage=60$/)
})

test('function: every schedule failing is a 502 that names the upstream status and is never cached', async () => {
  const { res, body } = await runGET({ failSchedules: 403 })
  assert.equal(res.status, 502)
  assert.deepEqual(body, { error: 'upstream', status: 403 })
  assert.equal(res.headers.get('cache-control'), 'no-store')
})

test('parseMatch: SYNTHETIC - if a feed ever flags a player as both starter and subbed-in, starter wins', () => {
  const real = JSON.parse(JSON.stringify(season.summaries[Object.keys(season.summaries)[0]]))
  real.rosters[0].roster[0].starter = true
  real.rosters[0].roster[0].subbedIn = true
  const id = real.rosters[0].roster[0].athlete.id
  assert.equal(parseMatch(real, 'eng.1', 'Premier League', '1').entries[id].role, 'started')
})

test('parseMatch: a lineup without Arsenal throws rather than inventing an empty match', () => {
  assert.throws(() => parseMatch({ header: { competitions: [{ competitors: [] }] }, rosters: [] }, 'eng.1', 'Premier League', '1'), /no-arsenal/)
  const noRoster = JSON.parse(JSON.stringify(season.summaries[Object.keys(season.summaries)[0]]))
  noRoster.rosters = []
  assert.throws(() => parseMatch(noRoster, 'eng.1', 'Premier League', '1'), /no-roster/)
})

test('assemble: players are keyed by id then match, matches newest first', () => {
  const m = (id: string, date: string) => ({ match: { id, league: 'eng.1', competition: 'PL', date, opponent: 'X', away: false, score: '1-0', result: 'W' as const },
    entries: { p1: { role: 'started' as const, goals: 1, assists: 0, shots: 2, yellow: 0, red: 0, saves: 0, conceded: 0 } } })
  const body = assemble([m('a', '2026-01-01'), m('b', '2026-02-01')], 0, 'now')
  assert.deepEqual(body.matches.map((x) => x.id), ['b', 'a'])
  assert.deepEqual(Object.keys(body.players.p1), ['a', 'b'])
})

// ---- client ----
test('client: parseMatchLog builds per-player maps and drops malformed rows', async () => {
  const { body } = await runGET()
  const log = parseMatchLog(body)
  assert.equal(log.matches.length, 20)
  assert.equal(log.byPlayer.get(HAVERTZ)?.size, 20)
  const dirty = { ...body, matches: [...body.matches, { id: 'bad' }, null], players: { ...body.players, junk: { m1: { role: 'bench-warmer' } }, alsoJunk: 'x' } }
  const cleaned = parseMatchLog(dirty)
  assert.equal(cleaned.matches.length, 20)
  assert.equal(cleaned.byPlayer.has('junk') && cleaned.byPlayer.get('junk')!.size > 0, false)
  assert.throws(() => parseMatchLog({}), /unexpected/)
})

test('client: failure reasons are readable', () => {
  assert.match(describeLogFailure(502, { error: 'upstream', status: 403 }), /answered 403/)
  assert.match(describeLogFailure(502, { error: 'unreachable' }), /couldn't reach/)
  assert.match(describeLogFailure(502, { error: 'no-matches' }), /no finished matches/)
  assert.match(describeLogFailure(404, null), /answered 404/)
})

// ---- the player's view of the log ----
import { buildLogRows, summariseLog } from '../src/lib/matchLog.ts'

test('rows: every match appears, with "out" for games the player was not in the squad for', async () => {
  const { body } = await runGET()
  const log = parseMatchLog(body)
  const rows = buildLogRows(log, SAKA)
  assert.equal(rows.length, 20)
  assert.ok(rows.some((r) => r.role === 'out' && r.entry === null))
  assert.ok(rows.every((r, i) => i === 0 || rows[i - 1].match.date >= r.match.date))
  assert.equal(buildLogRows(log, 'no-such-player').every((r) => r.role === 'out'), true)
})

test('totals: Havertz across all competitions, worked by hand from the match list, then cross-checked with ESPN\'s table', async () => {
  const { body } = await runGET()
  const t = summariseLog(buildLogRows(parseMatchLog(body), HAVERTZ), false)
  // By hand from the 20 lineups: started 13, came on 4, unused 3 -> 17 appearances.
  // Goals: Man City, Liverpool, Chelsea, Coventry = 4. Assists: Newcastle, Lille = 2. Yellows: Man Utd, Lille, Sunderland = 3.
  assert.deepEqual(t, { apps: 17, starts: 13, goals: 4, assists: 2, yellow: 3, red: 0, saves: 0, conceded: 0 })
  // ESPN's per-competition table (a different endpoint): starts 11 + 1 + 1, goals 4 + 0 + 0, assists 1 + 1 + 0.
  const comps = toPlayerDetail(load('overview-havertz')).competitions
  assert.equal(comps.reduce((n, c) => n + c.starts, 0), t.starts)
  assert.equal(comps.reduce((n, c) => n + c.goals, 0), t.goals)
  assert.equal(comps.reduce((n, c) => n + c.assists, 0), t.assists)
})

test('totals: a goalkeeper accumulates saves and conceded, and the bench does not count as an appearance', async () => {
  const { body } = await runGET()
  const raya = '196176'
  const t = summariseLog(buildLogRows(parseMatchLog(body), raya), true)
  assert.ok(t.saves > 0 && t.conceded > 0)
  assert.deepEqual([summariseLog(buildLogRows(parseMatchLog(body), raya), false).saves, summariseLog(buildLogRows(parseMatchLog(body), raya), false).conceded], [0, 0])
  const sub = summariseLog([{ match: body.matches[0], role: 'unused', entry: { role: 'unused', goals: 0, assists: 0, shots: 0, yellow: 0, red: 0, saves: 0, conceded: 0 } }], false)
  assert.equal(sub.apps, 0)
})

// ---- shared client fetch ----
import { apiFetch } from '../src/lib/apiFetch.ts'

async function withFetch<T>(impl: typeof fetch, run: () => Promise<T>) {
  const real = globalThis.fetch
  globalThis.fetch = impl
  try { return await run() } finally { globalThis.fetch = real }
}

test('apiFetch: a server that never answers becomes a readable timeout', async () => {
  await withFetch(((_u: unknown, init?: RequestInit) => new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(init.signal!.reason)))) as typeof fetch, async () => {
    await assert.rejects(apiFetch('/api/x', undefined, 20), /took too long/)
  })
})

test('apiFetch: a dead network says so; the caller cancelling is passed through, not reported as a failure', async () => {
  await withFetch((async () => { throw new TypeError('Failed to fetch') }) as typeof fetch, async () => {
    await assert.rejects(apiFetch('/api/x'), /no connection/)
  })
  const ctrl = new AbortController()
  await withFetch(((_u: unknown, init?: RequestInit) => new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(init.signal!.reason)))) as typeof fetch, async () => {
    const pending = apiFetch('/api/x', ctrl.signal, 5_000)
    ctrl.abort(new DOMException('navigated away', 'AbortError'))
    await assert.rejects(pending, (e: Error) => e.name === 'AbortError')
  })
})

test('apiFetch: a normal response is returned as-is', async () => {
  await withFetch((async () => new Response('{"ok":true}', { status: 200 })) as typeof fetch, async () => {
    assert.deepEqual(await (await apiFetch('/api/x')).json(), { ok: true })
  })
})
