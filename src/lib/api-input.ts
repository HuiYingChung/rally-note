export class ApiInputError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export async function readBoundedBody(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(request.headers.get('content-length') || 0) > maxBytes) {
    throw new ApiInputError('This request is too large.', 413);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new ApiInputError('A request body is required.');
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) {
        await reader.cancel();
        throw new ApiInputError('This request is too large.', 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

export async function readJsonObject(request: Request, maxBytes = 256 * 1024): Promise<Record<string, unknown>> {
  const bytes = await readBoundedBody(request, maxBytes);
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error();
    return value as Record<string, unknown>;
  } catch {
    throw new ApiInputError('Send a valid JSON object.');
  }
}

export function apiError(error: unknown): Response {
  if (error instanceof ApiInputError) {
    return Response.json({error: {code: error.status === 413 ? 'TOO_LARGE' : 'INVALID_INPUT', message: error.message, retryable: false}}, {status: error.status});
  }
  return Response.json({error: {code: 'SERVER_ERROR', message: 'Please try again.', retryable: true}}, {status: 500});
}

export function serviceUnavailable(): Response {
  return Response.json({error: {code: 'NOT_CONFIGURED', message: 'The live provider is not configured.', retryable: false}}, {status: 503});
}
