import type { Availability, AvailabilityStatus } from '../lib/types'

const LABEL: Record<AvailabilityStatus, string> = {
  injured: 'Injured', doubtful: 'Doubtful', suspended: 'Suspended', unavailable: 'Unavailable',
}
const STYLE: Record<AvailabilityStatus, string> = {
  injured: 'bg-gun/15 text-gun',
  doubtful: 'bg-gold/15 text-gold',
  suspended: 'bg-gun/15 text-gun',
  unavailable: 'bg-white/10 text-dim',
}

export function AvailabilityBadge({ availability }: { availability: Availability }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${STYLE[availability.status]}`}>
      {LABEL[availability.status]}
    </span>
  )
}
