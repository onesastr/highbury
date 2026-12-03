// Collapses the same story reported by several outlets into one card. Pure, no runtime imports.
//
// Bias: a missed duplicate costs a little screen space; a false merge HIDES a different story.
// So the rules are strict: only across different outlets, only within a time window, and words are
// weighted by rarity so "arsenal"/"arteta" (in every headline) count for almost nothing.

export interface Clusterable {
  id: string
  title: string
  source: string
  published: number
  image?: string
}

export interface Cluster<T extends Clusterable> {
  lead: T // the card we show
  others: T[] // same story, other outlets
  latest: number // newest publish time in the cluster; the card sorts by this
}

const MATCH_WINDOW_MS = 36 * 3_600_000
const MIN_SHARED_WORDS = 2
// Tuned on one day of real headlines (119): 0.25-0.29 merged every true duplicate and nothing else;
// 0.24 started merging related-but-different stories, 0.30 dropped a true duplicate. Re-tune with
// tests/cluster.test.ts if sources change.
export const SIMILARITY_THRESHOLD = 0.27

// Words that carry no story identity. "arsenal"/"gunners" are in because every item is about Arsenal.
const STOPWORDS = new Set(
  ('a an the of to in on at for and or but is are was were be been as by with from over after before into onto up out ' +
    'vs v that this it its his her he she they their our we you your how why what who when where which will would ' +
    'could should can not no has have had says said say about than then there just more most new all one two ' +
    'arsenal gunners arsenals live latest news premier league report reaction reacts').split(' '),
)

/** Lowercase, strip accents (so "Gyökeres" matches "Gyokeres"), drop punctuation and stopwords. */
export function tokenize(title: string): Set<string> {
  const words = title
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[’']s\b/g, '') // possessives: "Arteta's" -> "arteta"
    .replace(/[^a-z0-9£€]+/g, ' ')
    .split(' ')
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
  return new Set(words)
}

/** Weighted Jaccard: shared weight over total weight. Rare words weigh more. */
function similarity(a: Set<string>, b: Set<string>, weight: (w: string) => number): number {
  let shared = 0
  let total = 0
  for (const w of a) {
    total += weight(w)
    if (b.has(w)) shared += weight(w)
  }
  for (const w of b) if (!a.has(w)) total += weight(w)
  return total === 0 ? 0 : shared / total
}

export function clusterStories<T extends Clusterable>(items: T[], threshold = SIMILARITY_THRESHOLD): Cluster<T>[] {
  const tokens = new Map(items.map((i) => [i.id, tokenize(i.title)]))

  // Inverse document frequency over this batch: a word in every headline is worth ~nothing.
  const df = new Map<string, number>()
  for (const set of tokens.values()) for (const w of set) df.set(w, (df.get(w) ?? 0) + 1)
  const weight = (w: string) => Math.log(1 + items.length / (df.get(w) ?? 1))

  const sorted = [...items].sort((a, b) => b.published - a.published)
  const groups: T[][] = []

  for (const item of sorted) {
    const mine = tokens.get(item.id)!
    let best: { group: T[]; score: number } | null = null
    for (const group of groups) {
      // Compare against the group's first (newest) member only, never any member: single-link
      // chaining (A~B, B~C => A+C) is how unrelated stories get glued together.
      const head = group[0]
      if (group.some((g) => g.source === item.source)) continue // one outlet rarely runs the same story twice
      if (Math.abs(head.published - item.published) > MATCH_WINDOW_MS) continue
      const theirs = tokens.get(head.id)!
      let common = 0
      for (const w of mine) if (theirs.has(w)) common++
      if (common < MIN_SHARED_WORDS) continue
      const score = similarity(mine, theirs, weight)
      if (score >= threshold && (!best || score > best.score)) best = { group, score }
    }
    if (best) best.group.push(item)
    else groups.push([item])
  }

  return groups.map((group) => {
    // Lead with a member that has a picture; ties go to the newest.
    const lead = group.find((g) => g.image) ?? group[0]
    return { lead, others: group.filter((g) => g !== lead), latest: group[0].published }
  })
}
