import { extractReportedContent } from './noteCapture';
import { getWatsonxConfig, summarizeWithWatsonx } from './watsonx';
import { cachedLiveCall } from './resultCache';

export interface NoteReview {
  practiceTopics: string[];
  coachReminders: string[];
  aiSuggestions?: string[];
}

/** Use learner words as evidence for observations and reported feedback. Keep model advice separate. */
export function reviewNote(request: Request, text: string, includeSuggestions: boolean): Promise<NoteReview> {
  if ((process.env.APP_AI_MODE ?? 'fixture') === 'fixture') {
    const result: NoteReview = extractReportedContent(text);
    if (includeSuggestions) result.aiSuggestions = ['Choose one detail from this note to watch for in your next practice.'];
    return Promise.resolve(result);
  }
  getWatsonxConfig();
  return cachedLiveCall(request, 'summarize-attributed-v2', [text, includeSuggestions], () => summarizeWithWatsonx(text, undefined, includeSuggestions));
}
