import { NextRequest, NextResponse, connection } from 'next/server';
import { authenticate } from '@/lib/auth/users';
import { SESSION_COOKIE, createSessionToken, sessionCookieOptions } from '@/lib/auth/session';

// Simple in-memory brute-force limit: 10 failed attempts per username per 15 min.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;
const failures = new Map<string, { count: number; first: number }>();

function isLocked(key: string): boolean {
  const f = failures.get(key);
  if (!f) return false;
  if (Date.now() - f.first > WINDOW_MS) {
    failures.delete(key);
    return false;
  }
  return f.count >= MAX_FAILURES;
}

function recordFailure(key: string) {
  const f = failures.get(key);
  if (!f || Date.now() - f.first > WINDOW_MS) failures.set(key, { count: 1, first: Date.now() });
  else f.count += 1;
}

export async function POST(request: NextRequest) {
  await connection();
  let body: { username?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!username || !password) {
    return NextResponse.json({ error: 'Enter your username and password.' }, { status: 400 });
  }

  const key = username.toLowerCase();
  if (isLocked(key)) {
    return NextResponse.json(
      { error: 'Too many failed attempts. Try again in 15 minutes.' },
      { status: 429 }
    );
  }

  try {
    const user = await authenticate(username, password);
    if (!user) {
      recordFailure(key);
      return NextResponse.json({ error: 'Wrong username or password.' }, { status: 401 });
    }
    failures.delete(key);

    const res = NextResponse.json({
      success: true,
      user: { username: user.username, displayName: user.display_name, role: user.role },
    });
    res.cookies.set(SESSION_COOKIE, createSessionToken(user.id, user.session_version), sessionCookieOptions());
    return res;
  } catch (err) {
    console.error('[auth:login]', err);
    return NextResponse.json({ error: 'Sign-in is unavailable right now.' }, { status: 500 });
  }
}
