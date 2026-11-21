// Page-open suggestions, concept lookups and briefs should only retry a failure on request.
const previousFailures = new Map<string, string>();
const storagePrefix = 'rally-note:ai-failure:';

function previousFailure(key: string) {
  try { return sessionStorage.getItem(key) ?? previousFailures.get(key); }
  catch { return previousFailures.get(key); }
}

function rememberFailure(key: string, message?: string) {
  if (message) previousFailures.set(key, message);
  else previousFailures.delete(key);
  try {
    if (message) sessionStorage.setItem(key, message);
    else sessionStorage.removeItem(key);
  } catch { /* The current tab can still remember the failure in memory. */ }
}

export async function requestPageAi<T>(path: string, input: object, signal: AbortSignal, retry = false): Promise<T> {
  const body = JSON.stringify(input);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(path + '\n' + body));
  const key = storagePrefix + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  const prior = previousFailure(key);
  if (prior && !retry) throw new Error(prior);
  signal.throwIfAborted();
  let rememberedMessage: string | undefined;
  try {
    const response = await fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal,
    });
    const data = await response.json();
    if (!response.ok) {
      // A relative wait from this response may already have elapsed when the page reopens.
      if (response.status === 429 && response.headers.has('Retry-After')) {
        rememberedMessage = 'RallyNote’s AI was busy the last time you tried. You can try again.';
      }
      throw new Error(data?.error?.message || 'The service is unavailable. Try again.');
    }
    rememberFailure(key);
    return data;
  } catch (cause) {
    if (!signal.aborted) rememberFailure(key, rememberedMessage ?? (cause instanceof Error ? cause.message : 'The request failed. Try again.'));
    throw cause;
  }
}
