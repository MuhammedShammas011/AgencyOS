import 'server-only';
import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth/session';
import { getUserById, type AccessLevel, type AppUser } from '@/lib/auth/users';

export interface RequestIdentity {
  user: AppUser;
  access: AccessLevel;
  canEdit: boolean;
}

/**
 * Secure check: verifies the signed session cookie AND re-reads the user from
 * the database, so deactivated users and password resets take effect at once.
 */
export async function getRequestIdentity(request: NextRequest): Promise<RequestIdentity | null> {
  const payload = verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (!payload) return null;

  const user = await getUserById(payload.uid);
  if (!user || !user.is_active || user.session_version !== payload.sv) return null;

  return { user, access: user.role, canEdit: user.role === 'admin' };
}

/** Who is making the request, in the terms the meetings/notifications tables use. */
export interface Actor {
  /** profiles.id, e.g. 'user_nihal' (falls back to a per-account id) */
  profileId: string;
  name: string;
  isAdmin: boolean;
}

/** Signed-in user as an Actor, or null. Never trust ids sent in the request body. */
export async function getActor(request: NextRequest): Promise<Actor | null> {
  const identity = await getRequestIdentity(request);
  if (!identity) return null;
  return {
    profileId: identity.user.profile_id || `app_user_${identity.user.id}`,
    name: identity.user.display_name,
    isAdmin: identity.canEdit,
  };
}

const unauthorized = () =>
  NextResponse.json({ error: 'Please sign in.' }, { status: 401 });

/** Any signed-in user. Returns an error response, or null to proceed. */
export async function requireUser(request: NextRequest): Promise<NextResponse | null> {
  return (await getRequestIdentity(request)) ? null : unauthorized();
}

/** Admin only. Returns an error response, or null to proceed. */
export async function requireAdmin(request: NextRequest): Promise<NextResponse | null> {
  const identity = await getRequestIdentity(request);
  if (!identity) return unauthorized();
  if (identity.canEdit) return null;
  return NextResponse.json(
    { error: 'View-only access: only the admin can make changes.' },
    { status: 403 }
  );
}
