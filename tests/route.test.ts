import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseHash, teamHref } from '../src/lib/route.ts'

test('every club, Arsenal included, links to the same club page', () => {
  assert.equal(teamHref('359'), '#/team/359')
  assert.equal(teamHref('382'), '#/team/382')
  assert.equal(teamHref('a b'), '#/team/a%20b')
})

test('a club link round-trips through the router', () => {
  assert.deepEqual(parseHash(teamHref('359')), { page: 'team', id: '359' })
  assert.deepEqual(parseHash('#/team'), { page: 'matches' }) // no id: fall back to home
  assert.deepEqual(parseHash('#/squad'), { page: 'squad' }) // the Squad tab is still its own route
})
