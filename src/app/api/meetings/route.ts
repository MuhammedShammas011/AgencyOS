import { getActor } from '@/lib/auth/identity';
import { NextRequest, NextResponse, connection } from 'next/server';
import { query } from '@/lib/db';
import { ensureMeetingsDatabaseTables } from '@/lib/db/init';
import { randomBytes } from 'crypto';
import {
  closeStaleMeetings,
  getParticipants,
  inviteToMeeting,
  type MeetingRow,
} from '@/lib/meetings/server';

const unauthorized = () => NextResponse.json({ error: 'Please sign in.' }, { status: 401 });

/** Long random room name: public video rooms must not be guessable. */
function generateRoomId(): string {
  return `agencyos-${randomBytes(12).toString('hex')}`;
}

// ── GET /api/meetings ─────────────────────────────────────────────────────────
// Meetings the signed-in user organized or was invited to (the admin sees all).
export async function GET(request: NextRequest) {
  const actor = await getActor(request);
  if (!actor) return unauthorized();
  await connection();

  try {
    await ensureMeetingsDatabaseTables();
    await closeStaleMeetings();

    const result = await query<MeetingRow>(
      `SELECT DISTINCT m.*
         FROM meetings m
         LEFT JOIN meeting_participants mp ON mp.meeting_id = m.id
        WHERE $2::boolean OR m.organizer_id = $1 OR mp.employee_id = $1
        ORDER BY m.created_at DESC
        LIMIT 100`,
      [actor.profileId, actor.isAdmin]
    );

    const meetings = await Promise.all(
      result.rows.map(async (m) => ({ ...m, participants: await getParticipants(m.id) }))
    );

    return NextResponse.json({ meetings }, {
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
    });
  } catch (err) {
    console.error('[meetings:GET]', err);
    return NextResponse.json({ error: 'Could not load meetings' }, { status: 500 });
  }
}

// ── POST /api/meetings ────────────────────────────────────────────────────────
// Any signed-in team member can start or schedule a meeting; they become the organizer.
export async function POST(request: NextRequest) {
  const actor = await getActor(request);
  if (!actor) return unauthorized();

  try {
    await ensureMeetingsDatabaseTables();

    const body = await request.json().catch(() => ({}));
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const duration = Number(body.duration_minutes) || 60;
    const ids: string[] = Array.isArray(body.participant_ids) ? body.participant_ids : [];
    const names: string[] = Array.isArray(body.participant_names) ? body.participant_names : [];

    if (!title) {
      return NextResponse.json({ error: 'Please enter a meeting title.' }, { status: 400 });
    }
    if (duration < 5 || duration > 480) {
      return NextResponse.json({ error: 'Duration must be between 5 minutes and 8 hours.' }, { status: 400 });
    }

    let scheduledAt: string | null = null;
    if (body.scheduled_at) {
      const when = new Date(body.scheduled_at);
      if (Number.isNaN(when.getTime())) {
        return NextResponse.json({ error: 'Invalid date or time.' }, { status: 400 });
      }
      if (when.getTime() < Date.now() - 5 * 60 * 1000) {
        return NextResponse.json({ error: 'That time has already passed.' }, { status: 400 });
      }
      scheduledAt = when.toISOString();
    }

    // Instant meetings start live; scheduled ones wait for the first person to join.
    const status = scheduledAt ? 'scheduled' : 'live';
    const inserted = await query<MeetingRow>(
      `INSERT INTO meetings (title, description, room_id, organizer_id, organizer_name, scheduled_at, duration_minutes, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [title, description || null, generateRoomId(), actor.profileId, actor.name, scheduledAt, duration, status]
    );
    const meeting = inserted.rows[0];

    await query(
      `INSERT INTO meeting_participants (meeting_id, employee_id, employee_name, invitation_status)
       VALUES ($1, $2, $3, 'accepted')
       ON CONFLICT (meeting_id, employee_id) DO NOTHING`,
      [meeting.id, actor.profileId, actor.name]
    );

    await inviteToMeeting(
      meeting,
      actor.name,
      ids.map((id, i) => ({ id, name: names[i] || id }))
    );

    return NextResponse.json(
      { meeting: { ...meeting, participants: await getParticipants(meeting.id) } },
      { status: 201 }
    );
  } catch (err) {
    console.error('[meetings:POST]', err);
    return NextResponse.json({ error: 'Could not create the meeting. Try again.' }, { status: 500 });
  }
}
