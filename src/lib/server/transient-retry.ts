// fetchWithRetry: one quiet second attempt for a read that failed in transit.
//
// Server Components read Manager directly while rendering. A momentary blip
// (Manager restarting, a dropped connection, a gateway 502/503/504) used to
// throw straight into the route error page even though the same request would
// have worked a moment later. Only reads are retried here, and only for
// failures that never reached Manager's application logic, so a retry cannot
// repeat a side effect. Any other status (401, 404, 500) is returned untouched
// for the caller to interpret.
const RETRYABLE_STATUS = new Set([502, 503, 504]);
const RETRY_DELAY_MS = 250;

export async function fetchWithRetry(
  doFetch: () => Promise<Response>,
  delayMs: number = RETRY_DELAY_MS,
): Promise<Response> {
  let first: Response | undefined;
  try {
    first = await doFetch();
    if (!RETRYABLE_STATUS.has(first.status)) return first;
  } catch {
    // Network-level failure: fall through to the single retry below.
  }
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  try {
    return await doFetch();
  } catch (e) {
    // The retry failed too: surface the earlier gateway response if there was
    // one, otherwise the network error itself.
    if (first) return first;
    throw e;
  }
}
