import { useState } from 'react'
import { photoUrl } from '../lib/fpl'

const SIZES = {
  // Square-ish avatar for lists: the 80px image shows head and shoulders, pinned to the top so the face stays in the circle.
  sm: { box: 'size-10 rounded-full', image: '40x40' as const },
  // Portrait for the player page header.
  lg: { box: 'h-20 w-16 rounded-2xl', image: '110x140' as const },
}

/**
 * Premier League headshot with a graceful fallback. The fallback is the shirt number, which is also what
 * shows for academy players the photo feed has never heard of, and while the image loads or if it fails.
 */
export function PlayerPhoto({ code, jersey, name, size }: { code: number | undefined; jersey: string; name: string; size: keyof typeof SIZES }) {
  const [broken, setBroken] = useState(false)
  const { box, image } = SIZES[size]
  if (code === undefined || broken) {
    return (
      <span className={`tnum flex shrink-0 items-center justify-center bg-gun/15 font-display font-extrabold text-gun ${box} ${size === 'lg' ? 'text-3xl' : 'text-sm'}`} aria-hidden>
        {jersey || '–'}
      </span>
    )
  }
  return (
    <span className={`relative block shrink-0 overflow-hidden bg-card-hi ${box}`}>
      <img
        src={photoUrl(code, image)}
        alt={`Photo of ${name}`}
        // Deliberately NOT loading="lazy": these are ~15KB each, and in testing the lazy trigger left five of 24 near the
        // top of the squad list permanently unloaded in headless Chrome (forcing loading="eager" loaded them at once).
        // No Referer: the image CDN's hotlink rules (if any) can't key off our domain, and it is kinder to readers' privacy.
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="size-full object-cover object-top"
      />
    </span>
  )
}
