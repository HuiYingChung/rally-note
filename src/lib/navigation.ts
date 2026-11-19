const origin = 'https://rallynote.invalid';
const internalRoute = /^\/(?:calendar|notes(?:\/[^/]+(?:\/concept)?)?|records(?:\/cancellations)?|lessons\/(?:[^/]+)(?:\/(?:brief|cancel|reschedule))?|questions(?:\/new)?|topics\/[^/]+)\/?$/;

export function safeReturn(value: string | null | undefined, fallback: string): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f]/.test(value)) return fallback;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || !internalRoute.test(decodeURIComponent(url.pathname))) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}

export function withReturn(target: string, from: string): string {
  const url = new URL(safeReturn(target, '/calendar'), origin);
  url.searchParams.set('from', safeReturn(from, '/calendar'));
  return url.pathname + url.search + url.hash;
}
