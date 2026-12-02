import { getActor } from '@/lib/auth/identity';
import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { ensureMeetingsDatabaseTables } from '@/lib/db/init';
import { canManage, getMeeting, isParticipant } from '@/lib/meetings/server';

/**
 * POST /api/meetings/[id]/join
 *
 * Gate before opening the video room: the organizer, invited participants and
 * the admin may join. Records the join and marks a scheduled meeting live.
 * The person is taken from the session, never from the request body.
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

    if (meeting.status === 'cancelled') {
      return NextResponse.json({ error: 'This meeting was cancelled.' }, { status: 403 });
    }
    if (meeting.status === 'ended') {
      return NextResponse.json({ error: 'This meeting has already ended.' }, { status: 403 });
    }

    const invited = await isParticipant(id, actor.profileId);
    if (!invited && !canManage(actor, meeting)) {
      return NextResponse.json(
        { error: 'You are not invited to this meeting. Ask the organizer to invite you.' },
        { status: 403 }
      );
    }

    await query(
      `INSERT INTO meeting_participants (meeting_id, employee_id, employee_name, invitation_status, joined_at)
       VALUES ($1, $2, $3, 'joined', now())
       ON CONFLICT (meeting_id, employee_id)
       DO UPDATE SET invitation_status = 'joined', joined_at = now(), left_at = NULL`,
      [id, actor.profileId, actor.name]
    );

    if (meeting.status === 'scheduled') {
      await query(`UPDATE meetings SET status = 'live', updated_at = now() WHERE id = $1`, [id]);
    }

    return NextResponse.json({
      room_id: meeting.room_id,
      jitsi_domain: process.env.NEXT_PUBLIC_JITSI_DOMAIN || 'meet.jit.si',
    });
  } catch (err) {
    console.error('[meetings/join:POST]', err);
    return NextResponse.json({ error: 'Could not join the meeting. Try again.' }, { status: 500 });
  }
}
