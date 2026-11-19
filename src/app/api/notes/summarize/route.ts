import { ApiInputError, apiError, readJsonObject, serviceUnavailable } from '@/lib/api-input';
import { MAX_NOTE_CHARS } from '@/lib/captureLimits';

export async function POST(request: Request) {
  try {
    const { text } = await readJsonObject(request);
    if (typeof text !== 'string' || !text.trim()) throw new ApiInputError('Enter lesson notes first.');
    if (text.length > MAX_NOTE_CHARS) throw new ApiInputError('This note is too long to summarize.', 413);
    if ((process.env.APP_AI_MODE ?? 'fixture') !== 'fixture') return serviceUnavailable();
    // Extract from the learner's input so fixture mode cannot invent coaching advice.
    const sentences = text.trim().split(/\n+|(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
    const isReminder = (sentence: string) => /\b(?:my |the )?coach(?:es)?\s+(?:said|says|asked|told|reminded|suggested)|^coach reminders?\s*:/i.test(sentence);
    return Response.json({ practiceTopics: sentences.filter(s => !isReminder(s)), coachReminders: sentences.filter(isReminder) });
  } catch (error) { return apiError(error); }
}
