import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { db } from '@/db';
import { bookings, customers, projects } from '@/db/schema';
import {
  ProjectServiceType,
  isProjectServiceType,
  isProjectStatus,
} from '@/lib/project-types';
import {
  ensureProjectForBooking,
  hydrateProject,
  updateProjectStatusDirect,
} from '@/lib/projects';
import { requireAuthUser } from '@/lib/route-auth';

export async function GET(request: NextRequest) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const searchParams = request.nextUrl.searchParams;
    const status = searchParams.get('status');
    const serviceType = searchParams.get('serviceType');
    const search = searchParams.get('search')?.trim();
    const bookingId = Number(searchParams.get('bookingId'));

    const conditions = [];

    if (status && isProjectStatus(status)) {
      conditions.push(eq(projects.status, status));
    }
    if (serviceType && isProjectServiceType(serviceType)) {
      conditions.push(eq(projects.serviceType, serviceType));
    }
    if (Number.isInteger(bookingId)) {
      conditions.push(eq(projects.bookingId, bookingId));
    }
    if (search) {
      const value = `%${search}%`;
      conditions.push(
        or(
          ilike(projects.projectCode, value),
          ilike(projects.title, value),
          ilike(projects.description, value)
        )
      );
    }

    const rows =
      conditions.length > 0
        ? await db
            .select({
              project: projects,
              booking: bookings,
              customer: customers,
            })
            .from(projects)
            .leftJoin(bookings, eq(projects.bookingId, bookings.id))
            .leftJoin(customers, eq(projects.customerId, customers.id))
            .where(and(...conditions))
            .orderBy(desc(projects.updatedAt))
        : await db
            .select({
              project: projects,
              booking: bookings,
              customer: customers,
            })
            .from(projects)
            .leftJoin(bookings, eq(projects.bookingId, bookings.id))
            .leftJoin(customers, eq(projects.customerId, customers.id))
            .orderBy(desc(projects.updatedAt));

    return NextResponse.json(rows);
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to load projects' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const body = await request.json();
    const bookingId = Number(body?.bookingId);
    const title = typeof body?.title === 'string' ? body.title : null;
    const serviceType = body?.serviceType;
    const requestedStatus = body?.status;

    if (!Number.isInteger(bookingId)) {
      return NextResponse.json({ error: 'bookingId is required' }, { status: 400 });
    }

    const explicitServiceType: ProjectServiceType | undefined = isProjectServiceType(serviceType)
      ? serviceType
      : undefined;

    const created = await ensureProjectForBooking({
      bookingId,
      actorUserId: authCheck.currentUser.id,
      explicitServiceType,
      titleOverride: title,
    });

    if (isProjectStatus(requestedStatus) && requestedStatus !== created.status) {
      await updateProjectStatusDirect({
        projectId: created.id,
        nextStatus: requestedStatus,
        actorUserId: authCheck.currentUser.id,
      });
    }

    const payload = await hydrateProject(created.id);
    return NextResponse.json(payload, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to create project' },
      { status: 500 }
    );
  }
}
