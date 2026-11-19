import { apiError, readJsonObject, serviceUnavailable } from '@/lib/api-input';
import { readNoteContext, suggestCoachQuestion } from '@/lib/knowledge';

export async function POST(request: Request) {
  try {
    const { text, topicIds } = readNoteContext(await readJsonObject(request));
    if ((process.env.APP_AI_MODE ?? 'fixture') !== 'fixture') return serviceUnavailable();
    return Response.json({ suggestion: suggestCoachQuestion(text, topicIds) });
  } catch (error) {
    return apiError(error);
  }
}
