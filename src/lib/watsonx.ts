import {
  getIbmIamToken, IbmConfigError, IbmServiceError, isRecord, postIbmJson, serviceBaseUrl,
  type BeforeDispatch,
} from './ibmCloud';
import { reserveProviderAttempt } from './rateLimiter';
import { classifyFeedback } from './reported-feedback';
import { aiStepSignal, beginAiReservation, waitForAiResult } from './ai-deadline';

export { IbmConfigError as WatsonxConfigError, IbmServiceError as WatsonxError };

export function getWatsonxConfig() {
  const apiKey = process.env.WATSONX_APIKEY?.trim();
  const projectId = process.env.WATSONX_PROJECT_ID?.trim();
  const modelId = process.env.WATSONX_MODEL_ID?.trim();
  if (!apiKey || !projectId || !modelId) {
    throw new IbmConfigError('Configure WATSONX_APIKEY, WATSONX_PROJECT_ID and WATSONX_MODEL_ID for this project.');
  }
  return { apiKey, projectId, modelId, baseUrl: serviceBaseUrl(process.env.WATSONX_URL, 'WATSONX_URL') };
}

interface WatsonxChatMessage { role: 'system' | 'user' | 'assistant'; content: string }

export async function watsonxChat(messages: WatsonxChatMessage[], systemPrompt?: string,
  beforeDispatch: BeforeDispatch = reserveProviderAttempt): Promise<string> {
  const { apiKey, baseUrl, modelId, projectId } = getWatsonxConfig();
  const iamWait = aiStepSignal(20_000); // one 5s quota check followed by the shared 15s token exchange
  const token = await waitForAiResult(getIbmIamToken(apiKey), iamWait);
  const body = JSON.stringify({
    model_id: modelId, project_id: projectId,
    messages: systemPrompt ? [{ role: 'system', content: systemPrompt }, ...messages] : messages,
    max_completion_tokens: 1024, temperature: 0.1,
  });
  beginAiReservation();
  await beforeDispatch();
  const data = await postIbmJson('IBM watsonx', baseUrl + '/ml/v1/text/chat?version=2024-05-31',
    { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' }, body, 30_000);
  const first = isRecord(data) && Array.isArray(data.choices) ? data.choices[0] : null;
  if (!isRecord(first) || !isRecord(first.message) || typeof first.message.content !== 'string' ||
      !first.message.content.trim() || first.finish_reason === 'length') {
    throw new IbmServiceError('IBM watsonx returned an incomplete answer.');
  }
  return first.message.content.trim();
}

function modelObject(text: string): Record<string, unknown> {
  // A single fenced object is acceptable. Reject leading prose, multiple objects and truncated output.
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n```$/i.exec(text);
  try {
    const parsed: unknown = JSON.parse(fenced ? fenced[1] : text);
    if (isRecord(parsed)) return parsed;
  } catch { /* Report malformed output without exposing the raw response. */ }
  throw new IbmServiceError('IBM watsonx returned a malformed answer.');
}

function compareText(value: string): string {
  return value.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(s => typeof s === 'string' && s.trim());
}

export async function summarizeWithWatsonx(text: string, beforeDispatch?: BeforeDispatch, includeSuggestions = false) {
  const system = 'Extract practiceTopics (lesson observations) and coachReminders (explicitly reported coach feedback) from the supplied badminton note. ' +
    'Every entry in these two arrays must quote the note verbatim in its original language. Use empty arrays where evidence is missing. ' +
    (includeSuggestions ? 'Return JSON with practiceTopics, coachReminders and aiSuggestions. aiSuggestions may contain up to three short optional practice ideas in the original language. Keep generated advice in aiSuggestions and never attribute it to the coach.' :
      'Return only {"practiceTopics":[...],"coachReminders":[...]}.');
  const result = modelObject(await watsonxChat([{ role: 'user', content: text }], system, beforeDispatch));
  const { practiceTopics, coachReminders, aiSuggestions } = result;
  const source = compareText(text);
  if (Object.keys(result).length !== (includeSuggestions ? 3 : 2) || !isTextList(practiceTopics) || !isTextList(coachReminders) ||
      ![...practiceTopics, ...coachReminders].every(item => source.includes(compareText(item)))) {
    throw new IbmServiceError('IBM watsonx returned an invalid or unsupported summary.');
  }
  const attribution = classifyFeedback(text, coachReminders);
  const summary = { practiceTopics: [...new Set([...practiceTopics.map(s => s.trim()), ...attribution.observations])], coachReminders: attribution.feedback };
  if (!includeSuggestions) return summary;
  if (!isTextList(aiSuggestions) || aiSuggestions.length > 3 || aiSuggestions.some(s => s.length > 500)) {
    throw new IbmServiceError('IBM watsonx returned invalid practice suggestions.');
  }
  return { ...summary, aiSuggestions: [...new Set(aiSuggestions.map(s => s.trim()))] };
}

export async function findRelatedConceptWithWatsonx(text: string,
  candidates: Array<{ id: string; passage: string; title: string }>, beforeDispatch?: BeforeDispatch,
): Promise<{ matched: boolean; cardId?: string }> {
  if (!candidates.length) return { matched: false };
  const prompt = 'Select a retrieved teaching card only if its passage directly matches the lesson topic. ' +
    'Return only {"cardId":"the matching ID"} or {"cardId":null}.';
  const result = modelObject(await watsonxChat([{ role: 'user', content: JSON.stringify({ lessonNote: text, candidates }) }],
    prompt, beforeDispatch));
  if (Object.keys(result).length === 1) {
    if (result.cardId === null) return { matched: false };
    if (typeof result.cardId === 'string' && candidates.some(card => card.id === result.cardId)) {
      return { matched: true, cardId: result.cardId };
    }
  }
  throw new IbmServiceError('IBM watsonx returned an invalid teaching card citation.');
}

export async function checkQuestionWithWatsonx(question: string, passage: string, sourceId: string,
  beforeDispatch?: BeforeDispatch): Promise<{ supported: boolean; answer?: string }> {
  const prompt = 'Determine if the supplied passage answers the entire question. If so return only ' +
    '{"supported":true,"sourceId":"the supplied ID","answer":"the complete passage copied verbatim"}. ' +
    'If any part is unanswered, return only {"supported":false}.';
  const result = modelObject(await watsonxChat([{ role: 'user', content: JSON.stringify({ question, passage, sourceId }) }],
    prompt, beforeDispatch));
  if (result.supported === false && Object.keys(result).length === 1) return { supported: false };
  if (result.supported !== true || Object.keys(result).length !== 3 || result.sourceId !== sourceId ||
      typeof result.answer !== 'string' || compareText(result.answer) !== compareText(passage)) {
    throw new IbmServiceError('IBM watsonx returned an unsupported source citation.');
  }
  return { supported: true, answer: passage };
}

export async function suggestQuestionWithWatsonx(text: string, topicTitle?: string, beforeDispatch?: BeforeDispatch) {
  const prompt = 'Return one short question the learner can ask their badminton coach about the supplied note. ' +
    'Use only the supplied context. Return just the question in English, including when the note is in another language.';
  const result = await watsonxChat([{ role: 'user', content: JSON.stringify({ lessonNote: text, topicTitle }) }],
    prompt, beforeDispatch);
  if (result.length > 500 || /[\r\n\p{Script=Han}]/u.test(result) || !result.endsWith('?')) {
    throw new IbmServiceError('IBM watsonx returned an invalid question.');
  }
  return result;
}

function noteContainsFocus(note: string, focus: string): boolean {
  const source = compareText(note);
  const candidate = compareText(focus);
  if (candidate === source) return true;
  return source.match(/[^.!?。！？]+[.!?。！？]+|[^.!?。！？]+$/gu)?.some(s => s.trim() === candidate) ?? false;
}

export async function generateBriefWithWatsonx(targetDate: string, excerpts: Array<{ id: string; text: string }>,
  beforeDispatch?: BeforeDispatch): Promise<{ focus: string; sourceNoteIds: string[] }> {
  if (!excerpts.length) return { focus: 'No supporting lesson notes yet.', sourceNoteIds: [] };
  const prompt = 'Select one complete practice cue from the supplied notes as a focus for the upcoming lesson. ' +
    'Copy one complete sentence, including its punctuation, or a complete short note verbatim. Return only ' +
    '{"focus":"exact note sentence","sourceNoteIds":["id"]}. Cite only notes that contain that exact sentence.';
  const result = modelObject(await watsonxChat([{ role: 'user', content: JSON.stringify({ targetDate, excerpts }) }],
    prompt, beforeDispatch));
  const { focus, sourceNoteIds } = result;
  const sources = new Map(excerpts.map(note => [note.id, note.text]));
  if (Object.keys(result).length !== 2 || typeof focus !== 'string' || !focus.trim() || !isTextList(sourceNoteIds) ||
      !sourceNoteIds.length || new Set(sourceNoteIds).size !== sourceNoteIds.length ||
      !sourceNoteIds.every(id => sources.has(id) && noteContainsFocus(sources.get(id)!, focus))) {
    throw new IbmServiceError('IBM watsonx returned an invalid or unsupported lesson focus.');
  }
  return { focus: focus.trim(), sourceNoteIds };
}
