import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GET, displayName, findFplTeam, normaliseClub, toTeamNews } from '../api/availability.ts'

const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
// Real FPL feed (trimmed) and the real ESPN names of the same 20 clubs, both from 5-6 Dec 2026.
const fpl = load('fpl-teams-2026-12-06')
const espnClubs = load('espn-pl-teams-2026-12-05') as { displayName: string; abbreviation: string }[]

test('REAL DATA: all 20 ESPN clubs map to 20 different FPL teams', () => {
  assert.equal(espnClubs.length, 20)
  const found = espnClubs.map((c) => findFplTeam(fpl.teams, c.displayName))
  assert.ok(found.every((t) => t !== null), espnClubs.filter((_, i) => !found[i]).map((c) => c.displayName).join(', '))
  assert.equal(new Set(found.map((t) => t.id)).size, 20)
})

test('CROSS-CHECK: the match agrees with the three-letter codes both feeds use, apart from the two Manchester clubs', () => {
  // Matched by NAME above; here the independent evidence is that ESPN's code equals FPL's code for 18 of 20.
  const differing: string[] = []
  for (const c of espnClubs) {
    const team = findFplTeam(fpl.teams, c.displayName)
    if (team.short_name !== c.abbreviation) differing.push(`${c.displayName} (${c.abbreviation} v ${team.short_name})`)
  }
  assert.deepEqual(differing, ['Manchester City (MNC v MCI)', 'Manchester United (MAN v MUN)'])
  // ...and those two are the right ones, not swapped:
  assert.equal(findFplTeam(fpl.teams, 'Manchester City').short_name, 'MCI')
  assert.equal(findFplTeam(fpl.teams, 'Manchester United').short_name, 'MUN')
})

test('clubs from other leagues, blanks and partial names match nothing; two possible matches match nothing', () => {
  for (const name of ['Barcelona', 'Real Madrid', 'Sporting CP', 'Borussia Dortmund', '', '   ', 'Manchester', 'City', 'United']) {
    assert.equal(findFplTeam(fpl.teams, name), null, JSON.stringify(name))
  }
  const teams = [{ id: 1, name: 'Newcastle' }, { id: 2, name: 'Newcastle United' }]
  assert.equal(findFplTeam(teams, 'Newcastle United'), null) // both fit: refuse to guess
  assert.equal(findFplTeam([], 'Arsenal'), null)
  assert.equal(findFplTeam(undefined as never, 'Arsenal'), null)
})

test('normaliseClub: the spellings that differ between the feeds', () => {
  assert.equal(normaliseClub('Manchester City'), 'man city')
  assert.equal(normaliseClub('Man City'), 'man city')
  assert.equal(normaliseClub("Nott'm Forest"), 'nottm forest')
  assert.equal(normaliseClub('Nottingham Forest'), 'nottm forest')
  assert.equal(normaliseClub('Brighton & Hove Albion'), 'brighton hove albion')
  assert.equal(normaliseClub('AFC Bournemouth'), 'bournemouth')
  assert.equal(normaliseClub('Atlético Madrid'), 'atletico madrid')
})

test('CROSS-CHECK against FotMob: the absentees FPL reports for Spurs and Arsenal are the ones FotMob lists', () => {
  // FotMob: Tottenham unavailable = Xavi Simons, Mathys Tel, Mykhaylo Mudryk, Sávio, Wilson Odobert. Arsenal = Zubimendi, Saka.
  const spurs = toTeamNews(fpl, 'Tottenham Hotspur')
  assert.equal(spurs.team, 'Spurs')
  assert.deepEqual(spurs.players.map((p) => p.name).sort(), ['Mathys Tel', 'Mykhailo Mudryk', 'Sávio', 'Wilson Odobert', 'Xavi Simons'])
  const arsenal = toTeamNews(fpl, 'Arsenal')
  assert.deepEqual(arsenal.players.map((p) => p.name).sort(), ['Bukayo Saka', 'Martín Zubimendi'])
  for (const p of [...spurs.players, ...arsenal.players]) assert.ok(p.news.length > 0 && ['injured', 'doubtful', 'suspended'].includes(p.status))
})

test('departures and loans ("Has joined Juventus") are not absentees, though FPL marks them unavailable', () => {
  const spursElements = fpl.elements.filter((p: any) => p.team === findFplTeam(fpl.teams, 'Tottenham Hotspur').id)
  assert.ok(spursElements.some((p: any) => p.status === 'u' && /Has joined/.test(p.news)), 'fixture should contain departures')
  assert.ok(spursElements.some((p: any) => p.status === 'a'), 'fixture should contain fit players')
  const out = toTeamNews(fpl, 'Tottenham Hotspur').players
  assert.ok(out.every((p) => !/Has joined/.test(p.news)))
  assert.equal(out.length, 5)
})

test('every club in the league reports, not just the two we tested', () => {
  let total = 0
  for (const c of espnClubs) {
    const out = toTeamNews(fpl, c.displayName)
    total += out.players.length
    assert.equal(out.players.length, fpl.elements.filter((p: any) => p.team === findFplTeam(fpl.teams, c.displayName).id && 'dis'.includes(p.status)).length, c.displayName)
  }
  assert.equal(total, fpl.elements.filter((p: any) => 'dis'.includes(p.status)).length)
})

test('ordering: suspended, then injured, then doubtful, then by name', () => {
  const b = { teams: [{ id: 1, name: 'Arsenal' }], elements: [
    { team: 1, status: 'd', web_name: 'Zed', first_name: 'A', news: '', birth_date: '2000-01-01' },
    { team: 1, status: 'i', web_name: 'Bee', first_name: 'A', news: '' },
    { team: 1, status: 's', web_name: 'Cee', first_name: 'A', news: '' },
    { team: 1, status: 'i', web_name: 'Ant', first_name: 'A', news: '' },
    { team: 2, status: 'i', web_name: 'Other', first_name: 'A', news: '' },
  ] }
  assert.deepEqual(toTeamNews(b, 'Arsenal').players.map((p) => `${p.status}:${p.name}`), ['suspended:A Cee', 'injured:A Ant', 'injured:A Bee', 'doubtful:A Zed'])
})

test('displayName: known name, "Xavi Simons", "Bukayo Saka", particles, no first name', () => {
  assert.equal(displayName({ known_name: 'Sávio', first_name: 'Sávio Moreira', web_name: 'Sávio' }), 'Sávio')
  assert.equal(displayName({ known_name: '', first_name: 'Xavi', second_name: 'Simons', web_name: 'Xavi' }), 'Xavi Simons')
  assert.equal(displayName({ known_name: '', first_name: 'Bukayo', second_name: 'Saka', web_name: 'Saka' }), 'Bukayo Saka')
  assert.equal(displayName({ known_name: '', first_name: 'Micky', second_name: 'van de Ven', web_name: 'Van de Ven' }), 'Micky Van de Ven')
  assert.equal(displayName({ first_name: 'Martín', second_name: 'Zubimendi Ibáñez', web_name: 'Zubimendi' }), 'Martín Zubimendi')
  assert.equal(displayName({ first_name: '', web_name: 'Kepa' }), 'Kepa')
})

test('a payload with no such club is an error, never an empty list that reads as "everyone is fit"', () => {
  assert.throws(() => toTeamNews(fpl, 'Barcelona'), /unknown-team/)
  assert.throws(() => toTeamNews({}, 'Arsenal'), /no-team/)
  assert.throws(() => toTeamNews({ teams: [], elements: null }, 'Arsenal'), /no-team/)
})

// ---- the endpoint ----
function stubFpl(status = 200, body: unknown = fpl) {
  const calls: string[] = []
  const real = globalThis.fetch
  globalThis.fetch = (async (input: unknown) => { calls.push(String(input)); return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }) }) as typeof fetch
  return { calls, restore: () => { globalThis.fetch = real } }
}
const ask = (qs: string) => GET(new Request(`http://localhost/api/availability${qs}`))

test('GET ?team=: the club\'s absentees, cached by the CDN', async () => {
  const s = stubFpl()
  try {
    const res = await ask('?team=Tottenham%20Hotspur')
    assert.equal(res.status, 200)
    assert.match(res.headers.get('cache-control')!, /s-maxage=300/)
    const body = await res.json()
    assert.equal(body.team, 'Spurs')
    assert.equal(body.players.length, 5)
    assert.ok(body.fetchedAt)
  } finally { s.restore() }
})

test('GET ?team=: a club FPL does not know is a 404 that is not cached; a blank or huge name is a 400 without calling FPL', async () => {
  let s = stubFpl()
  try {
    const res = await ask('?team=Barcelona')
    assert.equal(res.status, 404)
    assert.deepEqual(await res.json(), { error: 'unknown-team' })
    assert.equal(res.headers.get('cache-control'), 'no-store')
  } finally { s.restore() }
  s = stubFpl()
  try {
    assert.equal((await ask('?team=')).status, 400)
    assert.equal((await ask(`?team=${'x'.repeat(61)}`)).status, 400)
    assert.equal(s.calls.length, 0)
  } finally { s.restore() }
})

test('GET ?team=: FPL down is a 502 that names the failure and is not cached', async () => {
  const s = stubFpl(503, 'down')
  try {
    const res = await ask('?team=Arsenal')
    assert.equal(res.status, 502)
    assert.deepEqual(await res.json(), { error: 'upstream', status: 503 })
    assert.equal(res.headers.get('cache-control'), 'no-store')
  } finally { s.restore() }
})

test('GET without ?team= is unchanged: Arsenal only, keyed by date of birth, with photo codes', async () => {
  const s = stubFpl()
  try {
    const body = await (await GET()).json()
    assert.ok(Array.isArray(body.players) && Array.isArray(body.photos))
    assert.ok(body.players.every((p: any) => typeof p.dob === 'string' && !('name' in p)))
    assert.equal(body.team, undefined)
  } finally { s.restore() }
})
