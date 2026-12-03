import { ApiInputError, serviceUnavailable } from './api-input';
import { quotaErrorResponse } from './rateLimiter';
import { ResultCacheUnavailable } from './resultCache';
import { IbmConfigError, IbmServiceError } from './ibmCloud';
import { AiDeadlineError } from './ai-deadline';

/** Server-side response mapping. Keep IBM and storage clients out of client imports. */
export function apiError(error: unknown): Response {
  if (error instanceof AiDeadlineError) {
    return Response.json({ error: { code: 'AI_TIMEOUT', message: error.message, retryable: true } }, { status: 504 });
  }
  if (error instanceof ApiInputError) {
    return Response.json({
      error: { code: error.status === 413 ? 'TOO_LARGE' : 'INVALID_INPUT', message: error.message, retryable: false },
    }, { status: error.status });
  }
  const quota = quotaErrorResponse(error);
  if (quota) return quota;
  if (error instanceof ResultCacheUnavailable) {
    return Response.json({ error: { code: 'STORE_UNAVAILABLE', message: error.message, retryable: true } }, { status: 503 });
  }
  if (error instanceof IbmConfigError) return serviceUnavailable();
  if (error instanceof IbmServiceError) {
    return Response.json({
      error: { code: error.retryable ? 'SERVER_ERROR' : 'PROVIDER_ERROR', message: error.message, retryable: error.retryable },
    }, { status: error.retryable ? 503 : 502 });
  }
  return Response.json({ error: { code: 'SERVER_ERROR', message: 'Please try again.', retryable: true } }, { status: 500 });
}
