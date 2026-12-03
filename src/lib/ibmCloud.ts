import { createHash } from 'node:crypto';
import { checkProviderAvailability } from './rateLimiter';
import { aiStepSignal, checkAiDeadline, outsideAiRequest } from './ai-deadline';

export class IbmConfigError extends Error {}
export class IbmServiceError extends Error {
  constructor(message: string, readonly retryable = false) { super(message); }
}

export type BeforeDispatch = () => void | Promise<void>;

export function serviceBaseUrl(value: string | undefined, setting: string): string {
  try {
    const url = new URL(value?.trim() ?? '');
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) {
      return url.href.replace(/\/+$/, '');
    }
  } catch { /* Report the setting name only. */ }
  throw new IbmConfigError(`Set ${setting} to the HTTPS URL in your IBM service configuration.`);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// Includes the response-body read in the timeout. Provider error bodies may contain learner input.
export async function postIbmJson(service: string, url: string, headers: Record<string, string>,
  body: BodyInit, timeout: number): Promise<unknown> {
  const signal = aiStepSignal(timeout);
  try {
    const response = await fetch(url, { method: 'POST', headers, body, signal, redirect: 'error', cache: 'no-store' });
    if (!response.ok) {
      if (response.status === 429) throw new IbmServiceError('The AI service is busy. Please try again later.', true);
      const retryable = response.status === 408 || response.status >= 500;
      throw new IbmServiceError(`${service} returned HTTP ${response.status}.`, retryable);
    }
    try {
      const result: unknown = await response.json();
      checkAiDeadline();
      return result;
    } catch (error) {
      if (signal.aborted) throw error;
      throw new IbmServiceError(`${service} returned invalid JSON.`);
    }
  } catch (error) {
    checkAiDeadline();
    if (error instanceof IbmServiceError) throw error;
    throw new IbmServiceError(`${service} could not complete the request. Please try again.`, true);
  }
}

interface IamToken { value: string; refreshAt: number }
const tokens = new Map<string, IamToken>();
const exchanges = new Map<string, Promise<IamToken>>();

async function exchangeIamToken(key: string): Promise<IamToken> {
  // A cold start must not contact IAM when public live access is unavailable or exhausted.
  await checkProviderAvailability();
  const issuedAt = Date.now();
  const payload = await postIbmJson('IBM authentication', 'https://iam.cloud.ibm.com/identity/token',
    { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    new URLSearchParams({ grant_type: 'urn:ibm:params:oauth:grant-type:apikey', apikey: key }), 15_000);
  if (!isRecord(payload) || typeof payload.access_token !== 'string' || !payload.access_token.trim()) {
    throw new IbmServiceError('IBM authentication returned an invalid access token.');
  }
  const expiresAt = typeof payload.expiration === 'number' ? payload.expiration * 1000 :
    typeof payload.expires_in === 'number' ? issuedAt + payload.expires_in * 1000 : NaN;
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    throw new IbmServiceError('IBM authentication returned an invalid expiration time.');
  }
  const margin = Math.min(60_000, (expiresAt - issuedAt) / 10);
  return { value: payload.access_token, refreshAt: expiresAt - margin };
}

export async function getIbmIamToken(key: string): Promise<string> {
  const keyId = createHash('sha256').update(key).digest('hex');
  const cached = tokens.get(keyId);
  if (cached && Date.now() < cached.refreshAt) return cached.value;
  const pending = exchanges.get(keyId);
  if (pending) return (await pending).value;
  tokens.delete(keyId);
  const refresh = outsideAiRequest(() => exchangeIamToken(key));
  exchanges.set(keyId, refresh);
  try {
    const token = await refresh;
    tokens.set(keyId, token);
    return token.value;
  } finally {
    exchanges.delete(keyId);
  }
}
