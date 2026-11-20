import { apiError } from '@/lib/api-error';
import { ApiInputError, readJsonObject, serviceUnavailable } from '@/lib/api-input';
import { practiceFocus } from '@/lib/knowledge';
import { cachedLiveCall } from '@/lib/resultCache';
import { generateBriefWithWatsonx, getWatsonxConfig } from '@/lib/watsonx';

export async function POST(request: Request) {
  try {
    const { targetDate, noteExcerpts } = await readJsonObject(request, 1024 * 1024);
    if (typeof targetDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate) ||
        !Number.isFinite(Date.parse(targetDate)) || new Date(targetDate).toISOString().slice(0, 10) !== targetDate) {
      throw new ApiInputError('Choose a valid lesson date.');
    }
    if (!Array.isArray(noteExcerpts) || noteExcerpts.length > 20) throw new ApiInputError('Provide up to 20 note excerpts.');
    const ids = new Set<string>();
    const excerpts = noteExcerpts.map((item: unknown) => {
      if (!item || typeof item !== 'object' || !('id' in item) || !('text' in item) ||
          typeof item.id !== 'string' || !item.id.trim() || item.id.length > 128 || ids.has(item.id) ||
          typeof item.text !== 'string' || !item.text.trim() || item.text.length > 3000) {
        throw new ApiInputError('Each excerpt needs a distinct note ID and up to 3,000 characters of text.');
      }
      ids.add(item.id);
      return { id: item.id, text: item.text.trim() };
    });

    const mode = process.env.APP_AI_MODE ?? 'fixture';
    if (mode !== 'fixture' && mode !== 'live') return serviceUnavailable();
    if (mode === 'fixture' || !excerpts.length) return Response.json(practiceFocus(excerpts));

    getWatsonxConfig();
    const result = await cachedLiveCall(request, 'brief', [targetDate, excerpts],
      () => generateBriefWithWatsonx(targetDate, excerpts));
    return Response.json(result);
  } catch (error) {
    return apiError(error);
  }
}
