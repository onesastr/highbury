import type { KeyboardEvent } from 'react'
import { pitchDot } from '../lib/plays'
import type { Play } from '../lib/types'

// Metres on a standard pitch. Positions arrive as 0-100 on both axes and are scaled to fit.
const W = 105
const H = 68
const sx = (x: number) => (x / 100) * W
const sy = (y: number) => (y / 100) * H

const FILLED = new Set(['goal', 'shot-on-target', 'shot-hit-woodwork'])

function Markings() {
  return (
    <g fill="none" stroke="currentColor" strokeWidth={0.3} className="text-ink/20">
      <rect x={0} y={0} width={W} height={H} rx={0.5} />
      <line x1={W / 2} y1={0} x2={W / 2} y2={H} />
      <circle cx={W / 2} cy={H / 2} r={9.15} />
      {[0, 1].map((end) => {
        const dir = end === 0 ? 1 : -1
        const x0 = end === 0 ? 0 : W
        return (
          <g key={end}>
            <rect x={end === 0 ? 0 : W - 16.5} y={13.85} width={16.5} height={40.3} />
            <rect x={end === 0 ? 0 : W - 5.5} y={24.85} width={5.5} height={18.3} />
            <rect x={x0 - (end === 0 ? 0 : 1.5)} y={30.35} width={1.5} height={7.3} strokeWidth={0.5} />
            <circle cx={x0 + dir * 11} cy={H / 2} r={0.3} fill="currentColor" />
          </g>
        )
      })}
    </g>
  )
}

interface Props {
  plays: Play[] // already filtered; events without a location are ignored
  homeId: string
  /** Which side wears red: Arsenal when they are playing, otherwise the home side. */
  redIsHome: boolean
  selectedKey: string | null
  onSelect: (key: string) => void
}

export function EventPitch({ plays, homeId, redIsHome, selectedKey, onSelect }: Props) {
  const dots = plays.flatMap((p) => {
    const d = pitchDot(p, homeId)
    return d ? [{ p, d }] : []
  })
  // Draw the selected one last so it sits on top of any neighbours.
  dots.sort((a, b) => Number(a.p.key === selectedKey) - Number(b.p.key === selectedKey))

  const press = (key: string) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect(key)
    }
  }

  return (
    <svg viewBox={`-1 -1 ${W + 2} ${H + 2}`} className="w-full rounded-xl bg-card" role="group" aria-label="Where the events happened">
      <Markings />
      {dots.map(({ p, d }) => {
        const home = p.teamId === homeId
        const red = home === redIsHome
        const colour = red ? 'fill-gun stroke-gun' : 'fill-ink stroke-ink'
        const selected = p.key === selectedKey
        const cx = sx(d.x)
        const cy = sy(d.y)
        const label = `${p.minute} ${p.text}`
        return (
          <g
            key={p.key}
            role="button"
            tabIndex={0}
            aria-label={label}
            aria-pressed={selected}
            onClick={() => onSelect(p.key)}
            onKeyDown={press(p.key)}
            className="cursor-pointer outline-none [&:focus-visible>circle:first-child]:stroke-gold"
          >
            <circle cx={cx} cy={cy} r={3.2} className="fill-transparent stroke-transparent" strokeWidth={0.4} />
            {selected && d.toX !== undefined && d.toY !== undefined && (
              <line x1={cx} y1={cy} x2={sx(d.toX)} y2={sy(d.toY)} strokeWidth={0.5} strokeDasharray="1.2 1" className={`${colour} fill-none`} />
            )}
            {selected && (
              <circle cx={cx} cy={cy} r={2.2} fill="none" strokeWidth={0.4} className="stroke-gold">
                <animate attributeName="r" values="2;3.6;2" dur="1.6s" repeatCount="indefinite" />
              </circle>
            )}
            {p.kind === 'corner-awarded' ? (
              <rect x={cx - 0.9} y={cy - 0.9} width={1.8} height={1.8} transform={`rotate(45 ${cx} ${cy})`} className={colour} strokeWidth={0.2} />
            ) : p.kind === 'offside' ? (
              <path d={`M${cx - 0.9} ${cy - 0.9}l1.8 1.8m0 -1.8l-1.8 1.8`} strokeWidth={0.45} className={`${colour} fill-none opacity-70`} />
            ) : (
              <>
                {p.isGoal && <circle cx={cx} cy={cy} r={2.3} fill="none" strokeWidth={0.4} className={colour} />}
                <circle
                  cx={cx}
                  cy={cy}
                  r={p.isGoal ? 1.4 : 1.1}
                  strokeWidth={0.45}
                  className={`${colour} ${FILLED.has(p.kind) ? '' : 'fill-transparent'}`}
                />
              </>
            )}
          </g>
        )
      })}
    </svg>
  )
}
