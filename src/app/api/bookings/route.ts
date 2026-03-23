import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { appSettings, bookingExternalLinks, bookings, customers } from '@/db/schema';
import {
  BookingLifecycleStatus,
  isValidBookingTargetType,
  parseProviders,
} from '@/lib/booking-types';
import {
  assertComponentsAvailable,
  getBookingComponents,
  hydrateBookings,
  logActivity,
  mapLegacyStatus,
  reserveBookingComponents,
} from '@/lib/booking-ops';
import {
  providerConnectionAvailable,
  upsertProviderEvent,
} from '@/lib/booking-integrations';
import { ensureProjectForBooking } from '@/lib/projects';
import { requireAuthUser } from '@/lib/route-auth';

const SETTINGS_ID = 1;
export const dynamic = 'force-dynamic';

const getProviderSettings = async () => {
  const [settings] = await db
    .select({
      enableGoogleCalendar: appSettings.enableGoogleCalendar,
      enableMicrosoftTeams: appSettings.enableMicrosoftTeams,
    })
    .from(appSettings)
    .where(eq(appSettings.id, SETTINGS_ID))
    .limit(1);

  return {
    google: !!settings?.enableGoogleCalendar,
    microsoft: !!settings?.enableMicrosoftTeams,
  };
};

const validateTimeRange = (startDate: Date, endDate: Date) =>
  Number.isFinite(startDate.getTime()) &&
  Number.isFinite(endDate.getTime()) &&
  endDate > startDate;

// GET all bookings (enriched booking operations payload)
export async function GET(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const searchParams = request.nextUrl.searchParams;
    const statusFilter = searchParams.get('status');
    const customerIdFilter = searchParams.get('customerId');
    const targetTypeFilter = searchParams.get('targetType');

    const payload = await hydrateBookings();
    const filtered = payload.filter((entry) => {
      if (statusFilter && entry.booking.status !== statusFilter) return false;
      if (
        customerIdFilter &&
        Number.isInteger(Number(customerIdFilter)) &&
        entry.booking.customerId !== Number(customerIdFilter)
      ) {
        return false;
      }
      if (targetTypeFilter && entry.booking.targetType !== targetTypeFilter) return false;
      return true;
    });

    const sorted = filtered.sort(
      (a, b) => +new Date(b.booking.createdAt) - +new Date(a.booking.createdAt)
    );
    return NextResponse.json(sorted);
  } catch (error) {
    console.error('GET /api/bookings error:', error);
    return NextResponse.json({ error: 'Failed to fetch bookings' }, { status: 500 });
  }
}

// POST create new booking (asset/package + provider linking)
export async function POST(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const body = await request.json();
    const customerId = Number(body?.customerId);
    const targetType = body?.targetType;
    const itemId = body?.itemId !== undefined && body?.itemId !== null ? Number(body.itemId) : null;
    const packageId =
      body?.packageId !== undefined && body?.packageId !== null ? Number(body.packageId) : null;
    const startDate = new Date(body?.startDate);
    const endDate = new Date(body?.endDate);
    const notes = typeof body?.notes === 'string' ? body.notes.trim() || null : null;
    const requestedStatus = body?.status;
    const providers = parseProviders(body?.providers);

    if (!Number.isInteger(customerId)) {
      return NextResponse.json({ error: 'Valid customerId is required' }, { status: 400 });
    }
    if (!isValidBookingTargetType(targetType)) {
      return NextResponse.json({ error: 'targetType must be asset or package' }, { status: 400 });
    }
    if (!validateTimeRange(startDate, endDate)) {
      return NextResponse.json(
        { error: 'Invalid booking range: endDate must be after startDate' },
        { status: 400 }
      );
    }
    if (targetType === 'asset' && !Number.isInteger(itemId)) {
      return NextResponse.json({ error: 'itemId is required for asset bookings' }, { status: 400 });
    }
    if (targetType === 'package' && !Number.isInteger(packageId)) {
      return NextResponse.json(
        { error: 'packageId is required for package bookings' },
        { status: 400 }
      );
    }

    let status: BookingLifecycleStatus = 'confirmed';
    if (requestedStatus !== undefined) {
      if (typeof requestedStatus !== 'string') {
        return NextResponse.json(
          { error: 'status must be a string when provided' },
          { status: 400 }
        );
      }

      const rawStatus = requestedStatus.trim();
      if (!['draft', 'confirmed', 'pending'].includes(rawStatus)) {
        return NextResponse.json(
          { error: 'status must be draft or confirmed when creating a booking' },
          { status: 400 }
        );
      }

      const mapped = mapLegacyStatus(rawStatus);
      if (!(mapped === 'draft' || mapped === 'confirmed')) {
        return NextResponse.json(
          { error: 'status must be draft or confirmed when creating a booking' },
          { status: 400 }
        );
      }
      status = mapped;
    }

    const [customer] = await db
      .select({ id: customers.id, name: customers.name, email: customers.email })
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);

    if (!customer) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
    }

    const providerSettings = await getProviderSettings();
    for (const provider of providers) {
      if (provider === 'google' && !providerSettings.google) {
        return NextResponse.json(
          { error: 'Google Calendar integration is disabled by admin settings' },
          { status: 400 }
        );
      }
      if (provider === 'microsoft' && !providerSettings.microsoft) {
        return NextResponse.json(
          { error: 'Microsoft Teams integration is disabled by admin settings' },
          { status: 400 }
        );
      }
      if (!(await providerConnectionAvailable(provider))) {
        return NextResponse.json(
          { error: `${provider} provider connection is not configured` },
          { status: 400 }
        );
      }
    }

    const txResult = await db.transaction(async (tx) => {
      const components = await getBookingComponents(tx, {
        targetType,
        itemId,
        packageId,
      });

      await assertComponentsAvailable(tx, components);

      const [created] = await tx
        .insert(bookings)
        .values({
          customerId,
          itemId: targetType === 'asset' ? itemId : null,
          packageId: targetType === 'package' ? packageId : null,
          targetType,
          startDate,
          endDate,
          status,
          notes,
        })
        .returning();

      if (status === 'confirmed') {
        await reserveBookingComponents(tx, components);
      }

      if (providers.length > 0) {
        await tx.insert(bookingExternalLinks).values(
          providers.map((provider) => ({
            bookingId: created.id,
            provider,
            syncStatus: 'pending',
          }))
        );
      }

      await logActivity(tx, {
        bookingId: created.id,
        actorUserId: authCheck.currentUser.id,
        eventType: 'booking.created',
        message: `Booking created in ${status} state`,
        data: {
          targetType,
          itemId: targetType === 'asset' ? itemId : null,
          packageId: targetType === 'package' ? packageId : null,
          providers,
        },
      });

      return {
        createdId: created.id,
        providers,
      };
    });

    if (status === 'confirmed') {
      await ensureProjectForBooking({
        bookingId: txResult.createdId,
        actorUserId: authCheck.currentUser.id,
      });
    }

    // External provider link upsert is best-effort after transaction
    if (status === 'confirmed' && txResult.providers.length > 0) {
      for (const provider of txResult.providers) {
        try {
          const result = await upsertProviderEvent(provider, {
            title: `Booking #${txResult.createdId} - ${customer.name}`,
            description: notes || `Created by ${authCheck.currentUser.name}`,
            startDate,
            endDate,
            attendees: [
              {
                name: customer.name,
                email: customer.email,
              },
            ],
          });

          await db
            .update(bookingExternalLinks)
            .set({
              externalEventId: result.eventId,
              joinUrl: result.joinUrl,
              webUrl: result.webUrl,
              syncStatus: 'synced',
              lastSyncedAt: new Date(),
              lastError: null,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(bookingExternalLinks.bookingId, txResult.createdId),
                eq(bookingExternalLinks.provider, provider)
              )
            );
        } catch (error) {
          console.error(`Provider sync failed for booking ${txResult.createdId} (${provider}):`, error);
          await db
            .update(bookingExternalLinks)
            .set({
              syncStatus: 'error',
              lastError: 'provider_sync_failed',
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(bookingExternalLinks.bookingId, txResult.createdId),
                eq(bookingExternalLinks.provider, provider)
              )
            );
        }
      }
    }

    const [payload] = await hydrateBookings([txResult.createdId]);
    return NextResponse.json(payload, { status: 201 });
  } catch (error) {
    console.error('POST /api/bookings error:', error);
    return NextResponse.json(
      { error: 'Failed to create booking' },
      { status: 500 }
    );
  }
}
