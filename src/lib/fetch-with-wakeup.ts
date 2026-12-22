"use client";

export interface FetchWithWakeupOptions extends RequestInit {
  maxRetries?: number;
  baseDelayMs?: number;
  onWakingUp?: (attempt: number, maxRetries: number) => void;
}

/**
 * Wraps `fetch` with automatic retry when AWS Amplify Gen 3's Free Tier
 * serverless PostgreSQL 17 database returns HTTP 503 (`DB_UNAVAILABLE` /
 * `DATABASE_UNAVAILABLE`) while waking up from idle pause.
 */
export async function fetchWithWakeup(
  input: RequestInfo | URL,
  options: FetchWithWakeupOptions = {}
): Promise<Response> {
  const {
    maxRetries = 3,
    baseDelayMs = 2000,
    onWakingUp,
    ...fetchInit
  } = options;

  let attempt = 0;

  while (true) {
    const response = await fetch(input, fetchInit);

    if (response.status !== 503 || attempt >= maxRetries) {
      return response;
    }

    // Release the discarded 503 response body before retrying.
    void response.body?.cancel?.();

    attempt += 1;
    onWakingUp?.(attempt, maxRetries);

    const delayMs = baseDelayMs * attempt;
    await new Promise<void>((resolve, reject) => {
      if (fetchInit.signal?.aborted) {
        reject(fetchInit.signal.reason ?? new DOMException("Aborted", "AbortError"));
        return;
      }
      const timer = setTimeout(() => {
        fetchInit.signal?.removeEventListener("abort", onAbort);
        resolve();
      }, delayMs);
      const onAbort = () => {
        clearTimeout(timer);
        reject(fetchInit.signal?.reason ?? new DOMException("Aborted", "AbortError"));
      };
      fetchInit.signal?.addEventListener("abort", onAbort, { once: true });
    });
  }
}
