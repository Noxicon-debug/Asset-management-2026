import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { bookingActivity } from '@/db/schema';
import { requireAuthUser } from '@/lib/route-auth';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { id } = await params;
    const bookingId = Number(id);
    if (!Number.isInteger(bookingId)) {
      return NextResponse.json({ error: 'Invalid booking id' }, { status: 400 });
    }

    const activity = await db
      .select()
      .from(bookingActivity)
      .where(eq(bookingActivity.bookingId, bookingId));

    const sorted = activity.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    return NextResponse.json(sorted);
  } catch (error) {
    console.error('GET /api/bookings/:id/activity error:', error);
    return NextResponse.json({ error: 'Failed to fetch booking activity' }, { status: 500 });
  }
}
