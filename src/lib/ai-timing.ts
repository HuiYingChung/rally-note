// Leave time for the server to return a status before the browser drops its connection.
export const AI_WORK_MS = 60_000;
export const AI_CLIENT_WAIT_MS = AI_WORK_MS + 5_000;
export const AI_BUDGET_HEADER = 'X-RallyNote-AI-Budget-Ms';

export function aiRequestHeaders(startedAt: number) {
  return { 'Content-Type': 'application/json', [AI_BUDGET_HEADER]: String(Math.max(0, AI_WORK_MS - (Date.now() - startedAt))) };
}
