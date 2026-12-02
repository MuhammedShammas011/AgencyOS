import { NextRequest, NextResponse, connection } from 'next/server';
import { getRequestIdentity } from '@/lib/auth/identity';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** The signed-in user, in the shape the client store expects. */
export async function GET(request: NextRequest) {
  await connection();
  const identity = await getRequestIdentity(request);
  if (!identity) {
    return NextResponse.json({ error: 'Please sign in.' }, { status: 401, headers: NO_STORE });
  }
  const { user, access, canEdit } = identity;
  return NextResponse.json(
    {
      employeeName: user.display_name,
      identified: true,
      username: user.username,
      profileId: user.profile_id,
      roleTitle: user.title ?? undefined,
      department: user.department ?? undefined,
      access,
      canEdit,
    },
    { headers: NO_STORE }
  );
}
