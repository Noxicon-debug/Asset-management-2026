import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  appSettings,
  bookingExternalLinks,
  bookingParticipants,
  bookings,
  integrationSyncState,
  projectActivity,
  projects,
} from '@/db/schema';
import {
  BookingExternalProvider,
  parseProviders,
} from '@/lib/booking-types';
import {
  getBookingComponents,
  logActivity,
  restoreBookingComponentsAvailability,
} from '@/lib/booking-ops';
import {
  providerConnectionAvailable,
  pullProviderDeltas,
} from '@/lib/booking-integrations';
import { requireAuthUser } from '@/lib/route-auth';

const SETTINGS_ID = 1;
const DEFAULT_SYNC_WINDOW_MS = 5 * 60 * 1000;

const providerEnabled = (
  provider: BookingExternalProvider,
  settings: {
    enableGoogleCalendar: boolean;
    enableMicrosoftTeams: boolean;
  }
) => {
  if (provider === 'google') return settings.enableGoogleCalendar;
  return settings.enableMicrosoftTeams;
};

export async function POST(request: NextRequest) {
  try {
    const workerKey = request.headers.get('x-sync-worker-key');
    const isWorkerRequest =
      !!workerKey &&
      !!process.env.SYNC_WORKER_KEY &&
      workerKey === process.env.SYNC_WORKER_KEY;

    let actorUserId: string | null = null;
    if (!isWorkerRequest) {
      const authCheck = await requireAuthUser(request);
      if (!authCheck.ok) return authCheck.response;
      actorUserId = authCheck.currentUser.id;
    }

    const body = await request.json().catch(() => ({}));
    const requestedProviders = parseProviders(body?.providers);

    const [settings] = await db
      .select({
        enableGoogleCalendar: appSettings.enableGoogleCalendar,
        enableMicrosoftTeams: appSettings.enableMicrosoftTeams,
      })
      .from(appSettings)
      .where(eq(appSettings.id, SETTINGS_ID))
      .limit(1);

    const candidates: BookingExternalProvider[] =
      requestedProviders.length > 0 ? requestedProviders : ['google', 'microsoft'];

    if (requestedProviders.length > 0) {
      const providerErrors: string[] = [];
      for (const provider of requestedProviders) {
        const enabled = providerEnabled(provider, {
          enableGoogleCalendar: !!settings?.enableGoogleCalendar,
          enableMicrosoftTeams: !!settings?.enableMicrosoftTeams,
        });
        if (!enabled) {
          providerErrors.push(
            `${provider === 'google' ? 'Google Calendar' : 'Microsoft Teams'} is disabled`
          );
          continue;
        }
        if (!(await providerConnectionAvailable(provider))) {
          providerErrors.push(
            `${provider === 'google' ? 'Google Calendar' : 'Microsoft Teams'} connection is not configured`
          );
        }
      }

      if (providerErrors.length > 0) {
        return NextResponse.json(
          { error: providerErrors.join('; ') },
          { status: 400 }
        );
      }
    }

    const enabledProviders: BookingExternalProvider[] = [];
    for (const provider of candidates) {
      const enabled = providerEnabled(provider, {
        enableGoogleCalendar: !!settings?.enableGoogleCalendar,
        enableMicrosoftTeams: !!settings?.enableMicrosoftTeams,
      });
      if (!enabled) continue;
      if (!(await providerConnectionAvailable(provider))) continue;
      enabledProviders.push(provider);
    }

    const syncSummary: Array<{
      provider: BookingExternalProvider;
      processedEvents: number;
      updatedBookings: number;
      errors: string[];
    }> = [];

    for (const provider of enabledProviders) {
      const [state] = await db
        .select()
        .from(integrationSyncState)
        .where(eq(integrationSyncState.provider, provider))
        .limit(1);

      const since = state?.lastSyncedAt || new Date(Date.now() - DEFAULT_SYNC_WINDOW_MS);
      const result = await pullProviderDeltas(provider, state?.cursor || null, since);

      let updatedBookings = 0;
      const errors: string[] = [];

      for (const delta of result.deltas) {
        const [externalLink] = await db
          .select()
          .from(bookingExternalLinks)
          .where(
            and(
              eq(bookingExternalLinks.provider, provider),
              eq(bookingExternalLinks.externalEventId, delta.eventId)
            )
          )
          .limit(1);

        if (!externalLink) continue;

        try {
          await db.transaction(async (tx) => {
            const [booking] = await tx
              .select()
              .from(bookings)
              .where(eq(bookings.id, externalLink.bookingId))
              .limit(1);
            if (!booking) return;

            if (
              delta.cancelled &&
              booking.status !== 'completed' &&
              booking.status !== 'cancelled'
            ) {
              if (booking.status === 'confirmed' || booking.status === 'in_progress') {
                const components = await getBookingComponents(tx, {
                  targetType: booking.targetType as 'asset' | 'package',
                  itemId: booking.itemId,
                  packageId: booking.packageId,
                });
                await restoreBookingComponentsAvailability(tx, components);
              }

              await tx
                .update(bookings)
                .set({
                  status: 'cancelled',
                  updatedAt: new Date(),
                })
                .where(eq(bookings.id, booking.id));

              await logActivity(tx, {
                bookingId: booking.id,
                actorUserId,
                eventType: 'booking.synced_cancelled',
                message: `${provider} event cancelled externally; booking cancelled`,
                data: { provider, eventId: delta.eventId },
              });

              await tx
                .update(projects)
                .set({
                  status: 'cancelled',
                  currentStage: 'closure',
                  cancelledAt: new Date(),
                  updatedBy: actorUserId,
                  updatedAt: new Date(),
                })
                .where(
                  and(
                    eq(projects.bookingId, booking.id),
                    sql`${projects.status} <> 'completed'`
                  )
                );

              const [project] = await tx
                .select({ id: projects.id })
                .from(projects)
                .where(eq(projects.bookingId, booking.id))
                .limit(1);
              if (project) {
                await tx.insert(projectActivity).values({
                  projectId: project.id,
                  actorUserId,
                  eventType: 'project.synced_cancelled',
                  message: `${provider} cancelled external event; project cancelled`,
                  payload: JSON.stringify({ provider, eventId: delta.eventId }),
                });
              }
            } else if (delta.startDate && delta.endDate) {
              await tx
                .update(bookings)
                .set({
                  startDate: delta.startDate,
                  endDate: delta.endDate,
                  updatedAt: new Date(),
                })
                .where(eq(bookings.id, booking.id));

              await logActivity(tx, {
                bookingId: booking.id,
                actorUserId,
                eventType: 'booking.synced_datetime',
                message: `${provider} event time updated from provider`,
                data: {
                  provider,
                  eventId: delta.eventId,
                  startDate: delta.startDate.toISOString(),
                  endDate: delta.endDate.toISOString(),
                },
              });

              await tx
                .update(projects)
                .set({
                  startDate: delta.startDate,
                  dueDate: delta.endDate,
                  updatedBy: actorUserId,
                  updatedAt: new Date(),
                })
                .where(eq(projects.bookingId, booking.id));
            }

            if (delta.attendees.length > 0) {
              const existing = await tx
                .select()
                .from(bookingParticipants)
                .where(eq(bookingParticipants.bookingId, booking.id));

              const existingEmails = new Set(existing.map((participant) => participant.email.toLowerCase()));
              const incomingEmails = new Set(delta.attendees.map((attendee) => attendee.email.toLowerCase()));

              for (const attendee of delta.attendees) {
                if (existingEmails.has(attendee.email.toLowerCase())) continue;
                await tx.insert(bookingParticipants).values({
                  bookingId: booking.id,
                  name: attendee.name || attendee.email,
                  email: attendee.email.toLowerCase(),
                  role: 'external',
                  responseStatus: 'accepted',
                });
              }

              const removableIds = existing
                .filter(
                  (participant) =>
                    participant.role === 'external' &&
                    !incomingEmails.has(participant.email.toLowerCase())
                )
                .map((participant) => participant.id);

              if (removableIds.length > 0) {
                await tx
                  .delete(bookingParticipants)
                  .where(inArray(bookingParticipants.id, removableIds));
              }
            }

            await tx
              .update(bookingExternalLinks)
              .set({
                joinUrl: delta.joinUrl,
                webUrl: delta.webUrl,
                syncStatus: 'synced',
                lastSyncedAt: new Date(),
                lastError: null,
                updatedAt: new Date(),
              })
              .where(eq(bookingExternalLinks.id, externalLink.id));
          });
          updatedBookings += 1;
        } catch (error) {
          console.error(`Booking sync delta apply failed for provider ${provider}:`, error);
          errors.push('provider_sync_failed');
          await db
            .update(bookingExternalLinks)
            .set({
              syncStatus: 'error',
              lastError: 'provider_sync_failed',
              updatedAt: new Date(),
            })
            .where(eq(bookingExternalLinks.id, externalLink.id));
        }
      }

      if (state) {
        await db
          .update(integrationSyncState)
          .set({
            cursor: result.cursor,
            lastSyncedAt: result.syncedAt,
            updatedAt: new Date(),
          })
          .where(eq(integrationSyncState.id, state.id));
      } else {
        await db.insert(integrationSyncState).values({
          provider,
          cursor: result.cursor,
          lastSyncedAt: result.syncedAt,
        });
      }

      syncSummary.push({
        provider,
        processedEvents: result.deltas.length,
        updatedBookings,
        errors,
      });
    }

    return NextResponse.json({
      syncedProviders: enabledProviders,
      summary: syncSummary,
      syncedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('POST /api/bookings/sync error:', error);
    return NextResponse.json(
      { error: 'Failed to sync bookings' },
      { status: 500 }
    );
  }
}
