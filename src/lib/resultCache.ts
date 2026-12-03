import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { learnerScope } from './learnerScope';
import { activeConfig, QuotaError } from './rateLimiter';
import { IbmConfigError } from './ibmCloud';
import { redisCommand } from './quotaRedis';
import { aiStepSignal, checkAiDeadline, outsideAiRequest, runWithAiDeadline, waitForAiResult } from './ai-deadline';
import { AI_WORK_MS } from './ai-timing';

// A daily cache also covers return visits during the same rolling budget window.
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_RESULTS = 512;
const LOCK_MS = 120_000; // longer than the IAM and inference/transcription timeouts combined
const results = new Map<string, { value: unknown; expiresAt: number }>();
const pending = new Map<string, Promise<unknown>>();

export class ResultCacheUnavailable extends Error {
  constructor() { super('The service is temporarily unavailable. Please try again.'); }
}

/** Coalesce before starting any work. Failed operations never mask an explicit retry. */
export async function cachedCall<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  for (const [id, entry] of results) if (entry.expiresAt <= now) results.delete(id);
  const hit = results.get(key);
  if (hit) return hit.value as T;
  const previous = pending.get(key);
  if (previous) return previous as Promise<T>;

  const run = Promise.resolve().then(fn).then(value => {
    if (pending.get(key) === run) {
      if (results.size >= MAX_RESULTS) {
        const oldest = results.keys().next().value;
        if (oldest !== undefined) results.delete(oldest);
      }
      results.set(key, { value, expiresAt: Date.now() + TTL_MS });
    }
    return value;
  }).finally(() => { if (pending.get(key) === run) pending.delete(key); });
  pending.set(key, run);
  return run;
}

export function clearCache() {
  results.clear();
  pending.clear();
}

type RedisCommand = (args: Array<string | number>) => Promise<unknown>;
const takeLock = "local saved = redis.call('GET', KEYS[1]); if saved then return saved end; redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2]); return 'owner'";
const finishLock = "if redis.call('GET', KEYS[1]) == ARGV[1] then redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3]); return 1 end; return 0";
const releaseLock = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end; return 0";

function seal<T>(value: T, secret: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secret, iv);
  const bytes = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return 'result:' + Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64');
}

function unseal<T>(saved: string, secret: Buffer): T {
  try {
    const bytes = Buffer.from(saved.slice('result:'.length), 'base64');
    const cipher = createDecipheriv('aes-256-gcm', secret, bytes.subarray(0, 12));
    cipher.setAuthTag(bytes.subarray(12, 28));
    const json = Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]);
    return JSON.parse(json.toString('utf8')) as T;
  } catch { throw new ResultCacheUnavailable(); }
}

// One leader dispatches. A follower observing a failed or expired operation returns an error
// and never becomes its replacement automatically. An explicit new request can acquire it.
export async function sharedResult<T>(
  key: string, secret: Buffer, fn: () => Promise<T>, command: RedisCommand = redisCommand,
): Promise<T> {
  const owner = 'pending:' + randomUUID();
  const send = async (args: Array<string | number>) => {
    checkAiDeadline();
    try { return await command(args); } catch { checkAiDeadline(); throw new ResultCacheUnavailable(); }
  };
  const saved = await send(['EVAL', takeLock, 1, key, owner, LOCK_MS]);
  if (typeof saved === 'string' && saved.startsWith('result:')) return unseal<T>(saved, secret);

  if (saved === 'owner') {
    let value: T;
    try { value = await fn(); }
    catch (error) {
      try { await outsideAiRequest(() => command(['EVAL', releaseLock, 1, key, owner])); } catch { /* The lease expires. */ }
      throw error;
    }
    // A confirmed provider attempt has already completed. A later cache-write
    // failure must not discard the learner's valid transcript/summary or invite a second charge.
    try { await send(['EVAL', finishLock, 1, key, owner, seal(value, secret), TTL_MS]); }
    catch { /* Other workers wait for the original lease to expire. */ }
    return value;
  }
  if (typeof saved !== 'string' || !saved.startsWith('pending:')) throw new ResultCacheUnavailable();
  const deadline = Date.now() + LOCK_MS;
  let delay = 200;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, delay));
    const current = await send(['GET', key]);
    if (typeof current === 'string' && current.startsWith('result:')) return unseal<T>(current, secret);
    if (current !== saved) break;
    delay = Math.min(delay * 2, 1000);
  }
  throw new ResultCacheUnavailable();
}

export async function cachedLiveCall<T>(
  request: Request, operation: string, context: unknown, action: () => Promise<T>,
): Promise<T> {
  if (process.env.APP_AI_MODE !== 'live') throw new IbmConfigError('The live provider is not enabled.');
  return runWithAiDeadline(request, () => {
    const signal = aiStepSignal(AI_WORK_MS);
    return waitForAiResult(lookupLiveResult(request, operation, context, action), signal);
  });
}

async function lookupLiveResult<T>(request: Request, operation: string, context: unknown, action: () => Promise<T>): Promise<T> {
  const learner = learnerScope(request.headers.get('cookie'));
  // Direct clients without the middleware cookie have no private scope to share.
  if (!learner) return action();
  let profile;
  try { profile = activeConfig().profile; } catch { throw new QuotaError(503); }
  const provider = [process.env.WATSONX_URL, process.env.WATSONX_PROJECT_ID, process.env.WATSONX_MODEL_ID];
  const identity = JSON.stringify([profile, operation, provider, context]);
  const digest = createHash('sha256').update('result-v1\0' + learner + '\0' + identity).digest('hex');
  const key = 'rallynote:result:v1:' + digest;
  if (profile === 'local') return cachedCall(key, action);

  // Derive a different key from the bearer cookie, never from the public Redis key.
  const secret = createHash('sha256').update('encryption-v1\0' + learner + '\0' + identity).digest();
  return cachedCall(key, () => sharedResult(key, secret, action));
}
