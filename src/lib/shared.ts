// Share one request between several callers for a while. No imports, so it runs under `node --test`.
//
// Several parts of a match page ask for the same data (both clubs' results, the news) and tabs remount, so
// a recent copy is reused instead of downloaded again. Two rules learned the hard way:
//  - The shared request takes NO abort signal. One caller leaving (React runs every effect twice in dev)
//    must not cancel it for the others; each caller just stops waiting for it.
//  - Failures are never kept, so one bad moment cannot stick for the whole time-to-live.

/** Rejects when THIS caller cancels, without touching the request other callers share. */
export function untilAborted<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    promise.then(resolve, reject)
  })
}

export interface SharedRequests<T> {
  get: (key: string, make: () => Promise<T>, signal?: AbortSignal) => Promise<T>
  clear: () => void
}

export function sharedRequests<T>(ttlMs: number, now: () => number = Date.now): SharedRequests<T> {
  const entries = new Map<string, { at: number; promise: Promise<T> }>()
  return {
    get(key, make, signal) {
      let entry = entries.get(key)
      if (!entry || now() - entry.at > ttlMs) {
        const promise = make()
        entry = { at: now(), promise }
        entries.set(key, entry)
        const mine = entry
        promise.catch(() => { if (entries.get(key) === mine) entries.delete(key) })
      }
      return untilAborted(entry.promise, signal)
    },
    clear: () => entries.clear(),
  }
}
