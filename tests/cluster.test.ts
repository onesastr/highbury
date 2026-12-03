import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { clusterStories, tokenize, type Clusterable } from '../src/lib/cluster.ts'

const item = (id: string, source: string, title: string, hoursAgo = 1, image?: string): Clusterable => ({
  id, source, title, image, published: Date.parse('2026-12-03T12:00:00Z') - hoursAgo * 3_600_000,
})

// ---- real-headline regression anchor (snapshot of the live feeds, 119 titles, 3 Dec 2026) ----
const snapshot = JSON.parse(readFileSync(new URL('./fixtures/headlines-2026-12-03.json', import.meta.url), 'utf8')) as
  { source: string; title: string; published: string }[]
const real = snapshot.map((r, i) => ({ id: String(i), source: r.source, title: r.title, published: Date.parse(r.published) }))
const merged = clusterStories(real).filter((c) => c.others.length).map((c) => [c.lead, ...c.others].map((i) => i.title))

test('real headlines: the Gyokeres handball story from BBC, ESPN and Arsenal Insider becomes one card', () => {
  const group = merged.find((g) => g.some((t) => t.startsWith('Pro Ref admits VAR error over Gyokeres')))
  assert.ok(group, 'cluster missing')
  assert.equal(group.length, 3)
})

test('real headlines: the touchline-ban explainer from BBC and football.london merges', () => {
  assert.ok(merged.some((g) => g.some((t) => t.startsWith('Why will Arteta not be on touchline'))))
})

test('real headlines: look-alike or related-but-different stories stay separate', () => {
  const flat = merged.flat()
  // Same football.london template, different stories (and the same outlet).
  assert.ok(!flat.some((t) => t.startsWith('Every word Mikel Arteta said')))
  // Pre-match and post-match Saliba pieces are different articles.
  assert.ok(!flat.some((t) => t.startsWith('Was it risky for Saliba')))
  assert.equal(merged.length, 2, `unexpected merges: ${JSON.stringify(merged)}`)
})

// ---- rules, with small synthetic batches ----
test('tokenize: accents and possessives are normalised, filler is dropped', () => {
  assert.deepEqual([...tokenize("Gyökeres' handball: Arteta's view on the VAR")].sort(), ['arteta', 'gyokeres', 'handball', 'var', 'view'].sort())
})

test('never merges two items from the same outlet', () => {
  const out = clusterStories([item('1', 'FL', 'Saka injury latest ahead of Chelsea clash'), item('2', 'FL', 'Saka injury latest ahead of Chelsea clash')])
  assert.equal(out.length, 2)
})

test('merges identical headlines across outlets; lead is the one with an image', () => {
  const out = clusterStories([
    item('1', 'BBC', 'Saka ruled out of Chelsea clash with hamstring injury', 1),
    item('2', 'ESPN', 'Saka ruled out of Chelsea clash with hamstring injury', 2, 'https://img/x.jpg'),
  ])
  assert.equal(out.length, 1)
  assert.equal(out[0].lead.id, '2')
  assert.deepEqual(out[0].others.map((o) => o.id), ['1'])
})

test('the same wording a few days apart is not the same story', () => {
  const out = clusterStories([
    item('1', 'BBC', 'Saka ruled out of Chelsea clash with hamstring injury', 1),
    item('2', 'ESPN', 'Saka ruled out of Chelsea clash with hamstring injury', 100),
  ])
  assert.equal(out.length, 2)
})

test('unrelated headlines are untouched and keep newest-first order', () => {
  const out = clusterStories([item('1', 'BBC', 'Saka hamstring injury', 5), item('2', 'ESPN', 'Odegaard captain interview', 1), item('3', 'AB', 'Transfer window January preview', 3)])
  assert.deepEqual(out.map((c) => c.lead.id), ['2', '3', '1'])
})

test('a cluster sorts by its newest member', () => {
  const out = clusterStories([
    item('old', 'BBC', 'Saka ruled out of Chelsea clash with hamstring injury', 10),
    item('new', 'ESPN', 'Saka ruled out of Chelsea clash with hamstring injury', 1),
    item('mid', 'AB', 'Odegaard captain interview', 5),
  ])
  assert.equal(out[0].latest, Date.parse('2026-12-03T12:00:00Z') - 3_600_000)
  assert.equal(out.length, 2)
})
