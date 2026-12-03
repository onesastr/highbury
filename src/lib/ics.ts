// iCalendar (RFC 5545) generation. Pure and dependency-free: no DOM, no runtime imports, so it
// can be unit-tested in Node. Browser download lives in lib/download.ts.
import type { Match } from './types'

export interface CalendarEvent {
  uid: string
  title: string
  start: Date
  allDay: boolean // true when the kickoff time isn't confirmed
  durationMin: number
  location?: string
  description?: string
}

const MATCH_MINUTES = 120 // 90 + half-time + typical stoppage
const REMINDER_MINUTES = 60

const pad = (n: number) => String(n).padStart(2, '0')
const utcStamp = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
const utcDate = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`

/** TEXT values: backslash, semicolon, comma and newlines must be escaped (RFC 5545 §3.3.11). */
export const escapeText = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

const encoder = new TextEncoder()

/** Lines may not exceed 75 OCTETS; continuation lines start with one space. Never split a multi-byte character. */
export function foldLine(line: string): string {
  if (encoder.encode(line).length <= 75) return line
  const out: string[] = []
  let current = ''
  let bytes = 0
  let limit = 75
  for (const ch of line) {
    const size = encoder.encode(ch).length
    if (bytes + size > limit) {
      out.push(current)
      current = ''
      bytes = 0
      limit = 74 // the leading space of a continuation line costs one octet
    }
    current += ch
    bytes += size
  }
  out.push(current)
  return out.join('\r\n ')
}

function eventLines(e: CalendarEvent, stamp: Date): string[] {
  const lines = ['BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${utcStamp(stamp)}`]
  if (e.allDay) {
    const next = new Date(e.start.getTime() + 24 * 3_600_000)
    lines.push(`DTSTART;VALUE=DATE:${utcDate(e.start)}`, `DTEND;VALUE=DATE:${utcDate(next)}`)
  } else {
    lines.push(`DTSTART:${utcStamp(e.start)}`, `DTEND:${utcStamp(new Date(e.start.getTime() + e.durationMin * 60_000))}`)
  }
  lines.push(`SUMMARY:${escapeText(e.title)}`)
  if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`)
  if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`)
  if (!e.allDay) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(e.title)}`, `TRIGGER:-PT${REMINDER_MINUTES}M`, 'END:VALARM')
  }
  lines.push('END:VEVENT')
  return lines
}

export function buildIcs(events: CalendarEvent[], calendarName: string, stamp = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Highbury//Arsenal matchday//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeText(calendarName)}`,
    ...events.flatMap((e) => eventLines(e, stamp)),
    'END:VCALENDAR',
  ]
  // Trailing CRLF is required: every content line, including the last, ends with one.
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

export function matchEvent(match: Match, competition: string): CalendarEvent {
  const confirmed = match.timeValid !== false
  return {
    // Stable per match, so importing the same fixture twice replaces it instead of duplicating it.
    uid: `${match.league}-${match.id}@highbury`,
    title: `${match.home.short} v ${match.away.short}`,
    start: new Date(match.date),
    allDay: !confirmed,
    durationMin: MATCH_MINUTES,
    location: match.venue,
    description: [competition, match.broadcasts?.length ? `US TV: ${match.broadcasts.map((b) => b.name).join(', ')}` : '', confirmed ? '' : 'Kickoff time to be confirmed']
      .filter(Boolean)
      .join('. '),
  }
}
