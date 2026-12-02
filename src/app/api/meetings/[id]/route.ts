import { getActor } from '@/lib/auth/identity';
import { NextRequest, NextResponse, connection } from 'next/server';
import { query } from '@/lib/db';
import { ensureMeetingsDatabaseTables } from '@/lib/db/init';
import {
  canManage,
  closeStaleMeetings,
  getMeeting,
  getParticipants,
  isParticipant,
} from '@/lib/meetings/server';

type Params = { params: Promise<{ id: string }> };

const unauthorized = () => NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
const notFound = () => NextResponse.json({ error: 'Meeting not found' }, { status: 404 });
const forbidden = (msg: string) => NextResponse.json({ error: msg }, { status: 403 });

// ── GET /api/meetings/[id] ────────────────────────────────────────────────────
export async function GET(request: NextRequest, { params }: Params) {
  const actor = await getActor(request);
  if (!actor) return unauthorized();
  await connection();
  const { id } = await params;
  try {
    await ensureMeetingsDatabaseTables();
    await closeStaleMeetings();
    const meeting = await getMeeting(id);
    if (!meeting) return notFound();
    if (!canManage(actor, meeting) && !(await isParticipant(id, actor.profileId))) {
      return forbidden('You are not invited to this meeting.');
    }
    return NextResponse.json(
      { meeting: { ...meeting, participants: await getParticipants(id) } },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (err) {
    console.error('[meetings/[id]:GET]', err);
    return NextResponse.json({ error: 'Could not load the meeting' }, { status: 500 });
  }
}

// ── PATCH /api/meetings/[id] ──────────────────────────────────────────────────
// { action: 'end' }   organizer or admin ends the meeting for everyone
// { action: 'leave' } any participant records that they left
export async function PATCH(request: NextRequest, { params }: Params) {
  const actor = await getActor(request);
  if (!actor) return unauthorized();
  const { id } = await params;
  try {
    await ensureMeetingsDatabaseTables();
    const meeting = await getMeeting(id);
    if (!meeting) return notFound();

    const body = await request.json().catch(() => ({}));
    // Older clients send { status: 'ended' }.
    const action = body.action ?? (body.status === 'ended' ? 'end' : undefined);

    if (action === 'end') {
      if (!canManage(actor, meeting)) {
        return forbidden('Only the organizer or the admin can end this meeting.');
      }
      if (meeting.status === 'live' || meeting.status === 'scheduled') {
        await query(
          `UPDATE meetings SET status = 'ended', ended_at = now(), updated_at = now() WHERE id = $1`,
          [id]
        );
        await query(
          `UPDATE meeting_participants SET invitation_status = 'left', left_at = now()
            WHERE meeting_id = $1 AND invitation_status = 'joined'`,
          [id]
        );
      }
    } else if (action === 'leave') {
      await query(
        `UPDATE meeting_participants SET invitation_status = 'left', left_at = now()
          WHERE meeting_id = $1 AND employee_id = $2 AND invitation_status = 'joined'`,
        [id, actor.profileId]
      );
    } else {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }

    const updated = await getMeeting(id);
    return NextResponse.json({ meeting: { ...updated, participants: await getParticipants(id) } });
  } catch (err) {
    console.error('[meetings/[id]:PATCH]', err);
    return NextResponse.json({ error: 'Could not update the meeting' }, { status: 500 });
  }
}

// ── DELETE /api/meetings/[id] ─────────────────────────────────────────────────
// Cancel a meeting (organizer or admin). Kept as a record with status 'cancelled'.
export async function DELETE(request: NextRequest, { params }: Params) {
  const actor = await getActor(request);
  if (!actor) return unauthorized();
  const { id } = await params;
  try {
    await ensureMeetingsDatabaseTables();
    const meeting = await getMeeting(id);
    if (!meeting) return notFound();
    if (!canManage(actor, meeting)) {
      return forbidden('Only the organizer or the admin can cancel this meeting.');
    }
    if (meeting.status === 'ended') {
      return NextResponse.json({ error: 'This meeting has already ended.' }, { status: 409 });
    }
    await query(`UPDATE meetings SET status = 'cancelled', updated_at = now() WHERE id = $1`, [id]);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[meetings/[id]:DELETE]', err);
    return NextResponse.json({ error: 'Could not cancel the meeting' }, { status: 500 });
  }
}
