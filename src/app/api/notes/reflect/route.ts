import { ApiInputError, readJsonObject } from '@/lib/api-input';
import { apiError } from '@/lib/api-error';
import { readReflectionHistory } from '@/lib/reflection-history';
import { MAX_REFLECTION_ROUNDS } from '@/lib/reflection-text';
import { cachedLiveCall } from '@/lib/resultCache';
import { getWatsonxConfig, watsonxChat, WatsonxError } from '@/lib/watsonx';

const MAX_REPLY_LENGTH = 600;
const REPLY_RECOVERY = 'Your answer is still in the chat. Select “Retry reply” or create a note from your answers.';
const REFLECT_SYSTEM = `You are a badminton tutor helping a learner reflect in English on a recent lesson.
Learners may write in any language. Reply in English, using a detail from their latest share in the context of the conversation.
If they ask for help, briefly address their question before asking your own. Do not repeat or translate their question.
End with exactly one open-ended question about what they noticed, how they made a decision, or what they might try.
Respect uncertainty and corrections. Do not supply the expected answer, diagnose a movement you did not see,
or invent advice from a coach. Use at most ${MAX_REPLY_LENGTH} characters for the entire reply, including spaces
and punctuation. Use a single question mark (?) as the final character.`;

/** Anchor the fixture to a continuous excerpt of the latest learner message. */
function fixtureReply(latest: string, followUps: number): string {
  const phrase = latest.split(/[.!?？]+/u).find(part => part.trim())?.trim() || 'that moment';
  const anchor = phrase.split(/\s+/u).slice(0, 10).join(' ').slice(0, 110);
  const questions = [
    'If you could replay that moment, what would you do differently?',
    'What helped you make that decision during the rally?',
    'What would you like to explore in your next lesson?',
  ];
  return `You mentioned "${anchor}". ${questions[followUps]}`;
}

export async function POST(request: Request) {
  try {
    const body = await readJsonObject(request);
    const { history, followUps } = readReflectionHistory(body.history, 8);
    if (body.roundCount !== followUps || followUps >= MAX_REFLECTION_ROUNDS) {
      throw new ApiInputError('Invalid reflection round.');
    }
    const last = history.at(-1);
    if (last?.role !== 'learner') throw new ApiInputError('The last message must come from the learner.');

    if ((process.env.APP_AI_MODE ?? 'fixture') === 'fixture') {
      return Response.json({ reply: fixtureReply(last.content, followUps) });
    }

    getWatsonxConfig();
    const messages = history.map(m => ({
      role: m.role === 'learner' ? 'user' as const : 'assistant' as const, content: m.content,
    }));
    const reply = await cachedLiveCall(request, 'reflect', messages, async () => {
      const answer = await watsonxChat(messages, REFLECT_SYSTEM);
      if (answer.length > MAX_REPLY_LENGTH) {
        throw new WatsonxError(`The tutor’s reply was too long to show. ${REPLY_RECOVERY}`);
      }
      if (!/^[^?？]+[?？]$/u.test(answer)) {
        throw new WatsonxError(`The tutor’s reply didn’t end with one clear follow-up question. ${REPLY_RECOVERY}`);
      }
      return answer;
    });
    return Response.json({ reply });
  } catch (error) { return apiError(error); }
}
