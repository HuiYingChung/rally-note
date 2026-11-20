import { NextRequest, NextResponse } from 'next/server';
import { LEARNER_COOKIE, learnerScope } from './lib/learnerScope';

export function middleware(request: NextRequest) {
  if (learnerScope(request.headers.get('cookie'))) return NextResponse.next();

  // Set an opaque, host-only browser scope on the page request, before its first AI action.
  const id = crypto.randomUUID();
  request.cookies.set(LEARNER_COOKIE, id);
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.cookies.set(LEARNER_COOKIE, id, {
    httpOnly: true, sameSite: 'lax', secure: request.nextUrl.protocol === 'https:',
    path: '/', maxAge: 60 * 60 * 24 * 30,
  });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = { matcher: ['/((?!_next/|favicon.ico|robots.txt|sitemap.xml).*)'] };
