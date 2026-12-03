const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

const dateFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })

/** "Just now", "12m", "5h", "3d", then a calendar date after a week. Compact on purpose: it sits in a card meta line. */
export function timeAgo(ts: number, now = Date.now()): string {
  const diff = Math.max(0, now - ts)
  if (diff < MIN) return 'Just now'
  if (diff < HOUR) return `${Math.floor(diff / MIN)}m`
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h`
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}d`
  return dateFmt.format(ts)
}
