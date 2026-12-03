// localStorage throws in private browsing, when storage is full, or when it's disabled. Everything
// stored here is a convenience (cache, preferences), so failing to persist must never break the page.
export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Intentionally ignored: the app works the same, it just won't remember this.
  }
}
