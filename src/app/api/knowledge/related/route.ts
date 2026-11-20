import { apiError } from '@/lib/api-error';
import { readJsonObject } from '@/lib/api-input';
import { readNoteContext, relatedConcept } from '@/lib/knowledge';

export async function POST(request: Request) {
  try {
    const { text, topicIds } = readNoteContext(await readJsonObject(request));
    return Response.json(relatedConcept(text, topicIds));
  } catch (error) {
    return apiError(error);
  }
}
