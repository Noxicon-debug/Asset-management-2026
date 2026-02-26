import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { bookings, inventoryItems } from '@/db/schema';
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
} from '@/lib/booking-ops';
import { ensureProjectForBooking, syncProjectFromBookingStatus } from '@/lib/projects';

export type BookingScanAction = 'checkin' | 'checkout';

export type BookingScanCandidate = {
  bookingId: number;
  status: string;
  targetType: 'asset' | 'package';
  customerName: string;
  targetName: string;
  startDate: string;
  endDate: string;
  projectCode: string | null;
  matchType: 'asset' | 'package_component';
  componentName: string | null;
};

class BookingScanError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const allowedStatusesByAction: Record<BookingScanAction, string[]> = {
  checkin: ['draft', 'confirmed'],
  checkout: ['confirmed', 'in_progress'],
};

const nextStatusByAction: Record<BookingScanAction, 'in_progress' | 'completed'> = {
  checkin: 'in_progress',
  checkout: 'completed',
};

export const resolveBookingScanCandidates = async (payload: {
  barcode: string;
  action: BookingScanAction;
}) => {
  const barcode = payload.barcode.trim();
  if (!barcode) {
    throw new BookingScanError('barcode is required', 400);
  }

  const [scannedItem] = await db
    .select({
      id: inventoryItems.id,
      name: inventoryItems.name,
      barcode: inventoryItems.barcode,
      itemType: inventoryItems.itemType,
    })
    .from(inventoryItems)
    .where(eq(inventoryItems.barcode, barcode))
    .limit(1);

  if (!scannedItem) {
    throw new BookingScanError('No inventory item found for barcode', 404);
  }

  const hydrated = await hydrateBookings();
  const candidates: BookingScanCandidate[] = [];

  for (const entry of hydrated) {
    if (!allowedStatusesByAction[payload.action].includes(entry.booking.status)) {
      continue;
    }

    if (entry.booking.targetType === 'asset') {
      if (entry.booking.itemId !== scannedItem.id) continue;
      candidates.push({
        bookingId: entry.booking.id,
        status: entry.booking.status,
        targetType: 'asset',
        customerName: entry.customer?.name || 'Unknown customer',
        targetName: entry.target.type === 'asset' ? entry.target.item?.name || 'Asset' : 'Asset',
        startDate: entry.booking.startDate.toISOString(),
        endDate: entry.booking.endDate.toISOString(),
        projectCode: entry.project?.projectCode || null,
        matchType: 'asset',
        componentName: null,
      });
      continue;
    }

    const component = entry.target.type === 'package'
      ? entry.target.components.find((item) => item.itemId === scannedItem.id)
      : null;
    if (!component) continue;

    candidates.push({
      bookingId: entry.booking.id,
      status: entry.booking.status,
      targetType: 'package',
      customerName: entry.customer?.name || 'Unknown customer',
      targetName:
        entry.target.type === 'package' ? entry.target.package?.name || 'Package' : 'Package',
      startDate: entry.booking.startDate.toISOString(),
      endDate: entry.booking.endDate.toISOString(),
      projectCode: entry.project?.projectCode || null,
      matchType: 'package_component',
      componentName: component.itemName,
    });
  }

  candidates.sort((a, b) => +new Date(a.startDate) - +new Date(b.startDate));

  return {
    barcode,
    action: payload.action,
    scannedItem,
    candidates,
  };
};

export const applyBookingScanTransition = async (payload: {
  bookingId: number;
  action: BookingScanAction;
  actorUserId: string | null;
  barcode?: string | null;
}) => {
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.id, payload.bookingId))
    .limit(1);

  if (!booking) {
    throw new BookingScanError('Booking not found', 404);
  }

  const previousStatus = mapLegacyStatus(booking.status);
  const nextStatus = nextStatusByAction[payload.action];

  if (previousStatus === nextStatus) {
    const [existingPayload] = await hydrateBookings([booking.id]);
    return existingPayload || null;
  }

  if (!allowedStatusesByAction[payload.action].includes(previousStatus)) {
    throw new BookingScanError(
      `Cannot ${payload.action} booking from status ${previousStatus}`,
      400
    );
  }

  await db.transaction(async (tx) => {
    const components = await getBookingComponents(tx, {
      targetType: booking.targetType as 'asset' | 'package',
      itemId: booking.itemId,
      packageId: booking.packageId,
    });

    if (payload.action === 'checkin' && previousStatus === 'draft') {
      await assertComponentsAvailable(tx, components);
      await reserveBookingComponents(tx, components);
    }

    if (payload.action === 'checkout') {
      if (shouldReleaseOnTransition(previousStatus, nextStatus)) {
        await restoreBookingComponentsAvailability(tx, components, {
          includeConsumables: false,
        });
      }
      if (shouldConsumeOnTransition(previousStatus, nextStatus)) {
        await consumeConsumables(tx, components);
      }
    }

    await tx
      .update(bookings)
      .set({
        status: nextStatus,
        ...recalculateFinalStatusData(nextStatus),
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, booking.id));

    const barcodeSuffix = payload.barcode ? ` using barcode ${payload.barcode}` : '';
    await logActivity(tx, {
      bookingId: booking.id,
      actorUserId: payload.actorUserId,
      eventType: `booking.scan_${payload.action}`,
      message: `Booking ${payload.action}${barcodeSuffix}`,
      data: {
        previousStatus,
        nextStatus,
        barcode: payload.barcode || null,
      },
    });
  });

  await ensureProjectForBooking({
    bookingId: booking.id,
    actorUserId: payload.actorUserId,
  });
  await syncProjectFromBookingStatus({
    bookingId: booking.id,
    bookingStatus: nextStatus,
    actorUserId: payload.actorUserId,
  });

  const [updated] = await hydrateBookings([booking.id]);
  return updated || null;
};

export const isBookingScanError = (error: unknown): error is BookingScanError =>
  error instanceof BookingScanError;
