import { aiStepSignal } from './ai-deadline';

/** A single Redis REST command. Production and previews must share this database. */
export async function redisCommand(command: Array<string | number>): Promise<unknown> {
  const endpoint = process.env.RATE_REDIS_REST_URL;
  const token = process.env.RATE_REDIS_REST_TOKEN;
  if (!endpoint || !token) throw new Error('Shared store is not configured.');
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Invalid shared store URL.');
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    redirect: 'error',
    cache: 'no-store',
    signal: aiStepSignal(5000),
  });
  if (!response.ok) throw new Error('Shared store is unavailable.');
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object' || 'error' in body || !('result' in body)) {
    throw new Error('Shared store did not confirm the command.');
  }
  return body.result;
}
