import { eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  bookingActivity,
  bookingChecklistItems,
  bookingExternalLinks,
  bookingParticipants,
  bookings,
  customers,
  financeExpenses,
  inventoryItems,
  packageItems,
  packages,
  projects,
} from '@/db/schema';
import {
  BookingExternalProvider,
  BookingLifecycleStatus,
  BookingTargetType,
} from '@/lib/booking-types';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type BookingComponent = {
  itemId: number;
  itemType: string;
  quantity: number;
};

export const getBookingComponents = async (
  tx: Tx,
  payload: {
    targetType: BookingTargetType;
    itemId?: number | null;
    packageId?: number | null;
  }
): Promise<BookingComponent[]> => {
  if (payload.targetType === 'asset') {
    if (!payload.itemId) throw new Error('itemId is required for asset bookings');

    const [item] = await tx
      .select({
        itemId: inventoryItems.id,
        itemType: inventoryItems.itemType,
      })
      .from(inventoryItems)
      .where(eq(inventoryItems.id, payload.itemId))
      .limit(1);

    if (!item) throw new Error('Booking item not found');
    return [{ itemId: item.itemId, itemType: item.itemType, quantity: 1 }];
  }

  if (!payload.packageId) throw new Error('packageId is required for package bookings');
  const components = await tx
    .select({
      itemId: packageItems.inventoryItemId,
      itemType: inventoryItems.itemType,
      quantity: packageItems.quantity,
    })
    .from(packageItems)
    .innerJoin(inventoryItems, eq(packageItems.inventoryItemId, inventoryItems.id))
    .where(eq(packageItems.packageId, payload.packageId));

  if (components.length === 0) throw new Error('Package has no components');
  return components;
};

export const reserveBookingComponents = async (tx: Tx, components: BookingComponent[]) => {
  for (const component of components) {
    await tx
      .update(inventoryItems)
      .set({
        available: sql`${inventoryItems.available} - ${component.quantity}`,
        updatedAt: new Date(),
      })
      .where(eq(inventoryItems.id, component.itemId));
  }
};

export const assertComponentsAvailable = async (tx: Tx, components: BookingComponent[]) => {
  for (const component of components) {
    const [item] = await tx
      .select({
        id: inventoryItems.id,
        name: inventoryItems.name,
        available: inventoryItems.available,
        status: inventoryItems.status,
      })
      .from(inventoryItems)
      .where(eq(inventoryItems.id, component.itemId))
      .limit(1);

    if (!item) {
      throw new Error(`Inventory item ${component.itemId} not found`);
    }
    if (item.status !== 'available') {
      throw new Error(`${item.name} is ${item.status} and cannot be booked`);
    }
    if (item.available < component.quantity) {
      throw new Error(`Insufficient availability for ${item.name}`);
    }
  }
};

export const restoreBookingComponentsAvailability = async (
  tx: Tx,
  components: BookingComponent[],
  options?: { includeConsumables?: boolean }
) => {
  const includeConsumables = options?.includeConsumables ?? true;
  for (const component of components) {
    if (!includeConsumables && component.itemType === 'consumable') continue;
    await tx
      .update(inventoryItems)
      .set({
        available: sql`${inventoryItems.available} + ${component.quantity}`,
        updatedAt: new Date(),
      })
      .where(eq(inventoryItems.id, component.itemId));
  }
};

export const consumeConsumables = async (tx: Tx, components: BookingComponent[]) => {
  const consumables = components.filter((component) => component.itemType === 'consumable');
  for (const component of consumables) {
    await tx
      .update(inventoryItems)
      .set({
        quantity: sql`${inventoryItems.quantity} - ${component.quantity}`,
        updatedAt: new Date(),
      })
      .where(eq(inventoryItems.id, component.itemId));
  }
};

export const logActivity = async (
  tx: Tx,
  payload: {
    bookingId: number;
    actorUserId: string | null;
    eventType: string;
    message: string;
    data?: unknown;
  }
) => {
  await tx.insert(bookingActivity).values({
    bookingId: payload.bookingId,
    actorUserId: payload.actorUserId,
    eventType: payload.eventType,
    message: payload.message,
    payload: payload.data ? JSON.stringify(payload.data) : null,
  });
};

export const hydrateBookings = async (bookingIds?: number[]) => {
  const rows = bookingIds?.length
    ? await db
        .select({
          booking: bookings,
          customer: customers,
          item: inventoryItems,
          package: packages,
        })
        .from(bookings)
        .leftJoin(customers, eq(bookings.customerId, customers.id))
        .leftJoin(inventoryItems, eq(bookings.itemId, inventoryItems.id))
        .leftJoin(packages, eq(bookings.packageId, packages.id))
        .where(inArray(bookings.id, bookingIds))
    : await db
        .select({
          booking: bookings,
          customer: customers,
          item: inventoryItems,
          package: packages,
        })
        .from(bookings)
        .leftJoin(customers, eq(bookings.customerId, customers.id))
        .leftJoin(inventoryItems, eq(bookings.itemId, inventoryItems.id))
        .leftJoin(packages, eq(bookings.packageId, packages.id));

  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.booking.id);

  const packageIds = rows
    .map((row) => row.package?.id)
    .filter((value): value is number => typeof value === 'number');

  const [
    participantsRows,
    checklistRows,
    activityRows,
    externalRows,
    packageComponentRows,
    projectRows,
    financeRows,
  ] =
    await Promise.all([
      db.select().from(bookingParticipants).where(inArray(bookingParticipants.bookingId, ids)),
      db.select().from(bookingChecklistItems).where(inArray(bookingChecklistItems.bookingId, ids)),
      db
        .select()
        .from(bookingActivity)
        .where(inArray(bookingActivity.bookingId, ids)),
      db
        .select()
        .from(bookingExternalLinks)
        .where(inArray(bookingExternalLinks.bookingId, ids)),
      packageIds.length === 0
        ? Promise.resolve([])
        : db
            .select({
              packageId: packageItems.packageId,
              itemId: packageItems.inventoryItemId,
              quantity: packageItems.quantity,
              itemName: inventoryItems.name,
              itemType: inventoryItems.itemType,
            })
            .from(packageItems)
            .innerJoin(inventoryItems, eq(packageItems.inventoryItemId, inventoryItems.id))
            .where(inArray(packageItems.packageId, packageIds)),
      db
        .select({
          id: projects.id,
          bookingId: projects.bookingId,
          projectCode: projects.projectCode,
          title: projects.title,
          status: projects.status,
          currentStage: projects.currentStage,
        })
        .from(projects)
        .where(inArray(projects.bookingId, ids)),
      db
        .select({
          bookingId: financeExpenses.bookingId,
          expenseCount: sql<number>`count(*)`,
          totalExpenseCents: sql<number>`coalesce(sum(case when lower(${financeExpenses.status}) <> 'cancelled' then ${financeExpenses.amountCents} else 0 end), 0)`,
        })
        .from(financeExpenses)
        .where(inArray(financeExpenses.bookingId, ids))
        .groupBy(financeExpenses.bookingId),
    ]);

  const packageComponentsByPackageId = new Map<
    number,
    Array<{ itemId: number; quantity: number; itemName: string; itemType: string }>
  >();
  for (const component of packageComponentRows) {
    const list = packageComponentsByPackageId.get(component.packageId) || [];
    list.push({
      itemId: component.itemId,
      quantity: component.quantity,
      itemName: component.itemName,
      itemType: component.itemType,
    });
    packageComponentsByPackageId.set(component.packageId, list);
  }

  return rows.map((row) => {
    const participants = participantsRows.filter(
      (participant) => participant.bookingId === row.booking.id
    );
    const checklist = checklistRows.filter((entry) => entry.bookingId === row.booking.id);
    const activity = activityRows
      .filter((entry) => entry.bookingId === row.booking.id)
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    const externalLinks = externalRows.filter((entry) => entry.bookingId === row.booking.id);
    const project = projectRows.find((entry) => entry.bookingId === row.booking.id) || null;
    const finance = financeRows.find((entry) => entry.bookingId === row.booking.id) || null;

    return {
      booking: row.booking,
      customer: row.customer,
      item: row.item,
      package: row.package,
      project,
      finance: {
        expenseCount: Number(finance?.expenseCount || 0),
        totalExpenseCents: Number(finance?.totalExpenseCents || 0),
      },
      target:
        row.booking.targetType === 'package'
          ? {
              type: 'package',
              package: row.package,
              components: row.package
                ? packageComponentsByPackageId.get(row.package.id) || []
                : [],
            }
          : {
              type: 'asset',
              item: row.item,
            },
      participants,
      checklist: {
        items: checklist,
        total: checklist.length,
        completed: checklist.filter((entry) => entry.isCompleted).length,
      },
      externalLinks,
      activity,
      activitySummary: {
        total: activity.length,
        latest: activity[0] || null,
      },
    };
  });
};

export const recalculateFinalStatusData = (nextStatus: BookingLifecycleStatus) => {
  if (nextStatus === 'in_progress') {
    return {
      checkedInAt: new Date(),
      checkedOutAt: null,
      completedAt: null,
    };
  }
  if (nextStatus === 'completed') {
    const now = new Date();
    return {
      checkedOutAt: now,
      completedAt: now,
    };
  }
  if (nextStatus === 'cancelled') {
    return {
      completedAt: null,
    };
  }
  return {};
};

export const normalizeProviderLinks = (providers: BookingExternalProvider[]) =>
  providers.map((provider) => ({
    provider,
    externalEventId: null,
    joinUrl: null,
    webUrl: null,
    syncStatus: 'pending' as const,
    lastSyncedAt: null,
    lastError: null,
    updatedAt: new Date(),
  }));

export const activeStatuses = ['draft', 'confirmed', 'in_progress'];
export const statusForReservation = ['confirmed'];
export const statusRequiringHeldStock = ['confirmed', 'in_progress'];
export const statusReleasingStock = ['completed', 'cancelled'];
export const statusReservingStock = ['confirmed'];

export const shouldReserveOnTransition = (
  previousStatus: BookingLifecycleStatus,
  nextStatus: BookingLifecycleStatus
) =>
  !statusForReservation.includes(previousStatus) && statusForReservation.includes(nextStatus);

export const shouldReleaseOnTransition = (
  previousStatus: BookingLifecycleStatus,
  nextStatus: BookingLifecycleStatus
) =>
  statusRequiringHeldStock.includes(previousStatus) && statusReleasingStock.includes(nextStatus);

export const shouldConsumeOnTransition = (
  previousStatus: BookingLifecycleStatus,
  nextStatus: BookingLifecycleStatus
) => previousStatus !== 'completed' && nextStatus === 'completed';

export const mapLegacyStatus = (status: string): BookingLifecycleStatus => {
  if (status === 'draft') return 'draft';
  if (status === 'confirmed') return 'confirmed';
  if (status === 'in_progress') return 'in_progress';
  if (status === 'completed') return 'completed';
  if (status === 'cancelled') return 'cancelled';
  if (status === 'checked-in') return 'in_progress';
  if (status === 'checked-out') return 'completed';
  if (status === 'pending') return 'draft';
  return 'draft';
};
