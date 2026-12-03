import { journalSessionIsOpen } from './journal-session';
import { AI_CLIENT_WAIT_MS, aiRequestHeaders } from './ai-timing';

// Keep the previous failure for callers that restore a page without requesting a retry.
const previousFailures = new Map<string, string>();
const storagePrefix = 'rally-note:ai-failure:';

function previousFailure(key: string) {
  try { return sessionStorage.getItem(key) ?? previousFailures.get(key); }
  catch { return previousFailures.get(key); }
}

function rememberFailure(key: string, message?: string) {
  if (!journalSessionIsOpen()) return;
  if (message) previousFailures.set(key, message);
  else previousFailures.delete(key);
  try {
    if (message) sessionStorage.setItem(key, message);
    else sessionStorage.removeItem(key);
  } catch { /* The current tab can still remember the failure in memory. */ }
}

export async function requestPageAi<T>(path: string, input: object, signal: AbortSignal, retry = false): Promise<T> {
  const startedAt = Date.now();
  const deadline = AbortSignal.timeout(AI_CLIENT_WAIT_MS);
  const body = JSON.stringify(input);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(path + '\n' + body));
  const key = storagePrefix + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  const prior = previousFailure(key);
  if (prior && !retry) throw new Error(prior);
  signal.throwIfAborted();
  let rememberedMessage: string | undefined;
  try {
    const response = await fetch(path, {
      method: 'POST', headers: aiRequestHeaders(startedAt), body, signal: AbortSignal.any([signal, deadline]),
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
    if (deadline.aborted && !signal.aborted) throw new Error('The AI request timed out. You can try again.');
    if (!signal.aborted) rememberFailure(key, rememberedMessage ?? (cause instanceof Error ? cause.message : 'The request failed. Try again.'));
    throw cause;
  }
}
