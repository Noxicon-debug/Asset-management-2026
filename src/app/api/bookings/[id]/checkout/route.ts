import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { bookings } from '@/db/schema';
import {
  consumeConsumables,
  getBookingComponents,
  hydrateBookings,
  logActivity,
  mapLegacyStatus,
  recalculateFinalStatusData,
  restoreBookingComponentsAvailability,
  shouldConsumeOnTransition,
  shouldReleaseOnTransition,
} from '@/lib/booking-ops';
import { ensureProjectForBooking, syncProjectFromBookingStatus } from '@/lib/projects';
import { requireAuthUser } from '@/lib/route-auth';

// Legacy wrapper: check-out => completed + completion handling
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
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    if (!booking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    const previousStatus = mapLegacyStatus(
      typeof booking.status === 'string' ? booking.status : 'draft'
    );
    const nextStatus = 'completed';

    if (previousStatus === 'completed') {
      const [payload] = await hydrateBookings([bookingId]);
      return NextResponse.json(payload);
    }

    if (previousStatus !== 'confirmed' && previousStatus !== 'in_progress') {
      return NextResponse.json(
        { error: `Cannot check out from status ${previousStatus}` },
        { status: 400 }
      );
    }

    await db.transaction(async (tx) => {
      const components = await getBookingComponents(tx, {
        targetType: booking.targetType as 'asset' | 'package',
        itemId: booking.itemId,
        packageId: booking.packageId,
      });

      if (shouldReleaseOnTransition(previousStatus, nextStatus)) {
        await restoreBookingComponentsAvailability(tx, components, {
          includeConsumables: false,
        });
      }
      if (shouldConsumeOnTransition(previousStatus, nextStatus)) {
        await consumeConsumables(tx, components);
      }

      await tx
        .update(bookings)
        .set({
          status: nextStatus,
          ...recalculateFinalStatusData(nextStatus),
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId));

      await logActivity(tx, {
        bookingId,
        actorUserId: authCheck.currentUser.id,
        eventType: 'booking.checkout',
        message: 'Booking checked out and completed',
      });
    });

    await ensureProjectForBooking({
      bookingId,
      actorUserId: authCheck.currentUser.id,
    });
    await syncProjectFromBookingStatus({
      bookingId,
      bookingStatus: 'completed',
      actorUserId: authCheck.currentUser.id,
    });

    const [payload] = await hydrateBookings([bookingId]);
    return NextResponse.json(payload);
  } catch (error) {
    console.error('POST /api/bookings/:id/checkout error:', error);
    return NextResponse.json({ error: 'Failed to check out booking' }, { status: 500 });
  }
}
