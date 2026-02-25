import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { bookingChecklistItems, bookings } from '@/db/schema';
import { logActivity } from '@/lib/booking-ops';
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

    const checklist = await db
      .select()
      .from(bookingChecklistItems)
      .where(eq(bookingChecklistItems.bookingId, bookingId));
    return NextResponse.json(checklist);
  } catch (error) {
    console.error('GET /api/bookings/:id/checklist error:', error);
    return NextResponse.json({ error: 'Failed to fetch checklist' }, { status: 500 });
  }
}

export async function POST(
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

    const [booking] = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    if (!booking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    const body = await request.json();
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    if (!title) {
      return NextResponse.json({ error: 'Checklist title is required' }, { status: 400 });
    }

    const [item] = await db
      .insert(bookingChecklistItems)
      .values({
        bookingId,
        title,
      })
      .returning();

    await db.transaction(async (tx) => {
      await logActivity(tx, {
        bookingId,
        actorUserId: authCheck.currentUser.id,
        eventType: 'booking.checklist_item_added',
        message: `Added checklist item: ${title}`,
      });
    });

    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    console.error('POST /api/bookings/:id/checklist error:', error);
    return NextResponse.json({ error: 'Failed to add checklist item' }, { status: 500 });
  }
}
