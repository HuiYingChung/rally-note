import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import type { Server } from 'node:net';
import path from 'node:path';
import { redisCommand } from './quotaRedis';
import { checkAiDeadline } from './ai-deadline';

const MINUTE = 60_000;
const DAY = 86_400_000;
const PUBLIC_KEY = 'rallynote:ibm:public:attempts:v1';
const LOCAL_LISTENER = Symbol.for('rallynote.loopback.dev.listener');
const hostingMarkers = [
  'VERCEL', 'VERCEL_ENV', 'AWS_LAMBDA_FUNCTION_NAME', 'AWS_EXECUTION_ENV',
  'K_SERVICE', 'FLY_APP_NAME', 'NETLIFY', 'RENDER', 'RAILWAY_ENVIRONMENT',
  'WEBSITE_SITE_NAME', 'CF_PAGES', 'CODESPACES', 'GITPOD_WORKSPACE_ID', 'CI',
];

export interface RateLimitConfig {
  perMinute: number;
  perDay: number;
  storeFile: string;
  profile: 'local' | 'public';
}

interface QuotaResult { allowed: boolean; retryAfterSeconds?: number; }

function limit(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw.trim()) || !Number.isSafeInteger(Number(raw.trim()))) {
    throw new Error('Invalid quota setting.');
  }
  return Number(raw.trim());
}

function verifiedLoopback(): boolean {
  const runtime = process as NodeJS.Process & { [LOCAL_LISTENER]?: Server };
  const address = runtime[LOCAL_LISTENER]?.address();
  return typeof address === 'object' && address !== null && address.address === '127.0.0.1';
}

export function activeConfig(): RateLimitConfig {
  const env = process.env;
  const local = env.NODE_ENV === 'development' && env.APP_RATE_PROFILE === 'local'
    && !hostingMarkers.some(name => Boolean(env[name])) && verifiedLoopback();
  if (local) {
    return {
      profile: 'local',
      perMinute: limit(env.RATE_LOCAL_PER_MINUTE, 20),
      perDay: limit(env.RATE_LOCAL_PER_DAY, 120),
      storeFile: path.resolve(env.RATE_LOCAL_STORE_DIR || '.data', 'ibm-quota.sqlite'),
    };
  }
  return {
    profile: 'public',
    perMinute: limit(env.RATE_PUBLIC_PER_MINUTE, 5),
    perDay: limit(env.RATE_PUBLIC_PER_DAY, 30),
    storeFile: PUBLIC_KEY,
  };
}

/** Sorted timestamps still inside the daily window. Both windows must allow the operation. */
function decision(config: RateLimitConfig, active: number[], now: number): QuotaResult {
  if (!config.perMinute || !config.perDay) return { allowed: false };
  const recent = active.filter(at => at > now - MINUTE);
  let next = now;
  if (recent.length >= config.perMinute) next = recent[recent.length - config.perMinute] + MINUTE;
  if (active.length >= config.perDay) next = Math.max(next, active[active.length - config.perDay] + DAY);
  return next === now ? { allowed: true } : { allowed: false, retryAfterSeconds: Math.ceil((next - now) / 1000) };
}

async function localQuota(config: RateLimitConfig, reserve: boolean): Promise<QuotaResult> {
  // SQLite's writer lock covers reading both windows and inserting the reservation.
  // Other processes can wait briefly, or fail closed. A crash rolls back incomplete work.
  const { DatabaseSync } = await import('node:sqlite');
  mkdirSync(path.dirname(config.storeFile), { recursive: true });
  const db = new DatabaseSync(config.storeFile);
  try {
    db.exec('PRAGMA busy_timeout = 3000');
    db.exec('CREATE TABLE IF NOT EXISTS attempts (at INTEGER NOT NULL)');
    db.exec('BEGIN IMMEDIATE');
    const now = Date.now();
    db.prepare('DELETE FROM attempts WHERE at <= ?').run(now - DAY);
    const active = db.prepare('SELECT at FROM attempts ORDER BY at').all().map(row => Number(row.at));
    const result = decision(config, active, now);
    if (reserve && result.allowed) db.prepare('INSERT INTO attempts (at) VALUES (?)').run(now);
    db.exec('COMMIT');
    return result;
  } finally {
    db.close(); // rolls back a transaction if an operation above failed
  }
}

/** Run entirely on the authoritative Redis primary. TIME avoids instance clock skew. */
const RESERVE_SCRIPT = `
local key = KEYS[1]
local minuteMax, dayMax = tonumber(ARGV[1]), tonumber(ARGV[2])
local clock = redis.call('TIME')
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
local minute, day = 60000, 86400000
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - day)
local function availableAt(start, length, maximum)
  local lower = '(' .. string.format('%.0f', start)
  local count = redis.call('ZCOUNT', key, lower, '+inf')
  if count < maximum then return now end
  local item = redis.call('ZRANGEBYSCORE', key, lower, '+inf', 'WITHSCORES', 'LIMIT', count - maximum, 1)
  return tonumber(item[2]) + length
end
local nextTime = math.max(availableAt(now - minute, minute, minuteMax), availableAt(now - day, day, dayMax))
if nextTime > now then return {0, math.ceil((nextTime - now) / 1000)} end
if ARGV[4] == 'reserve' then
  redis.call('ZADD', key, now, ARGV[3])
  redis.call('PEXPIRE', key, day)
end
return {1, 0}
`;

async function publicQuota(config: RateLimitConfig, reserve: boolean): Promise<QuotaResult> {
  const reply = await redisCommand([
    'EVAL', RESERVE_SCRIPT, 1, PUBLIC_KEY, config.perMinute, config.perDay, randomUUID(),
    reserve ? 'reserve' : 'check',
  ]);
  if (!Array.isArray(reply) || reply.length !== 2) throw new Error('Unconfirmed quota.');
  const [admitted, seconds] = reply;
  if (admitted === 1 && seconds === 0) return { allowed: true };
  if (admitted === 0 && Number.isSafeInteger(seconds) && seconds > 0) {
    return { allowed: false, retryAfterSeconds: seconds };
  }
  throw new Error('Unconfirmed quota.');
}

function quotaMessage(status: 429 | 503, seconds?: number): string {
  if (status === 503) return 'RallyNote can’t connect to its AI features right now. Please try again later.';
  if (seconds === undefined) return 'RallyNote isn’t accepting new AI requests right now.';
  const totalMinutes = Math.ceil(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (seconds < 60) {
    parts.push(seconds === 1 ? '1 second' : `${seconds} seconds`);
  } else {
    if (hours) parts.push(hours === 1 ? '1 hour' : `${hours} hours`);
    if (minutes) parts.push(minutes === 1 ? '1 minute' : `${minutes} minutes`);
  }
  return `RallyNote’s AI is busy. Please try again in about ${parts.join(' and ')}.`;
}

export class QuotaError extends Error {
  constructor(readonly status: 429 | 503, readonly retryAfterSeconds?: number) {
    super(quotaMessage(status, retryAfterSeconds));
  }
}

export function quotaErrorResponse(error: unknown): Response | null {
  if (!(error instanceof QuotaError)) return null;
  const headers = new Headers();
  if (error.retryAfterSeconds !== undefined) headers.set('Retry-After', String(error.retryAfterSeconds));
  return Response.json({ error: {
    code: error.status === 429 ? 'RATE_LIMITED' : 'STORE_UNAVAILABLE',
    message: error.message, retryable: error.status === 503 || error.retryAfterSeconds !== undefined,
  } }, { status: error.status, headers });
}

async function enforce(reserve: boolean): Promise<void> {
  if ((process.env.APP_AI_MODE ?? 'fixture') === 'fixture') return;
  let result: QuotaResult;
  try {
    const config = activeConfig();
    if (!config.perMinute || !config.perDay) result = { allowed: false };
    else if (config.profile === 'local') result = await localQuota(config, reserve);
    else result = await publicQuota(config, reserve);
  } catch {
    checkAiDeadline();
    // An invalid setting, lost reply, unavailable database or corrupt state all fail closed.
    throw new QuotaError(503);
  }
  if (!result.allowed) throw new QuotaError(429, result.retryAfterSeconds);
}

/** A cold IAM token exchange may check availability without consuming a paid slot. */
export function checkProviderAvailability() { return enforce(false); }
/** Call exactly once, immediately before dispatching an inference or transcription. */
export function reserveProviderAttempt() { return enforce(true); }
