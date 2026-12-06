import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GET } from '../api/availability.ts'
import { describeTeamNewsFailure, fetchClubAbsences, parseTeamNews } from '../src/lib/teamNews.ts'

const fpl = JSON.parse(readFileSync(new URL('./fixtures/fpl-teams-2026-12-06.json', import.meta.url), 'utf8'))

/** Our own endpoint is the real handler; only FPL behind it is faked. */
function network(fplStatus = 200) {
  const real = globalThis.fetch
  const seen: string[] = []
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input)
    seen.push(url)
    if (url.startsWith('/api/availability')) return GET(new Request(`http://localhost${url}`))
    return new Response(fplStatus === 200 ? JSON.stringify(fpl) : 'down', { status: fplStatus })
  }) as typeof fetch
  return { seen, restore: () => { globalThis.fetch = real } }
}

test('END TO END: client -> handler -> FPL data gives Spurs\' five absentees, each with FPL\'s own wording', async () => {
  const n = network()
  try {
    const out = (await fetchClubAbsences('Tottenham Hotspur'))!
    assert.equal(out.club, 'Spurs')
    assert.equal(out.players.length, 5)
    assert.ok(out.players.every((p) => p.news.length > 0 && p.status === 'injured'))
    assert.ok(out.players.some((p) => p.name === 'Xavi Simons'))
    assert.equal(n.seen[0], '/api/availability?team=Tottenham%20Hotspur') // encoded, not interpolated raw
  } finally { n.restore() }
})

test('a club outside the Premier League is null ("no data"), distinct from an empty list ("nobody is out")', async () => {
  const n = network()
  try {
    assert.equal(await fetchClubAbsences('Barcelona'), null)
    const noneOut = parseTeamNews({ team: 'Fulham', players: [] })
    assert.deepEqual(noneOut, { club: 'Fulham', players: [] })
  } finally { n.restore() }
})

test('FPL being down is an error that names it, not null and not an empty list', async () => {
  const n = network(503)
  try { await assert.rejects(fetchClubAbsences('Arsenal'), /Fantasy Premier League answered 503/) } finally { n.restore() }
})

test('names with awkward characters survive the trip', async () => {
  const n = network()
  try {
    assert.equal(await fetchClubAbsences('A&B/C?x=1'), null) // the handler sees one name, not extra parameters
    assert.equal(n.seen[0], '/api/availability?team=A%26B%2FC%3Fx%3D1')
  } finally { n.restore() }
})

test('parseTeamNews drops malformed rows, clamps odd chances to "unknown", and refuses a wrong shape', () => {
  const out = parseTeamNews({ team: 'X', players: [
    { name: 'A', status: 'injured', news: 'Knee', chance: 25 },
    { name: 'B', status: 'broken', news: '' },
    { name: '', status: 'injured' },
    null,
    { name: 'C', status: 'doubtful', news: 5, chance: 250 },
    { name: 'D', status: 'suspended', news: 'Red card', chance: null },
  ] })
  assert.deepEqual(out.players, [
    { name: 'A', status: 'injured', news: 'Knee', chance: 25 },
    { name: 'C', status: 'doubtful', news: '', chance: null },
    { name: 'D', status: 'suspended', news: 'Red card', chance: null },
  ])
  assert.throws(() => parseTeamNews({}), /unexpected reply/)
  assert.throws(() => parseTeamNews({ team: 'X', players: 'no' }), /unexpected reply/)
})

test('failure messages', () => {
  assert.equal(describeTeamNewsFailure(502, { error: 'unreachable' }), "the server couldn't reach Fantasy Premier League")
  assert.equal(describeTeamNewsFailure(502, { error: 'no-team' }), 'Fantasy Premier League has no data for this club right now')
  assert.equal(describeTeamNewsFailure(500, null), 'the injuries service answered 500')
})
