export const LEARNER_COOKIE = 'rallynote_learner';

export function learnerScope(cookieHeader: string | null): string | undefined {
  const entries = (cookieHeader || '').split(';').map(part => part.trim());
  const matches = entries.filter(part => part.startsWith(LEARNER_COOKIE + '='));
  if (matches.length !== 1) return undefined;
  const value = matches[0].slice(LEARNER_COOKIE.length + 1);
  return /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)
    ? value : undefined;
}
