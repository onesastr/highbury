import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildIcs, escapeText, foldLine, matchEvent } from '../src/lib/ics.ts'
import type { Match } from '../src/lib/types.ts'

const side = (id: string, short: string) => ({ id, name: short, short, abbr: short.slice(0, 3).toUpperCase(), logo: '', score: null })
const fixture = (over: Partial<Match> = {}): Match => ({
  id: '401879209', league: 'eng.1', date: '2026-12-06T16:30Z', state: 'pre', statusText: '',
  home: side('367', 'Tottenham Hotspur'), away: side('359', 'Arsenal'), venue: 'Tottenham Hotspur Stadium', ...over,
})
const STAMP = new Date('2026-12-03T20:00:00Z')

test('escapes backslash, semicolon, comma, newline', () => {
  assert.equal(escapeText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne')
})

test('folds at 75 octets, never inside a multi-byte character', () => {
  const long = 'SUMMARY:' + 'é'.repeat(80) // 2 bytes each
  const folded = foldLine(long)
  const parts = folded.split('\r\n')
  assert.ok(parts.length > 1)
  for (const [i, part] of parts.entries()) {
    assert.ok(new TextEncoder().encode(part).length <= 75, `part ${i} too long`)
    if (i > 0) assert.ok(part.startsWith(' '))
  }
  assert.equal(parts.map((p, i) => (i ? p.slice(1) : p)).join(''), long) // unfolding restores the original
  assert.equal(foldLine('short'), 'short')
})

test('timed fixture: UTC start, 2h end, one reminder, CRLF everywhere', () => {
  const ics = buildIcs([matchEvent(fixture(), 'Premier League')], 'Arsenal fixtures', STAMP)
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'))
  assert.ok(!/(?<!\r)\n/.test(ics), 'bare LF found')
  for (const line of [
    'UID:eng.1-401879209@highbury',
    'DTSTAMP:20261203T200000Z',
    'DTSTART:20261206T163000Z',
    'DTEND:20261206T183000Z',
    'SUMMARY:Tottenham Hotspur v Arsenal',
    'LOCATION:Tottenham Hotspur Stadium',
    'TRIGGER:-PT60M',
  ]) assert.ok(ics.includes(line + '\r\n'), `missing ${line}`)
})

test('unconfirmed kickoff becomes an all-day event with no reminder', () => {
  const ics = buildIcs([matchEvent(fixture({ timeValid: false, date: '2027-05-30T00:00Z' }), 'Premier League')], 'x', STAMP)
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270530\r\n'))
  assert.ok(ics.includes('DTEND;VALUE=DATE:20270531\r\n'))
  assert.ok(ics.includes('Kickoff time to be confirmed'))
  assert.ok(!ics.includes('VALARM'))
})

test('description carries the US TV listing when ESPN has one, and stays plain when it does not', () => {
  const withTv = buildIcs([matchEvent(fixture({ broadcasts: [{ name: 'NBC', stream: false }, { name: 'Telemundo', stream: false }] }), 'Premier League')], 'x', STAMP)
  assert.ok(withTv.includes('DESCRIPTION:Premier League. US TV: NBC\\, Telemundo\r\n'))
  const plain = buildIcs([matchEvent(fixture(), 'Premier League')], 'x', STAMP)
  assert.ok(plain.includes('DESCRIPTION:Premier League\r\n'))
  const tbc = buildIcs([matchEvent(fixture({ timeValid: false }), 'Premier League')], 'x', STAMP)
  assert.ok(tbc.includes('Premier League. Kickoff time to be confirmed'))
})

test('uid is stable across calls and unique per match/competition', () => {
  const a = matchEvent(fixture(), 'PL').uid
  assert.equal(a, matchEvent(fixture(), 'PL').uid)
  assert.notEqual(a, matchEvent(fixture({ league: 'eng.fa' }), 'FA').uid)
  assert.notEqual(a, matchEvent(fixture({ id: '1' }), 'PL').uid)
})

test('special characters in names cannot break out of a property', () => {
  const ics = buildIcs([matchEvent(fixture({ venue: 'Ground; Town, UK\nEND:VEVENT' }), 'PL')], 'x', STAMP)
  // The payload survives only as escaped text inside LOCATION; as a structural line it appears exactly once.
  assert.equal(ics.split('\r\n').filter((l) => l === 'END:VEVENT').length, 1)
  assert.ok(ics.includes('LOCATION:Ground\\; Town\\, UK\\nEND:VEVENT'))
})
