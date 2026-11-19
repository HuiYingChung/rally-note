import { ApiInputError, apiError, readJsonObject, serviceUnavailable } from '@/lib/api-input';
import { checkCoachQuestion } from '@/lib/knowledge';

export async function POST(request: Request) {
  try {
    const { question } = await readJsonObject(request);
    if (typeof question !== 'string' || !question.trim() || question.length > 4000) {
      throw new ApiInputError('Provide a question between 1 and 4,000 characters.');
    }
    if ((process.env.APP_AI_MODE ?? 'fixture') !== 'fixture') return serviceUnavailable();
    return Response.json(checkCoachQuestion(question));
  } catch (error) {
    return apiError(error);
  }
}
