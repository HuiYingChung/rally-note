import { ApiInputError, readJsonObject } from '@/lib/api-input';
import { MAX_NOTE_CHARS } from '@/lib/captureLimits';
import { apiError } from '@/lib/api-error';
import { reviewNote } from '@/lib/note-review';

export async function POST(request: Request) {
  try {
    const { text, review } = await readJsonObject(request);
    if (typeof text !== 'string' || !text.trim()) throw new ApiInputError('Enter lesson notes first.');
    if (text.length > MAX_NOTE_CHARS) throw new ApiInputError('This note is too long to summarize.', 413);

    return Response.json(await reviewNote(request, text, review === true));
  } catch (error) { return apiError(error); }
}
