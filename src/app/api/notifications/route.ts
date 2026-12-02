import { getActor } from '@/lib/auth/identity';
import { NextRequest, NextResponse, connection } from 'next/server';
import { query } from '@/lib/db';
import { ensureMeetingsDatabaseTables } from '@/lib/db/init';

const unauthorized = () => NextResponse.json({ error: 'Please sign in.' }, { status: 401 });

// ── GET /api/notifications ───────────────────────────────────────────────────
// The signed-in user's own notifications.
export async function GET(request: NextRequest) {
  const actor = await getActor(request);
  if (!actor) return unauthorized();
  await connection();

  try {
    await ensureMeetingsDatabaseTables();
    const result = await query(
      `SELECT * FROM notifications
       WHERE recipient_profile_id = $1
       ORDER BY created_at DESC
       LIMIT 40`,
      [actor.profileId]
    );
    return NextResponse.json({ notifications: result.rows }, {
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
    });
  } catch (err) {
    console.error('[notifications:GET]', err);
    return NextResponse.json({ notifications: [] });
  }
}

// ── PATCH /api/notifications ──────────────────────────────────────────────────
// Mark one of your notifications (or all of them) as read.
export async function PATCH(request: NextRequest) {
  const actor = await getActor(request);
  if (!actor) return unauthorized();
  await connection();
  try {
    await ensureMeetingsDatabaseTables();
    const body = await request.json().catch(() => ({}));
    const { id, all } = body as { id?: string; all?: boolean };

    if (all) {
      await query(
        `UPDATE notifications SET is_read = true WHERE recipient_profile_id = $1`,
        [actor.profileId]
      );
    } else if (id) {
      await query(
        `UPDATE notifications SET is_read = true WHERE id = $1 AND recipient_profile_id = $2`,
        [id, actor.profileId]
      );
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[notifications:PATCH]', err);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}
