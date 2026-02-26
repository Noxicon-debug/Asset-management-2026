import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { bookingExternalLinks, bookings, customers } from '@/db/schema';
import {
  BookingLifecycleStatus,
  canTransitionBookingStatus,
  isValidBookingStatus,
} from '@/lib/booking-types';
import {
  assertComponentsAvailable,
  mapLegacyStatus,
  getBookingComponents,
  hydrateBookings,
  logActivity,
  recalculateFinalStatusData,
  restoreBookingComponentsAvailability,
  consumeConsumables,
  reserveBookingComponents,
  shouldConsumeOnTransition,
  shouldReleaseOnTransition,
  shouldReserveOnTransition,
} from '@/lib/booking-ops';
import { deleteProviderEvent, upsertProviderEvent } from '@/lib/booking-integrations';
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

// GET single booking (enriched)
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

    const [payload] = await hydrateBookings([bookingId]);
    if (!payload) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    return NextResponse.json(payload);
  } catch (error) {
    console.error('GET /api/bookings/:id error:', error);
    return NextResponse.json({ error: 'Failed to fetch booking' }, { status: 500 });
  }
}

// PUT update booking fields and/or lifecycle status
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
    const [existingBooking] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    if (!existingBooking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    const requestedStatus =
      body?.status === undefined ? null : parseRequestedStatus(body?.status);
    if (body?.status !== undefined && !requestedStatus) {
      return NextResponse.json({ error: 'Invalid status value' }, { status: 400 });
    }

    const previousStatus = parseStoredStatus(existingBooking.status);
    const nextStatus = requestedStatus || previousStatus;

    if (
      requestedStatus &&
      requestedStatus !== previousStatus &&
      !canTransitionBookingStatus(previousStatus, requestedStatus)
    ) {
      return NextResponse.json(
        { error: `Invalid status transition: ${previousStatus} -> ${requestedStatus}` },
        { status: 400 }
      );
    }

    const startDate =
      body?.startDate !== undefined ? new Date(body.startDate) : new Date(existingBooking.startDate);
    const endDate =
      body?.endDate !== undefined ? new Date(body.endDate) : new Date(existingBooking.endDate);
    if (!(Number.isFinite(startDate.getTime()) && Number.isFinite(endDate.getTime()) && endDate > startDate)) {
      return NextResponse.json({ error: 'Invalid booking date range' }, { status: 400 });
    }

    const notes =
      body?.notes === undefined
        ? existingBooking.notes
        : typeof body?.notes === 'string'
          ? body.notes.trim() || null
          : null;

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
          startDate,
          endDate,
          notes,
          status: nextStatus,
          ...recalculateFinalStatusData(nextStatus),
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId));

      await logActivity(tx, {
        bookingId,
        actorUserId: authCheck.currentUser.id,
        eventType: requestedStatus ? 'booking.status_changed' : 'booking.updated',
        message: requestedStatus
          ? `Booking status changed: ${previousStatus} -> ${nextStatus}`
          : 'Booking details updated',
        data: {
          previousStatus,
          nextStatus,
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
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

    // Sync external artifacts after commit.
    const [updatedBooking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    const [customer] = await db
      .select({ name: customers.name, email: customers.email })
      .from(customers)
      .where(eq(customers.id, updatedBooking.customerId))
      .limit(1);
    const externalLinks = await db
      .select()
      .from(bookingExternalLinks)
      .where(eq(bookingExternalLinks.bookingId, bookingId));

    if (customer && externalLinks.length > 0) {
      for (const link of externalLinks) {
        try {
          if (nextStatus === 'cancelled') {
            if (link.externalEventId) {
              await deleteProviderEvent(link.provider as 'google' | 'microsoft', link.externalEventId);
            }
            await db
              .update(bookingExternalLinks)
              .set({
                syncStatus: 'cancelled',
                lastError: null,
                lastSyncedAt: new Date(),
                updatedAt: new Date(),
              })
              .where(eq(bookingExternalLinks.id, link.id));
          } else {
            const providerResult = await upsertProviderEvent(
              link.provider as 'google' | 'microsoft',
              {
                title: `Booking #${bookingId} - ${customer.name}`,
                description: notes || '',
                startDate,
                endDate,
                attendees: [{ name: customer.name, email: customer.email }],
              },
              link.externalEventId
            );

            await db
              .update(bookingExternalLinks)
              .set({
                externalEventId: providerResult.eventId,
                joinUrl: providerResult.joinUrl,
                webUrl: providerResult.webUrl,
                syncStatus: 'synced',
                lastError: null,
                lastSyncedAt: new Date(),
                updatedAt: new Date(),
              })
              .where(eq(bookingExternalLinks.id, link.id));
          }
        } catch (error) {
          console.error(`Provider sync failed for booking ${bookingId} (${link.provider}):`, error);
          await db
            .update(bookingExternalLinks)
            .set({
              syncStatus: 'error',
              lastError: 'provider_sync_failed',
              updatedAt: new Date(),
            })
            .where(eq(bookingExternalLinks.id, link.id));
        }
      }
    }

    const [payload] = await hydrateBookings([bookingId]);
    return NextResponse.json(payload);
  } catch (error) {
    console.error('PUT /api/bookings/:id error:', error);
    return NextResponse.json(
      { error: 'Failed to update booking' },
      { status: 500 }
    );
  }
}

// DELETE booking
export async function DELETE(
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

    const [existingBooking] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    if (!existingBooking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    await db.transaction(async (tx) => {
      const existingStatus = parseStoredStatus(existingBooking.status);
      if (existingStatus === 'confirmed' || existingStatus === 'in_progress') {
        const components = await getBookingComponents(tx, {
          targetType: existingBooking.targetType as 'asset' | 'package',
          itemId: existingBooking.itemId,
          packageId: existingBooking.packageId,
        });
        await restoreBookingComponentsAvailability(tx, components);
      }

      await tx.delete(bookings).where(eq(bookings.id, bookingId));
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/bookings/:id error:', error);
    return NextResponse.json({ error: 'Failed to delete booking' }, { status: 500 });
  }
}
