export function returnLabel(path: string): string {
  const pathname = path.split(/[?#]/)[0];
  if (pathname === '/calendar' || pathname === '/') return 'Back to Calendar';
  if (pathname === '/records/cancellations') return 'Back to Cancellation History';
  if (pathname === '/records') return 'Back to Lesson Records';
  if (/^\/lessons\/[^/]+\/brief$/.test(pathname)) return 'Back to Next Lesson Brief';
  if (/^\/lessons\/[^/]+$/.test(pathname)) return 'Back to Lesson Record';
  if (/^\/topics\/[^/]+$/.test(pathname)) return 'Back to Learning Topic';
  if (/^\/notes\/[^/]+\/concept$/.test(pathname)) return 'Back to Related Concept';
  if (pathname === '/notes/new') return 'Back to Create Lesson Note';
  if (/^\/notes\/[^/]+$/.test(pathname)) return 'Back to Lesson Note';
  if (pathname === '/questions/new') return 'Back to Coach Question';
  if (pathname === '/questions') return 'Back to Questions';
  return 'Back to Lesson Notes';
}
