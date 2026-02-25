import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { projectActivity, projectDeliveries } from '@/db/schema';
import { requireAuthUser } from '@/lib/route-auth';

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
    const updates: Record<string, unknown> = {
      updatedAt: new Date(),
    };
    if (typeof body?.title === 'string' && body.title.trim()) {
      updates.title = body.title.trim();
    }
    if (typeof body?.deliveryPathOrLink === 'string' && body.deliveryPathOrLink.trim()) {
      updates.deliveryPathOrLink = body.deliveryPathOrLink.trim();
    }
    if (typeof body?.notes === 'string' || body?.notes === null) {
      updates.notes = typeof body.notes === 'string' ? body.notes.trim() : null;
    }

    const [updated] = await db
      .update(projectDeliveries)
      .set(updates)
      .where(
        and(
          eq(projectDeliveries.id, parsedDeliveryId),
          eq(projectDeliveries.projectId, projectId)
        )
      )
      .returning();
    if (!updated) {
      return NextResponse.json({ error: 'Delivery not found' }, { status: 404 });
    }

    await db.insert(projectActivity).values({
      projectId,
      actorUserId: authCheck.currentUser.id,
      eventType: 'project.delivery_updated',
      message: `Delivery v${updated.deliveryVersion} updated`,
      payload: JSON.stringify({ deliveryId: updated.id }),
    });

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to update delivery' },
      { status: 500 }
    );
  }
}
