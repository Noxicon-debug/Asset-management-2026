import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { bookingParticipants, bookings } from '@/db/schema';
import { logActivity } from '@/lib/booking-ops';
import { requireAuthUser } from '@/lib/route-auth';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

    const participants = await db
      .select()
      .from(bookingParticipants)
      .where(eq(bookingParticipants.bookingId, bookingId));
    return NextResponse.json(participants);
  } catch (error) {
    console.error('GET /api/bookings/:id/participants error:', error);
    return NextResponse.json({ error: 'Failed to fetch participants' }, { status: 500 });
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
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = typeof body?.role === 'string' && body.role.trim() ? body.role.trim() : 'attendee';

    if (!name || !EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: 'Valid name and email are required' },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select({ id: bookingParticipants.id })
      .from(bookingParticipants)
      .where(
        and(
          eq(bookingParticipants.bookingId, bookingId),
          eq(bookingParticipants.email, email)
        )
      )
      .limit(1);
    if (existing) {
      return NextResponse.json(
        { error: 'Participant already exists for this booking' },
        { status: 409 }
      );
    }

    const [participant] = await db
      .insert(bookingParticipants)
      .values({
        bookingId,
        name,
        email,
        role,
      })
      .returning();

    await db.transaction(async (tx) => {
      await logActivity(tx, {
        bookingId,
        actorUserId: authCheck.currentUser.id,
        eventType: 'booking.participant_added',
        message: `Added participant ${name} (${email})`,
      });
    });

    return NextResponse.json(participant, { status: 201 });
  } catch (error) {
    console.error('POST /api/bookings/:id/participants error:', error);
    return NextResponse.json({ error: 'Failed to add participant' }, { status: 500 });
  }
}
