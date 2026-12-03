import Link from '@/components/AppNavigation';
import type { CalendarDay } from '@/lib/lesson-calendar';
import { effectiveLessonStatus, formatDisplayTime, toLocalTime } from '@/lib/clock';
import { withReturn } from '@/lib/navigation';
import { notePreview } from '@/lib/question-store';
import styles from './calendar.module.css';

export default function DateRecords({ day, dayUrl, at, previews }: {
  day?: CalendarDay; dayUrl: string; at: Date; previews: ReadonlyMap<string, string>;
}) {
  if (!day) return <p className="empty-state">No notes or lessons for this date</p>;
  return <>
    <section className={styles.recordSection} aria-labelledby="date-notes">
      <h2 className="section-title" id="date-notes">Note</h2>
      {!day.notes.length && <p>No notes for this date.</p>}
      {day.notes.slice().sort((a, b) => b.createdAt - a.createdAt).map(note => {
        const createdAt = new Date(note.createdAt);
        return <Link key={note.id} className="note-row" href={withReturn('/notes/' + encodeURIComponent(note.id), dayUrl)}>
          <h3 className="card-title"><time dateTime={createdAt.toISOString()}>{formatDisplayTime(toLocalTime(createdAt))}</time></h3>
          {note.practiceTopics && <p>{note.practiceTopics}</p>}
          <p>{notePreview(note, previews, 120)}</p>
        </Link>;
      })}
    </section>
    <section className={styles.recordSection} aria-labelledby="date-lessons">
      <h2 className="section-title" id="date-lessons">Lesson</h2>
      {!day.lessons.length && <p>No lessons for this date.</p>}
      {day.lessons.slice().sort((a, b) => a.time.localeCompare(b.time)).map(lesson =>
        <Link key={lesson.id} className="record-row" href={withReturn('/lessons/' + encodeURIComponent(lesson.id), dayUrl)}>
          <h3 className="card-title">{formatDisplayTime(lesson.time)} · {lesson.coach}</h3>
          <p className="meta">{lesson.location}</p>
          <span className="status-badge">{effectiveLessonStatus(lesson, at) === 'completed' ? 'Completed' : 'Scheduled'}</span>
        </Link>)}
    </section>
  </>;
}
