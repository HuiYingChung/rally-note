'use client';
import DeleteItemButton from '@/components/DeleteItemButton';
import { formatDisplayDate, formatDisplayTime } from '@/lib/clock';
import { deleteLesson } from '@/lib/delete-lesson';
import type { Lesson } from '@/lib/types';

interface Props {
  lesson: Lesson;
  onDeleted: () => void | Promise<void>;
}

export default function DeleteLessonButton({ lesson, onDeleted }: Props) {
  const description = `lesson on ${formatDisplayDate(lesson.date)} at ${formatDisplayTime(lesson.time)} with ${lesson.coach} at ${lesson.location}`;
  return <DeleteItemButton
    label={`Delete ${description}`} title="Delete this lesson?"
    confirmation={`This permanently deletes the ${description}.${lesson.status === 'cancelled' ? ' Its cancellation record will also be deleted.' : ''} Your notes and questions will be kept.`}
    onDelete={async () => {
      await deleteLesson(lesson.id);
      await onDeleted();
    }}
  />;
}
