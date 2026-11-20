import { apiError } from '@/lib/api-error';
import { ApiInputError, readJsonObject, serviceUnavailable } from '@/lib/api-input';
import { checkCoachQuestion } from '@/lib/knowledge';
import { cachedLiveCall } from '@/lib/resultCache';
import { checkQuestionWithWatsonx } from '@/lib/watsonx';

export async function POST(request: Request) {
  try {
    const { question } = await readJsonObject(request);
    if (typeof question !== 'string' || !question.trim() || question.length > 4000) {
      throw new ApiInputError('Provide a question between 1 and 4,000 characters.');
    }

    const wording = question.trim();
    const reviewed = checkCoachQuestion(wording);
    const mode = process.env.APP_AI_MODE ?? 'fixture';
    if (mode === 'fixture') return Response.json(reviewed);
    if (mode !== 'live') return serviceUnavailable();
    if (reviewed.outcome === 'insufficient_evidence') return Response.json(reviewed);

    const { cardId, contentVersion } = reviewed.citations[0];
    const decision = await cachedLiveCall(request, 'check', [wording, cardId, contentVersion, reviewed.answer],
      () => checkQuestionWithWatsonx(wording, reviewed.answer, cardId));
    return Response.json(decision.supported ? reviewed : { outcome: 'insufficient_evidence' });
  } catch (error) {
    return apiError(error);
  }
}
