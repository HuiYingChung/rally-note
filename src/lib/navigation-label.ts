export function destinationLabel(path: string): string {
  const pathname = path.split(/[?#]/)[0];
  if (pathname === '/calendar' || pathname === '/') return 'Calendar';
  if (pathname === '/settings') return 'Settings';
  if (pathname === '/lessons/new') return 'Add a Lesson';
  if (/^\/lessons\/[^/]+\/reschedule$/.test(pathname)) return 'Reschedule Lesson';
  if (/^\/lessons\/[^/]+\/cancel$/.test(pathname)) return 'Record Cancellation';
  if (pathname === '/records/cancellations') return 'Cancellation History';
  if (pathname === '/records') return 'Lessons';
  if (/^\/lessons\/[^/]+\/brief$/.test(pathname)) return 'Next Lesson Brief';
  if (/^\/lessons\/[^/]+$/.test(pathname)) return 'Lesson Record';
  if (/^\/topics\/[^/]+$/.test(pathname)) return 'Learning Topic';
  if (/^\/notes\/[^/]+\/concept$/.test(pathname)) return 'Related Concept';
  if (pathname === '/notes/new') return 'Create a Note';
  if (/^\/notes\/[^/]+$/.test(pathname)) return 'Lesson Note';
  if (pathname === '/questions/new') return 'My Question';
  if (pathname === '/questions') return 'My Questions';
  return 'Notes';
}

export function returnLabel(path: string) {
  return 'Back to ' + destinationLabel(path);
}
