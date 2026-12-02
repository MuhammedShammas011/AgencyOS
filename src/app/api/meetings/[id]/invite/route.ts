import { getActor } from '@/lib/auth/identity';
import { NextRequest, NextResponse } from 'next/server';
import { ensureMeetingsDatabaseTables } from '@/lib/db/init';
import { canManage, getMeeting, getParticipants, inviteToMeeting } from '@/lib/meetings/server';

/**
 * POST /api/meetings/[id]/invite
 * Body: { employee_ids: string[], employee_names: string[] }
 * The organizer or the admin can invite more people to a meeting.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const actor = await getActor(request);
  if (!actor) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  const { id } = await params;

  try {
    await ensureMeetingsDatabaseTables();
    const meeting = await getMeeting(id);
    if (!meeting) return NextResponse.json({ error: 'Meeting not found' }, { status: 404 });
    if (!canManage(actor, meeting)) {
      return NextResponse.json(
        { error: 'Only the organizer or the admin can invite people to this meeting.' },
        { status: 403 }
      );
    }
    if (meeting.status === 'ended' || meeting.status === 'cancelled') {
      return NextResponse.json({ error: 'This meeting is over.' }, { status: 409 });
    }

    const body = await request.json().catch(() => ({}));
    const ids: string[] = Array.isArray(body.employee_ids) ? body.employee_ids : [];
    const names: string[] = Array.isArray(body.employee_names) ? body.employee_names : [];

    await inviteToMeeting(
      meeting,
      actor.name,
      ids.map((eid, i) => ({ id: eid, name: names[i] || eid }))
    );

    return NextResponse.json({ participants: await getParticipants(id) });
  } catch (err) {
    console.error('[meetings/invite:POST]', err);
    return NextResponse.json({ error: 'Could not send the invitations.' }, { status: 500 });
  }
}
