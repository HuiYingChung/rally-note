'use client';

import { Analytics, type BeforeSendEvent } from '@vercel/analytics/next';

function redactJournalUrl(event: BeforeSendEvent): BeforeSendEvent {
  const url = new URL(event.url);
  const segments = url.pathname.split('/');
  const [, section, id] = segments;

  if (id && id !== 'new') {
    if (section === 'notes') segments[2] = '[noteId]';
    if (section === 'lessons') segments[2] = '[lessonId]';
    if (section === 'topics') segments[2] = '[topicId]';
  }

  // Query strings can contain draft IDs, lesson dates and nested return URLs.
  return { ...event, url: url.origin + segments.join('/') };
}

export default function WebAnalytics() {
  return <Analytics beforeSend={redactJournalUrl} />;
}
