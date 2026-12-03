import { AsyncLocalStorage } from 'node:async_hooks';
import { AI_BUDGET_HEADER, AI_WORK_MS } from './ai-timing';

const current = new AsyncLocalStorage<{ expires: number; caller: AbortSignal; reserving: boolean }>();

export class AiDeadlineError extends Error {
  constructor() { super('The AI request timed out or was cancelled. Your text is still here.'); }
}

export function runWithAiDeadline<T>(request: Request, action: () => Promise<T>) {
  const raw = request.headers.get(AI_BUDGET_HEADER);
  const budget = raw !== null && /^\d+$/.test(raw) ? Math.min(AI_WORK_MS, Number(raw)) : AI_WORK_MS;
  return current.run({ expires: Date.now() + budget, caller: request.signal, reserving: false }, async () => {
    checkAiDeadline();
    return action();
  });
}

export function checkAiDeadline() {
  const work = current.getStore();
  if (work && (work.expires <= Date.now() || (!work.reserving && work.caller.aborted))) throw new AiDeadlineError();
}

export function aiStepSignal(maxMs: number): AbortSignal {
  const work = current.getStore();
  checkAiDeadline();
  const timeout = AbortSignal.timeout(work ? Math.max(1, Math.min(maxMs, work.expires - Date.now())) : maxMs);
  return work && !work.reserving ? AbortSignal.any([timeout, work.caller]) : timeout;
}

export function beginAiReservation() {
  checkAiDeadline();
  const work = current.getStore();
  // A Redis reservation can already be committed even if the browser disconnects.
  // Finish this admitted attempt and cache its result for the learner's explicit retry.
  if (work) work.reserving = true;
}

export function waitForAiResult<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new AiDeadlineError());
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

// IAM tokens are shared by different learners, so one caller leaving must not cancel their token exchange.
export function outsideAiRequest<T>(action: () => T): T { return current.exit(action); }
