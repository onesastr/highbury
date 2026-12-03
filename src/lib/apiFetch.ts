// Shared fetch for our own /api/* functions. No relative runtime imports, so it runs under `node --test`.

const DEFAULT_TIMEOUT_MS = 20_000 // generous: a cold serverless start plus 20 upstream reads is a few seconds, not twenty

/**
 * fetch() with a timeout and errors a person can read. A caller's own cancellation (the page moved on)
 * is passed through untouched, because that is not a failure worth reporting.
 */
export async function apiFetch(url: string, signal?: AbortSignal, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Response> {
  const timeout = AbortSignal.timeout(timeoutMs)
  try {
    return await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  } catch (e) {
    if (signal?.aborted) throw e
    if (timeout.aborted) throw new Error('the server took too long to answer')
    throw new Error('no connection to the Highbury server')
  }
}
