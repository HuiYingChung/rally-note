import { ApiInputError, readJsonObject } from '@/lib/api-input';
import { apiError } from '@/lib/api-error';
import { MAX_NOTE_CHARS } from '@/lib/captureLimits';
import { readReflectionHistory } from '@/lib/reflection-history';
import { mergeLearnerContributions, repeatsOpeningSentence } from '@/lib/reflection-text';
import { cachedLiveCall } from '@/lib/resultCache';
import { getWatsonxConfig, watsonxChat, WatsonxError } from '@/lib/watsonx';

import { reviewNote } from '@/lib/note-review';

const DRAFT_SYSTEM = `Turn this conversation into a short, editable English badminton lesson note.
Use the existing note and the learner's contributions. Include each observation only once, even when the learner
expands on an existing note. Preserve uncertainty, corrections, and intentions. Attribute a coach reminder
only when the learner explicitly reports one. A tutor's questions can clarify the context of an answer,
but do not treat them as evidence of what happened. Return only the note, under 150 words.`;

export async function POST(request: Request) {
  try {
    const body = await readJsonObject(request);
    const { history } = readReflectionHistory(body.history, 10);
    const learnerParts = history.filter(msg => msg.role === 'learner').map(msg => msg.content);
    if (!learnerParts.length) throw new ApiInputError('No learner messages to draft from.');
    const existing = body.existingText === undefined ? '' : body.existingText;
    if (typeof existing !== 'string') throw new ApiInputError('Existing lesson notes must be text.');
    if (existing.length > MAX_NOTE_CHARS) throw new ApiInputError('This note is too long to draft with AI.', 413);

    if (body.review === true) {
      const draft = mergeLearnerContributions(existing, learnerParts);
      if (draft.length > MAX_NOTE_CHARS) throw new ApiInputError('This conversation is too long to summarize.', 413);
      return Response.json({ draft, review: await reviewNote(request, draft, true) });
    }

    if ((process.env.APP_AI_MODE ?? 'fixture') === 'fixture') {
      return Response.json({ draft: mergeLearnerContributions(existing, learnerParts) });
    }

    getWatsonxConfig();
    const context = { existingNotes: existing, conversation: history };
    const draft = await cachedLiveCall(request, 'chat-draft', context, async () => {
      const note = await watsonxChat([{ role: 'user', content: JSON.stringify(context) }], DRAFT_SYSTEM);
      if (!note.trim() || note.length > 1000) throw new WatsonxError('The tutor could not return a short lesson note.');
      if (repeatsOpeningSentence(note, existing, learnerParts[0])) {
        throw new WatsonxError('The tutor repeated the opening observation. Please try again.');
      }
      return note;
    });
    return Response.json({ draft });
  } catch (error) { return apiError(error); }
}
