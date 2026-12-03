// Core TypeScript types for RallyNote

import type { CardGuidance } from './card-guidance';

export type LessonStatus = 'scheduled' | 'completed' | 'cancelled';
export type NoteKind = 'regular' | 'cancelled';
export type QuestionStatus = 'open' | 'resolved';

export interface Lesson {
  id: string;
  date: string; // YYYY-MM-DD local
  time: string; // HH:mm local
  timezone: string;
  coach: string;
  location: string;
  planNotes?: string;
  status: LessonStatus;
  createdAt: number;
  updatedAt: number;
}

export interface LessonNote {
  id: string;
  /** Selected local date. Earlier linked notes derive this from their lesson. */
  date?: string;
  aiSuggestions?: string[];
  lessonId: string;
  kind: NoteKind;
  originalText: string;
  acceptedTranscript?: string;
  practiceTopics: string;
  coachReminders: string;
  topicIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface CoachQuestion {
  id: string;
  wording: string;
  answer?: string;
  status: QuestionStatus;
  listVisible: boolean;
  sourceNoteId?: string;
  targetLessonId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface NoteQuestionLink {
  noteId: string;
  questionId: string;
  wording: string; // snapshot at time of link
  tiedToNote?: true; // Explicitly saved to this note, including before an answer is available.
  answer?: string;
  /** Status when this question was archived with a cancelled lesson. Absent from older snapshots. */
  statusAtCancellation?: QuestionStatus;
  status: QuestionStatus; // last displayed status
}

export interface Cancellation {
  id: string;
  lessonId: string;
  cancelledAt: number;
  sessionDate: string; // YYYY-MM-DD
  sessionTime: string; // HH:mm
  reason?: string;
  archiveNoteId?: string;
}

/** Older IndexedDB cards predate the Phase 3 teaching metadata. */
export interface TeachingCard extends Partial<CardGuidance> {
  licenseUrl?: string;
  id: string;
  title: string;
  aliases: string[];
  passage: string;
  sourceAuthor: string;
  sourceTitle: string;
  sourceUrl: string;
  sourceSection: string;
  license: string;
  attribution: string;
  adaptationNote?: string;
  furtherReadingTitle?: string;
  furtherReadingUrl?: string;
  contentVersion: string;
  reviewDate: string;
}

export interface ChatMessage {
  role: 'tutor' | 'learner';
  content: string;
}

export interface TutorConversation {
  chatHistory?: ChatMessage[];
  chatRoundCount?: number;
  chatComposer?: string;
}

export interface WorkingState extends TutorConversation {
  id: string; // draft ID
  /** The tutor has already turned a conversation into this working note. */
  chatFinished?: boolean;
  step: 'pick-lesson' | 'capture' | 'transcript' | 'summary' | 'chat';
  chosenLessonId?: string;
  tieToLesson?: boolean;
  selectedDay?: string;
  newLesson?: { time: string; coach: string; location: string };
  aiSuggestions?: string[];
  includedSuggestions?: string[];
  originalText: string;
  acceptedTranscript?: string;
  editedPracticeTopics: string;
  editedCoachReminders: string;
  entryContext: string; // route to return to on discard
  currentQuestionDraft?: string;
  undoQuestionId?: string;
  undoQuestionPrevStatus?: QuestionStatus;
  undoQuestionPrevVisible?: boolean;
  /** Conversations parked while another lesson is selected for the same working note. */
  chatsByLesson?: Record<string, TutorConversation>;
}
