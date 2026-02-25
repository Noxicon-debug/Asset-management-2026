import { NextRequest, NextResponse } from 'next/server';
import { asc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { projectActivity, projectDeliveries, projects } from '@/db/schema';
import { isProjectDeliveryStatus } from '@/lib/project-types';
import { requireAuthUser } from '@/lib/route-auth';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const { id } = await params;
    const projectId = Number(id);
    if (!Number.isInteger(projectId)) {
      return NextResponse.json({ error: 'Invalid project id' }, { status: 400 });
    }

    const deliveries = await db
      .select()
      .from(projectDeliveries)
      .where(eq(projectDeliveries.projectId, projectId))
      .orderBy(asc(projectDeliveries.deliveryVersion));

    return NextResponse.json(deliveries);
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to load deliveries' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const { id } = await params;
    const projectId = Number(id);
    if (!Number.isInteger(projectId)) {
      return NextResponse.json({ error: 'Invalid project id' }, { status: 400 });
    }

    const [project] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const body = await request.json();
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const deliveryPathOrLink =
      typeof body?.deliveryPathOrLink === 'string' ? body.deliveryPathOrLink.trim() : '';
    const notes =
      typeof body?.notes === 'string' && body.notes.trim() ? body.notes.trim() : null;
    const clientStatus = isProjectDeliveryStatus(body?.clientStatus)
      ? body.clientStatus
      : 'sent';

    if (!title || !deliveryPathOrLink) {
      return NextResponse.json(
        { error: 'title and deliveryPathOrLink are required' },
        { status: 400 }
      );
    }

    const [versionRow] = await db
      .select({
        value: sql<number>`coalesce(max(${projectDeliveries.deliveryVersion}), 0)`,
      })
      .from(projectDeliveries)
      .where(eq(projectDeliveries.projectId, projectId));

    const nextVersion = Number(versionRow?.value || 0) + 1;
    const now = new Date();

    const [created] = await db
      .insert(projectDeliveries)
      .values({
        projectId,
        deliveryVersion: nextVersion,
        title,
        deliveryPathOrLink,
        notes,
        sentAt: now,
        sentBy: authCheck.currentUser.id,
        clientStatus,
        approvedAt: clientStatus === 'approved' ? now : null,
      })
      .returning();

    await db.insert(projectActivity).values({
      projectId,
      actorUserId: authCheck.currentUser.id,
      eventType: 'project.delivery_created',
      message: `Delivery v${nextVersion} created`,
      payload: JSON.stringify({
        deliveryId: created.id,
        deliveryVersion: nextVersion,
        clientStatus,
      }),
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to create delivery' },
      { status: 500 }
    );
  }
}
