import { readJsonObject } from '@/lib/api-input';
import { readNoteContext, suggestCoachQuestion, learningTopics } from '@/lib/knowledge';
import { apiError } from '@/lib/api-error';
import { cachedLiveCall } from '@/lib/resultCache';
import { getWatsonxConfig, suggestQuestionWithWatsonx } from '@/lib/watsonx';

export async function POST(request: Request) {
  try {
    const { text, topicIds } = readNoteContext(await readJsonObject(request));

    const mode = process.env.APP_AI_MODE ?? 'fixture';
    if (mode === 'fixture') {
      return Response.json({ suggestion: suggestCoachQuestion(text, topicIds) });
    }

    getWatsonxConfig();
    const topic = learningTopics.find(candidate => topicIds.includes(candidate.id));
    const suggestion = await cachedLiveCall(request, 'suggest', ['english-v1', text, topic?.title],
      () => suggestQuestionWithWatsonx(text, topic?.title));
    return Response.json({ suggestion });
  } catch (error) { return apiError(error); }
}
