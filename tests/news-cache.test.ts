import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCachedNews, serializeNews, type NewsItem } from '../src/lib/news.ts'

const good: NewsItem = {
  id: 'BBC Sport:www.bbc.co.uk/sport/football/articles/abc', title: 'Headline', summary: 'Teaser', url: 'https://www.bbc.co.uk/sport/x',
  image: 'https://ichef.bbci.co.uk/x.jpg', source: 'BBC Sport', group: 'press', published: 1_780_000_000_000, topic: 'general', kind: 'article',
}

test('round-trips a result', () => {
  const out = parseCachedNews(serializeNews({ items: [good], failed: ['Arseblog'] }, 123))
  assert.deepEqual(out, { items: [good], failed: ['Arseblog'], at: 123 })
})

test('corrupt, empty or wrong-shape storage yields null, never a throw', () => {
  for (const raw of [null, '', '{not json', '[]', '{"items":"x","at":1}', '{"items":[],"at":1}', '{"items":[{"id":1}],"at":1}', '{"items":[],"at":"1"}']) {
    assert.equal(parseCachedNews(raw), null, String(raw))
  }
})

test('bad items are dropped individually; good ones survive', () => {
  const raw = JSON.stringify({ at: 1, failed: [], items: [good, { ...good, group: 'nope' }, { ...good, published: 'yesterday' }, null, 5] })
  assert.deepEqual(parseCachedNews(raw)?.items, [good])
})

test('a tampered cache cannot smuggle a javascript: link or image', () => {
  const raw = JSON.stringify({ at: 1, failed: [], items: [{ ...good, url: 'javascript:alert(1)' }, { ...good, id: 'b', image: 'javascript:alert(1)' }] })
  const out = parseCachedNews(raw)
  assert.equal(out?.items.length, 1) // the bad-link item is dropped
  assert.equal(out?.items[0].image, undefined) // the bad image is stripped
})
