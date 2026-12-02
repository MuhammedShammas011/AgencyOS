import 'server-only';
import { query } from '@/lib/db';
import type { Actor } from '@/lib/auth/identity';

export interface MeetingRow {
  id: string;
  title: string;
  description: string | null;
  room_id: string;
  organizer_id: string;
  organizer_name: string;
  scheduled_at: string | null;
  duration_minutes: number;
  status: 'scheduled' | 'live' | 'ended' | 'cancelled';
  ended_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Only the organizer or the admin may cancel, end or invite to a meeting. */
export function canManage(actor: Actor, meeting: Pick<MeetingRow, 'organizer_id'>): boolean {
  return actor.isAdmin || meeting.organizer_id === actor.profileId;
}

/**
 * Live meetings nobody ended (e.g. the organizer just closed the tab) are
 * closed once they are an hour past their planned length.
 */
export async function closeStaleMeetings(): Promise<void> {
  await query(
    `UPDATE meetings
        SET status = 'ended', ended_at = now(), updated_at = now()
      WHERE status = 'live'
        AND COALESCE(scheduled_at, created_at)
            + make_interval(mins => duration_minutes + 60) < now()`
  );
}

export async function getMeeting(id: string): Promise<MeetingRow | null> {
  const res = await query<MeetingRow>(`SELECT * FROM meetings WHERE id = $1`, [id]);
  return res.rows[0] ?? null;
}

export async function getParticipants(meetingId: string) {
  const res = await query(
    `SELECT * FROM meeting_participants WHERE meeting_id = $1 ORDER BY created_at`,
    [meetingId]
  );
  return res.rows;
}

export async function isParticipant(meetingId: string, profileId: string): Promise<boolean> {
  const res = await query(
    `SELECT 1 FROM meeting_participants WHERE meeting_id = $1 AND employee_id = $2`,
    [meetingId, profileId]
  );
  return res.rows.length > 0;
}

/** Add people to a meeting (skipping the organizer and duplicates) and notify them. */
export async function inviteToMeeting(
  meeting: Pick<MeetingRow, 'id' | 'title' | 'status' | 'scheduled_at' | 'organizer_id'>,
  inviterName: string,
  people: { id: string; name: string }[]
): Promise<void> {
  for (const person of people) {
    if (!person.id || person.id === meeting.organizer_id) continue;
    const inserted = await query(
      `INSERT INTO meeting_participants (meeting_id, employee_id, employee_name, invitation_status)
       VALUES ($1, $2, $3, 'invited')
       ON CONFLICT (meeting_id, employee_id) DO NOTHING
       RETURNING id`,
      [meeting.id, person.id, person.name || person.id]
    );
    if (inserted.rows.length === 0) continue; // already invited

    const isLive = meeting.status === 'live';
    const when = meeting.scheduled_at
      ? new Date(meeting.scheduled_at).toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          dateStyle: 'medium',
          timeStyle: 'short',
        })
      : null;
    const title = isLive ? `Live meeting: ${meeting.title}` : `Meeting invitation: ${meeting.title}`;
    const message = isLive
      ? `${inviterName} started "${meeting.title}". Join now.`
      : `${inviterName} invited you to "${meeting.title}"${when ? ` on ${when} IST` : ''}.`;

    try {
      await query(
        `INSERT INTO notifications (recipient_profile_id, title, message, type, urgency, link_url)
         VALUES ($1, $2, $3, 'meeting_invitation', 'high', $4)`,
        [person.id, title, message, `/meetings/${meeting.id}`]
      );
    } catch (err) {
      console.warn('[meetings:notify_failed]', err);
    }
  }
}
