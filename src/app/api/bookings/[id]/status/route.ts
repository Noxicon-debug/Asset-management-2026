import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { bookings } from '@/db/schema';
import {
  BookingLifecycleStatus,
  canTransitionBookingStatus,
  isValidBookingStatus,
} from '@/lib/booking-types';
import {
  assertComponentsAvailable,
  consumeConsumables,
  getBookingComponents,
  hydrateBookings,
  logActivity,
  mapLegacyStatus,
  recalculateFinalStatusData,
  reserveBookingComponents,
  restoreBookingComponentsAvailability,
  shouldConsumeOnTransition,
  shouldReleaseOnTransition,
  shouldReserveOnTransition,
} from '@/lib/booking-ops';
import {
  ensureProjectForBooking,
  syncProjectFromBookingStatus,
} from '@/lib/projects';
import { requireAuthUser } from '@/lib/route-auth';

const parseRequestedStatus = (input: unknown): BookingLifecycleStatus | null => {
  if (typeof input !== 'string') return null;
  const value = input.trim();
  if (isValidBookingStatus(value)) return value;
  if (value === 'checked-in' || value === 'checked-out' || value === 'pending') {
    return mapLegacyStatus(value);
  }
  return null;
};

const parseStoredStatus = (input: unknown): BookingLifecycleStatus => {
  if (typeof input !== 'string') return 'draft';
  return mapLegacyStatus(input);
};

export async function PUT(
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

    const body = await request.json();
    const nextStatus = parseRequestedStatus(body?.status);
    if (!nextStatus) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    const [existingBooking] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    if (!existingBooking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    const previousStatus = parseStoredStatus(existingBooking.status);
    if (previousStatus === nextStatus) {
      const [payload] = await hydrateBookings([bookingId]);
      return NextResponse.json(payload);
    }

    if (!canTransitionBookingStatus(previousStatus, nextStatus)) {
      return NextResponse.json(
        { error: `Invalid status transition: ${previousStatus} -> ${nextStatus}` },
        { status: 400 }
      );
    }

    await db.transaction(async (tx) => {
      const components = await getBookingComponents(tx, {
        targetType: existingBooking.targetType as 'asset' | 'package',
        itemId: existingBooking.itemId,
        packageId: existingBooking.packageId,
      });

      if (shouldReserveOnTransition(previousStatus, nextStatus)) {
        await assertComponentsAvailable(tx, components);
        await reserveBookingComponents(tx, components);
      }
      if (shouldReleaseOnTransition(previousStatus, nextStatus)) {
        await restoreBookingComponentsAvailability(tx, components, {
          includeConsumables: nextStatus === 'cancelled',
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
        eventType: 'booking.status_changed',
        message: `Booking status changed: ${previousStatus} -> ${nextStatus}`,
        data: { previousStatus, nextStatus },
      });
    });

    if (nextStatus !== 'draft') {
      await ensureProjectForBooking({
        bookingId,
        actorUserId: authCheck.currentUser.id,
      });
    }
    await syncProjectFromBookingStatus({
      bookingId,
      bookingStatus: nextStatus,
      actorUserId: authCheck.currentUser.id,
    });

    const [payload] = await hydrateBookings([bookingId]);
    return NextResponse.json(payload);
  } catch (error) {
    console.error('PUT /api/bookings/:id/status error:', error);
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to update booking status' },
      { status: 500 }
    );
  }
}
