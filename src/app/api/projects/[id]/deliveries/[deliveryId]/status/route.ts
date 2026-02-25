import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { projectActivity, projectDeliveries } from '@/db/schema';
import { isProjectDeliveryStatus } from '@/lib/project-types';
import { requireAuthUser } from '@/lib/route-auth';

const allowedTransitions: Record<string, string[]> = {
  sent: ['under_review', 'revision_requested', 'approved'],
  under_review: ['revision_requested', 'approved'],
  revision_requested: ['under_review', 'approved'],
  approved: ['approved'],
};

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; deliveryId: string }> }
) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const { id, deliveryId } = await params;
    const projectId = Number(id);
    const parsedDeliveryId = Number(deliveryId);
    if (!Number.isInteger(projectId) || !Number.isInteger(parsedDeliveryId)) {
      return NextResponse.json({ error: 'Invalid ids' }, { status: 400 });
    }

    const body = await request.json();
    const nextStatus = body?.clientStatus;
    if (!isProjectDeliveryStatus(nextStatus)) {
      return NextResponse.json({ error: 'Invalid clientStatus' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(projectDeliveries)
      .where(
        and(
          eq(projectDeliveries.id, parsedDeliveryId),
          eq(projectDeliveries.projectId, projectId)
        )
      )
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'Delivery not found' }, { status: 404 });
    }

    const currentStatus = existing.clientStatus;
    if (!allowedTransitions[currentStatus]?.includes(nextStatus)) {
      return NextResponse.json(
        { error: `Invalid delivery status transition: ${currentStatus} -> ${nextStatus}` },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(projectDeliveries)
      .set({
        clientStatus: nextStatus,
        approvedAt: nextStatus === 'approved' ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(projectDeliveries.id, parsedDeliveryId),
          eq(projectDeliveries.projectId, projectId)
        )
      )
      .returning();

    await db.insert(projectActivity).values({
      projectId,
      actorUserId: authCheck.currentUser.id,
      eventType: 'project.delivery_status_changed',
      message: `Delivery v${updated.deliveryVersion} status: ${currentStatus} -> ${nextStatus}`,
      payload: JSON.stringify({
        deliveryId: updated.id,
        currentStatus,
        nextStatus,
      }),
    });

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to update delivery status' },
      { status: 500 }
    );
  }
}
