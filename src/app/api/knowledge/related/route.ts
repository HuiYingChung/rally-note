import { apiError, readJsonObject, serviceUnavailable } from '@/lib/api-input';
import { readNoteContext, relatedConcept } from '@/lib/knowledge';

export async function POST(request: Request) {
  try {
    const { text, topicIds } = readNoteContext(await readJsonObject(request));
    if ((process.env.APP_AI_MODE ?? 'fixture') !== 'fixture') return serviceUnavailable();
    return Response.json(relatedConcept(text, topicIds));
  } catch (error) {
    return apiError(error);
  }
}
