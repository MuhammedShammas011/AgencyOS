import type { NextRequest } from 'next/server';
import { requireUser } from '@/lib/auth/identity';
import { NextResponse, connection } from 'next/server';
import { testConnection } from '@/lib/db';

export async function GET(request: NextRequest) {
  const unauth = await requireUser(request);
  if (unauth) return unauth;
  await connection();
  const result = await testConnection();
  if (!result.connected) {
    return NextResponse.json(
      { status: 'error', ...result },
      { status: 500 }
    );
  }
  return NextResponse.json({ status: 'healthy', ...result });
}
