import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  appSettings,
  bookings,
  customers,
  financeExpenses,
  projectActivity,
  projectDeliveries,
  projectStageProgress,
  projects,
  projectTasks,
} from '@/db/schema';
import {
  BookingLifecycleStatus,
  canTransitionBookingStatus,
} from '@/lib/booking-types';
import {
  assertComponentsAvailable,
  consumeConsumables,
  getBookingComponents,
  logActivity,
  mapLegacyStatus,
  recalculateFinalStatusData,
  reserveBookingComponents,
  restoreBookingComponentsAvailability,
  shouldConsumeOnTransition,
  shouldReleaseOnTransition,
  shouldReserveOnTransition,
} from '@/lib/booking-ops';
import { ensureProjectNasTree, getNasRootPath } from '@/lib/nas-storage';
import {
  ProjectServiceType,
  ProjectStageKey,
  ProjectStageState,
  ProjectStatus,
  STAGE_DEFINITIONS,
  getServiceTemplate,
  inferServiceTypeFromNotes,
  isProjectStageState,
  isProjectStatus,
} from '@/lib/project-types';

const SETTINGS_ID = 1;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const statusToCurrentStage = (status: ProjectStatus): ProjectStageKey => {
  if (status === 'completed' || status === 'cancelled') return 'closure';
  if (status === 'pending') return 'booking_confirmed';
  return 'booking_confirmed';
};

export const mapBookingStatusToProjectStatus = (status: BookingLifecycleStatus): ProjectStatus => {
  if (status === 'completed') return 'completed';
  if (status === 'cancelled') return 'cancelled';
  if (status === 'confirmed' || status === 'in_progress') return 'pending';
  return 'yet_to_start';
};

export const mapProjectStatusToBookingStatus = (
  status: ProjectStatus
): BookingLifecycleStatus | null => {
  if (status === 'completed') return 'completed';
  if (status === 'cancelled') return 'cancelled';
  if (status === 'pending') return 'in_progress';
  return null;
};

export const buildProjectCode = (bookingId: number, seedDate?: Date | null) => {
  const year = (seedDate || new Date()).getUTCFullYear();
  const padded = String(bookingId).padStart(6, '0');
  return `PRJ-${year}-${padded}`;
};

export const getProjectSettings = async () => {
  const [settings] = await db
    .select({
      nasRootPath: appSettings.nasRootPath,
      enableProjectStorage: appSettings.enableProjectStorage,
      allowSmallFileUploads: appSettings.allowSmallFileUploads,
      smallUploadMaxMb: appSettings.smallUploadMaxMb,
    })
    .from(appSettings)
    .where(eq(appSettings.id, SETTINGS_ID))
    .limit(1);

  return {
    nasRootPath: getNasRootPath(settings?.nasRootPath || null),
    enableProjectStorage: settings?.enableProjectStorage ?? true,
    allowSmallFileUploads: settings?.allowSmallFileUploads ?? true,
    smallUploadMaxMb: Math.max(1, settings?.smallUploadMaxMb ?? 50),
  };
};

export const logProjectActivity = async (
  tx: Tx,
  payload: {
    projectId: number;
    actorUserId: string | null;
    eventType: string;
    message: string;
    data?: unknown;
  }
) => {
  await tx.insert(projectActivity).values({
    projectId: payload.projectId,
    actorUserId: payload.actorUserId,
    eventType: payload.eventType,
    message: payload.message,
    payload: payload.data ? JSON.stringify(payload.data) : null,
  });
};

const ensureWorkflowRows = async (
  tx: Tx,
  payload: {
    projectId: number;
    serviceType: ProjectServiceType;
    status: ProjectStatus;
    actorUserId: string | null;
  }
) => {
  const existingStages = await tx
    .select()
    .from(projectStageProgress)
    .where(eq(projectStageProgress.projectId, payload.projectId));

  for (const stage of STAGE_DEFINITIONS) {
    if (existingStages.some((entry) => entry.stageKey === stage.key)) continue;

    let state: ProjectStageState = 'pending';
    if (payload.status === 'completed') state = 'done';
    if (payload.status === 'cancelled') state = stage.order <= 1 ? 'done' : 'skipped';
    if (payload.status === 'pending' && stage.order === 1) state = 'in_progress';

    await tx.insert(projectStageProgress).values({
      projectId: payload.projectId,
      stageKey: stage.key,
      stageLabel: stage.label,
      stageOrder: stage.order,
      state,
      startedAt:
        payload.status === 'pending' && stage.order === 1 ? new Date() : null,
      completedAt:
        payload.status === 'completed' || (payload.status === 'cancelled' && stage.order <= 1)
          ? new Date()
          : null,
    });
  }

  const template = getServiceTemplate(payload.serviceType);
  const existingTasks = await tx
    .select()
    .from(projectTasks)
    .where(eq(projectTasks.projectId, payload.projectId));

  for (let index = 0; index < template.tasks.length; index += 1) {
    const task = template.tasks[index];
    const exists = existingTasks.some(
      (entry) => entry.stageKey === task.stageKey && entry.title === task.title
    );
    if (exists) continue;

    await tx.insert(projectTasks).values({
      projectId: payload.projectId,
      stageKey: task.stageKey,
      title: task.title,
      isRequired: task.isRequired ?? true,
      isDone: payload.status === 'completed',
      doneBy: payload.status === 'completed' ? payload.actorUserId : null,
      doneAt: payload.status === 'completed' ? new Date() : null,
      sortOrder: index + 1,
    });
  }
};

const ensureNasFoldersForProject = async (project: {
  projectCode: string;
  createdAt: Date;
}) => {
  const settings = await getProjectSettings();
  if (!settings.enableProjectStorage) return;
  await ensureProjectNasTree({
    rootPath: settings.nasRootPath,
    projectCode: project.projectCode,
    createdAt: project.createdAt,
  });
};

export const ensureProjectForBooking = async (payload: {
  bookingId: number;
  actorUserId: string | null;
  explicitServiceType?: ProjectServiceType;
  titleOverride?: string | null;
}) => {
  const result = await db.transaction(async (tx) => {
    const [existingProject] = await tx
      .select()
      .from(projects)
      .where(eq(projects.bookingId, payload.bookingId))
      .limit(1);
    if (existingProject) return existingProject;

    const [booking] = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, payload.bookingId))
      .limit(1);
    if (!booking) throw new Error('Booking not found');

    const [customer] = await tx
      .select({ name: customers.name })
      .from(customers)
      .where(eq(customers.id, booking.customerId))
      .limit(1);

    const bookingStatus = mapLegacyStatus(booking.status);
    const projectStatus = mapBookingStatusToProjectStatus(bookingStatus);
    const serviceType =
      payload.explicitServiceType || inferServiceTypeFromNotes(booking.notes);
    const projectCode = buildProjectCode(payload.bookingId, booking.startDate || booking.createdAt);

    const [created] = await tx
      .insert(projects)
      .values({
        projectCode,
        bookingId: booking.id,
        customerId: booking.customerId,
        serviceType,
        title:
          payload.titleOverride?.trim() ||
          `${customer?.name || 'Customer'} Project #${booking.id}`,
        description: booking.notes || null,
        status: projectStatus,
        currentStage: statusToCurrentStage(projectStatus),
        startDate: booking.startDate,
        dueDate: booking.endDate,
        completedAt:
          projectStatus === 'completed'
            ? booking.completedAt || booking.checkedOutAt || booking.updatedAt
            : null,
        cancelledAt: projectStatus === 'cancelled' ? booking.updatedAt : null,
        createdBy: payload.actorUserId,
        updatedBy: payload.actorUserId,
      })
      .returning();

    await ensureWorkflowRows(tx, {
      projectId: created.id,
      serviceType,
      status: projectStatus,
      actorUserId: payload.actorUserId,
    });

    await logProjectActivity(tx, {
      projectId: created.id,
      actorUserId: payload.actorUserId,
      eventType: 'project.created_from_booking',
      message: `Project auto-provisioned from booking #${booking.id}`,
      data: {
        bookingId: booking.id,
        serviceType,
      },
    });

    return created;
  });

  await ensureNasFoldersForProject({
    projectCode: result.projectCode,
    createdAt: result.createdAt,
  });

  return result;
};

export const ensureProjectWorkflowSeeded = async (
  projectId: number,
  actorUserId: string | null
) => {
  await db.transaction(async (tx) => {
    const [project] = await tx
      .select({
        id: projects.id,
        serviceType: projects.serviceType,
        status: projects.status,
      })
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!project) throw new Error('Project not found');

    await ensureWorkflowRows(tx, {
      projectId,
      serviceType: project.serviceType as ProjectServiceType,
      status: isProjectStatus(project.status) ? project.status : 'yet_to_start',
      actorUserId,
    });
  });
};

export const transitionBookingStatusWithStock = async (
  tx: Tx,
  payload: {
    bookingId: number;
    nextStatus: BookingLifecycleStatus;
    actorUserId: string | null;
    reasonMessage?: string;
  }
) => {
  const [booking] = await tx
    .select()
    .from(bookings)
    .where(eq(bookings.id, payload.bookingId))
    .limit(1);
  if (!booking) return;

  const previousStatus = mapLegacyStatus(booking.status);
  if (previousStatus === payload.nextStatus) return;
  if (!canTransitionBookingStatus(previousStatus, payload.nextStatus)) return;

  const components = await getBookingComponents(tx, {
    targetType: booking.targetType as 'asset' | 'package',
    itemId: booking.itemId,
    packageId: booking.packageId,
  });

  if (shouldReserveOnTransition(previousStatus, payload.nextStatus)) {
    await assertComponentsAvailable(tx, components);
    await reserveBookingComponents(tx, components);
  }
  if (shouldReleaseOnTransition(previousStatus, payload.nextStatus)) {
    await restoreBookingComponentsAvailability(tx, components, {
      includeConsumables: payload.nextStatus === 'cancelled',
    });
  }
  if (shouldConsumeOnTransition(previousStatus, payload.nextStatus)) {
    await consumeConsumables(tx, components);
  }

  await tx
    .update(bookings)
    .set({
      status: payload.nextStatus,
      ...recalculateFinalStatusData(payload.nextStatus),
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, payload.bookingId));

  await logActivity(tx, {
    bookingId: payload.bookingId,
    actorUserId: payload.actorUserId,
    eventType: 'booking.status_changed_from_project',
    message:
      payload.reasonMessage ||
      `Booking status changed by linked project flow: ${previousStatus} -> ${payload.nextStatus}`,
    data: {
      previousStatus,
      nextStatus: payload.nextStatus,
    },
  });
};

export const syncProjectFromBookingStatus = async (payload: {
  bookingId: number;
  bookingStatus: BookingLifecycleStatus;
  actorUserId: string | null;
}) => {
  return db.transaction(async (tx) => {
    const [project] = await tx
      .select()
      .from(projects)
      .where(eq(projects.bookingId, payload.bookingId))
      .limit(1);
    if (!project) return null;

    const nextProjectStatus = mapBookingStatusToProjectStatus(payload.bookingStatus);
    const currentProjectStatus = isProjectStatus(project.status)
      ? project.status
      : 'yet_to_start';

    if (currentProjectStatus === nextProjectStatus) return project;
    if (currentProjectStatus === 'completed' && nextProjectStatus === 'cancelled') return project;

    const updates: Record<string, unknown> = {
      status: nextProjectStatus,
      currentStage: statusToCurrentStage(nextProjectStatus),
      updatedBy: payload.actorUserId,
      updatedAt: new Date(),
    };
    if (nextProjectStatus === 'completed') updates.completedAt = new Date();
    if (nextProjectStatus === 'cancelled') updates.cancelledAt = new Date();

    const [updated] = await tx
      .update(projects)
      .set(updates)
      .where(eq(projects.id, project.id))
      .returning();

    await logProjectActivity(tx, {
      projectId: project.id,
      actorUserId: payload.actorUserId,
      eventType: 'project.synced_from_booking',
      message: `Project status synced from booking: ${currentProjectStatus} -> ${nextProjectStatus}`,
      data: {
        bookingId: payload.bookingId,
        bookingStatus: payload.bookingStatus,
      },
    });

    return updated;
  });
};

const getStageOrder = (stageKey: ProjectStageKey) =>
  STAGE_DEFINITIONS.find((stage) => stage.key === stageKey)?.order ?? 0;

export const updateProjectStage = async (payload: {
  projectId: number;
  stageKey: ProjectStageKey;
  nextState: ProjectStageState;
  actorUserId: string | null;
  isAdmin: boolean;
  notes?: string | null;
}) => {
  return db.transaction(async (tx) => {
    const [project] = await tx
      .select()
      .from(projects)
      .where(eq(projects.id, payload.projectId))
      .limit(1);
    if (!project) throw new Error('Project not found');

    const stageRows = await tx
      .select()
      .from(projectStageProgress)
      .where(eq(projectStageProgress.projectId, payload.projectId))
      .orderBy(asc(projectStageProgress.stageOrder));

    const targetStage = stageRows.find((row) => row.stageKey === payload.stageKey);
    if (!targetStage) throw new Error('Stage not found');

    const previousStage = stageRows.find(
      (row) => row.stageOrder === targetStage.stageOrder - 1
    );
    if (
      !payload.isAdmin &&
      previousStage &&
      !['done', 'skipped'].includes(previousStage.state) &&
      ['in_progress', 'done'].includes(payload.nextState)
    ) {
      throw new Error('Previous workflow stage must be completed first');
    }

    if (payload.nextState === 'done') {
      const [requiredTaskCounts] = await tx
        .select({
          totalRequired: sql<number>`count(*)`,
          doneRequired:
            sql<number>`count(*) filter (where ${projectTasks.isDone} = true)`,
        })
        .from(projectTasks)
        .where(
          and(
            eq(projectTasks.projectId, payload.projectId),
            eq(projectTasks.stageKey, payload.stageKey),
            eq(projectTasks.isRequired, true)
          )
        );

      if (
        Number(requiredTaskCounts?.totalRequired || 0) >
        Number(requiredTaskCounts?.doneRequired || 0)
      ) {
        throw new Error('Required tasks must be completed before marking stage as done');
      }

      if (payload.stageKey === 'final_delivery') {
        const [deliveryCount] = await tx
          .select({ count: sql<number>`count(*)` })
          .from(projectDeliveries)
          .where(eq(projectDeliveries.projectId, payload.projectId));
        if (Number(deliveryCount?.count || 0) === 0) {
          throw new Error('At least one delivery record is required before final delivery');
        }
      }
    }

    const now = new Date();
    const stageUpdates: Record<string, unknown> = {
      state: payload.nextState,
      updatedAt: now,
      notes: payload.notes ?? targetStage.notes,
    };
    if (payload.nextState === 'in_progress' && !targetStage.startedAt) {
      stageUpdates.startedAt = now;
    }
    if (payload.nextState === 'done' || payload.nextState === 'skipped') {
      stageUpdates.completedAt = now;
      if (!targetStage.startedAt) stageUpdates.startedAt = now;
    }

    await tx
      .update(projectStageProgress)
      .set(stageUpdates)
      .where(eq(projectStageProgress.id, targetStage.id));

    const projectUpdates: Record<string, unknown> = {
      currentStage: payload.stageKey,
      updatedBy: payload.actorUserId,
      updatedAt: now,
    };

    if (
      payload.stageKey === 'booking_confirmed' &&
      payload.nextState === 'in_progress' &&
      project.status === 'yet_to_start'
    ) {
      projectUpdates.status = 'pending';
    }

    if (payload.stageKey === 'closure' && payload.nextState === 'done') {
      projectUpdates.status = 'completed';
      projectUpdates.completedAt = now;
    }

    const [updatedProject] = await tx
      .update(projects)
      .set(projectUpdates)
      .where(eq(projects.id, payload.projectId))
      .returning();

    await logProjectActivity(tx, {
      projectId: payload.projectId,
      actorUserId: payload.actorUserId,
      eventType: 'project.stage_updated',
      message: `Stage ${payload.stageKey} moved to ${payload.nextState}`,
      data: {
        stageKey: payload.stageKey,
        nextState: payload.nextState,
        order: getStageOrder(payload.stageKey),
      },
    });

    const normalizedStatus = isProjectStatus(updatedProject.status)
      ? updatedProject.status
      : 'yet_to_start';
    const nextBookingStatus = mapProjectStatusToBookingStatus(normalizedStatus);

    if (nextBookingStatus && nextBookingStatus !== 'in_progress') {
      await transitionBookingStatusWithStock(tx, {
        bookingId: updatedProject.bookingId,
        nextStatus: nextBookingStatus,
        actorUserId: payload.actorUserId,
        reasonMessage: `Booking synchronized from project stage ${payload.stageKey}`,
      });
    }

    return updatedProject;
  });
};

export const updateProjectStatusDirect = async (payload: {
  projectId: number;
  nextStatus: ProjectStatus;
  actorUserId: string | null;
  reason?: string | null;
}) => {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(projects)
      .where(eq(projects.id, payload.projectId))
      .limit(1);
    if (!existing) throw new Error('Project not found');

    const currentStatus = isProjectStatus(existing.status) ? existing.status : 'yet_to_start';
    if (currentStatus === payload.nextStatus) return existing;
    if (currentStatus === 'completed' && payload.nextStatus !== 'completed') {
      throw new Error('Completed projects cannot be moved back to another status');
    }

    const updates: Record<string, unknown> = {
      status: payload.nextStatus,
      currentStage: statusToCurrentStage(payload.nextStatus),
      updatedBy: payload.actorUserId,
      updatedAt: new Date(),
    };
    if (payload.nextStatus === 'completed') updates.completedAt = new Date();
    if (payload.nextStatus === 'cancelled') updates.cancelledAt = new Date();

    const [updated] = await tx
      .update(projects)
      .set(updates)
      .where(eq(projects.id, payload.projectId))
      .returning();

    await logProjectActivity(tx, {
      projectId: payload.projectId,
      actorUserId: payload.actorUserId,
      eventType: 'project.status_changed',
      message: `Project status changed: ${currentStatus} -> ${payload.nextStatus}`,
      data: { reason: payload.reason || null },
    });

    const nextBookingStatus = mapProjectStatusToBookingStatus(payload.nextStatus);
    if (nextBookingStatus) {
      await transitionBookingStatusWithStock(tx, {
        bookingId: updated.bookingId,
        nextStatus: nextBookingStatus,
        actorUserId: payload.actorUserId,
        reasonMessage: `Booking synchronized from project status ${payload.nextStatus}`,
      });
    }

    return updated;
  });
};

export const hydrateProject = async (projectId: number) => {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project) return null;

  const [customer] = await db
    .select({
      id: customers.id,
      name: customers.name,
      email: customers.email,
      phone: customers.phone,
    })
    .from(customers)
    .where(eq(customers.id, project.customerId))
    .limit(1);

  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.id, project.bookingId))
    .limit(1);

  const [stages, tasks, deliveries, activity, financeSummary] = await Promise.all([
    db
      .select()
      .from(projectStageProgress)
      .where(eq(projectStageProgress.projectId, projectId))
      .orderBy(asc(projectStageProgress.stageOrder)),
    db
      .select()
      .from(projectTasks)
      .where(eq(projectTasks.projectId, projectId))
      .orderBy(asc(projectTasks.sortOrder)),
    db
      .select()
      .from(projectDeliveries)
      .where(eq(projectDeliveries.projectId, projectId))
      .orderBy(asc(projectDeliveries.deliveryVersion)),
    db
      .select()
      .from(projectActivity)
      .where(eq(projectActivity.projectId, projectId))
      .orderBy(sql`${projectActivity.createdAt} desc`),
    db
      .select({
        expenseCount: sql<number>`count(*)`,
        totalExpenseCents: sql<number>`coalesce(sum(case when lower(${financeExpenses.status}) <> 'cancelled' then ${financeExpenses.amountCents} else 0 end), 0)`,
      })
      .from(financeExpenses)
      .where(eq(financeExpenses.projectId, projectId))
      .then((rows) => rows[0] || { expenseCount: 0, totalExpenseCents: 0 }),
  ]);

  return {
    project,
    customer,
    booking,
    stages,
    tasks,
    deliveries,
    activity,
    finance: {
      expenseCount: Number(financeSummary?.expenseCount || 0),
      totalExpenseCents: Number(financeSummary?.totalExpenseCents || 0),
    },
  };
};

export const coerceProjectStatus = (value: unknown): ProjectStatus => {
  if (isProjectStatus(value)) return value;
  return 'yet_to_start';
};

export const coerceStageState = (value: unknown): ProjectStageState => {
  if (isProjectStageState(value)) return value;
  return 'pending';
};

export const createOrBackfillProjectsForBookings = async (actorUserId: string | null) => {
  const bookingRows = await db.select({ id: bookings.id }).from(bookings);
  for (const row of bookingRows) {
    await ensureProjectForBooking({
      bookingId: row.id,
      actorUserId,
    });
  }
};

export const resolveProjectsByBookingIds = async (bookingIds: number[]) => {
  if (bookingIds.length === 0) return new Map<number, typeof projects.$inferSelect>();
  const rows = await db
    .select()
    .from(projects)
    .where(inArray(projects.bookingId, bookingIds));
  const map = new Map<number, typeof projects.$inferSelect>();
  for (const row of rows) map.set(row.bookingId, row);
  return map;
};
