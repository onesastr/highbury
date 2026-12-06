import { useState, type ReactNode } from 'react'
export function Crest({ src, name, size = 32 }: { src: string; name: string; size?: number }) {
  // Two-stage fallback: dark-theme crest -> standard crest -> initials.
  const [stage, setStage] = useState(0)
  const url = stage === 0 ? src : src.replace('/500-dark/', '/500/')
  const broken = stage > 1 || (stage === 1 && url === src)
  if (!src || broken) {
    return (
      <span
        className="inline-flex items-center justify-center rounded-full bg-card-hi text-[10px] font-bold text-dim"
        style={{ width: size, height: size }}
        aria-hidden
      >
        {name.slice(0, 3).toUpperCase()}
      </span>
    )
  }
  return (
    <img
      src={url}
      alt=""
      width={size}
      height={size}
      onError={() => setStage((s) => s + 1)}
      style={{ width: size, height: size }}
      className="object-contain"
    />
  )
}

export function LiveBadge({ text }: { text?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-gun/15 px-2 py-0.5 text-xs font-bold tracking-wide text-gun">
      <span className="live-dot size-1.5 rounded-full bg-gun" />
      LIVE{text ? ` · ${text}` : ''}
    </span>
  )
}

export function Tabs<T extends string>({
  value, onChange, items,
}: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode }[] }) {
  // Five labels do not fit a 390px phone at the normal size, so a crowded bar is set a little tighter.
  const crowded = items.length > 4
  return (
    <div role="tablist" className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-line bg-card p-1 [scrollbar-width:none]">
      {items.map((it) => (
        <button
          key={it.id}
          role="tab"
          aria-selected={value === it.id}
          onClick={() => onChange(it.id)}
          className={`shrink-0 rounded-lg py-1.5 font-medium transition-colors ${
            crowded ? 'px-2 text-[13px] sm:px-3.5 sm:text-sm' : 'px-3.5 text-sm'
          } ${value === it.id ? 'bg-gun text-white' : 'text-dim hover:text-ink'}`}
        >
          {it.label}
        </button>
      ))}
    </div>
  )
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-gun/40 bg-gun/10 px-4 py-3 text-sm">
      <span>{message}</span>
      {onRetry && (
        <button onClick={onRetry} className="rounded-lg bg-gun px-3 py-1 font-semibold text-white">
          Retry
        </button>
      )}
    </div>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-card ${className}`} />
}
