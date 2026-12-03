const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const longFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })

export const fmtDay = (iso: string) => dayFmt.format(new Date(iso))
export const fmtTime = (iso: string) => timeFmt.format(new Date(iso))
export const fmtLong = (iso: string) => longFmt.format(new Date(iso))

export function countdown(iso: string, now = Date.now()): string {
  const ms = new Date(iso).getTime() - now
  if (ms <= 0) return 'Kicking off'
  const mins = Math.floor(ms / 60_000)
  const d = Math.floor(mins / 1440)
  const h = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

const pad2 = (n: number) => String(n).padStart(2, '0')
const mmss = (sec: number) => `${pad2(Math.floor(sec / 60))}:${pad2(Math.floor(sec % 60))}`

/** Match clock like a stadium board: "64:37", then "45:00" + "+2:13" once past the period's end. */
export function formatMatchClock(elapsedSec: number, periodEndSec: number): { main: string; added: string | null } {
  const e = Math.max(0, elapsedSec)
  if (e <= periodEndSec) return { main: mmss(e), added: null }
  const extra = e - periodEndSec
  // Added time reads "+2:13", not "+02:13", like the stadium board.
  return { main: mmss(periodEndSec), added: `${Math.floor(extra / 60)}:${pad2(Math.floor(extra % 60))}` }
}

const monthYearFmt = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' })
const dayMonthFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })
export const fmtMonthYear = (iso: string) => monthYearFmt.format(new Date(iso))
export const fmtDayMonth = (iso: string) => dayMonthFmt.format(new Date(iso))
