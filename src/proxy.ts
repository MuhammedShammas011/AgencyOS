import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth/session';

/**
 * Requires a valid signed session for every page and API route.
 * This is the fast, cookie-only check; route handlers re-check the user in
 * the database (see src/lib/auth/identity.ts).
 */
const PUBLIC_PATHS = new Set(['/login', '/api/auth/login']);

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();

  const session = verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (session) return NextResponse.next();

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  }

  const loginUrl = new URL('/login', request.url);
  if (pathname !== '/') loginUrl.searchParams.set('next', pathname + search);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    // Everything except Next internals and static files in /public.
    '/((?!_next/static|_next/image|favicon\\.ico|icon\\.png|apple-icon\\.png|Branding/|.*\\.(?:png|jpg|jpeg|svg|ico|webp)$).*)',
  ],
};
