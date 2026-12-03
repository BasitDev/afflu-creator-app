// Auth and Data API responses in this app are small JSON payloads. Keep the
// timeout and caller cancellation active until the entire body has arrived.
export function createTimedFetch(fetcher: typeof fetch, timeoutMs = 20000): typeof fetch {
  return async (input, init) => {
    const controller = new AbortController();
    const previousSignal = init?.signal ??
      (typeof Request !== 'undefined' && input instanceof Request ? input.signal : undefined);
    const abort = () => controller.abort();
    if (previousSignal?.aborted) controller.abort();
    else previousSignal?.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(abort, timeoutMs);
    try {
      const response = await fetcher(input, { ...init, signal: controller.signal });
      // Consume a clone so Supabase can still read the original Response.
      // This also preserves its status, headers and URL without rebuilding it.
      await response.clone().text();
      return response;
    } finally {
      clearTimeout(timeout);
      previousSignal?.removeEventListener('abort', abort);
    }
  };
}
