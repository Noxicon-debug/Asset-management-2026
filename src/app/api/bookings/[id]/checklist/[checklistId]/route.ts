import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { bookingChecklistItems } from '@/db/schema';
import { logActivity } from '@/lib/booking-ops';
import { requireAuthUser } from '@/lib/route-auth';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; checklistId: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { id, checklistId } = await params;
    const bookingId = Number(id);
    const checklistItemId = Number(checklistId);
    if (!Number.isInteger(bookingId) || !Number.isInteger(checklistItemId)) {
      return NextResponse.json({ error: 'Invalid booking/checklist id' }, { status: 400 });
    }

    const body = await request.json();
    const title = typeof body?.title === 'string' ? body.title.trim() : undefined;
    const isCompleted = typeof body?.isCompleted === 'boolean' ? body.isCompleted : undefined;

    const updates: Record<string, unknown> = {};
    if (title !== undefined) {
      if (!title) {
        return NextResponse.json({ error: 'Checklist title cannot be empty' }, { status: 400 });
      }
      updates.title = title;
    }
    if (isCompleted !== undefined) {
      updates.isCompleted = isCompleted;
      updates.completedAt = isCompleted ? new Date() : null;
      updates.completedBy = isCompleted ? authCheck.currentUser.id : null;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'No updates provided' }, { status: 400 });
    }

    const [updated] = await db
      .update(bookingChecklistItems)
      .set(updates)
      .where(
        and(
          eq(bookingChecklistItems.id, checklistItemId),
          eq(bookingChecklistItems.bookingId, bookingId)
        )
      )
      .returning();

    if (!updated) {
      return NextResponse.json({ error: 'Checklist item not found' }, { status: 404 });
    }

    await db.transaction(async (tx) => {
      if (typeof isCompleted === 'boolean') {
        await logActivity(tx, {
          bookingId,
          actorUserId: authCheck.currentUser.id,
          eventType: 'booking.checklist_item_toggled',
          message: `${isCompleted ? 'Completed' : 'Reopened'} checklist item: ${updated.title}`,
        });
      } else if (title !== undefined) {
        await logActivity(tx, {
          bookingId,
          actorUserId: authCheck.currentUser.id,
          eventType: 'booking.checklist_item_updated',
          message: `Updated checklist item: ${updated.title}`,
        });
      }
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error('PUT /api/bookings/:id/checklist/:checklistId error:', error);
    return NextResponse.json({ error: 'Failed to update checklist item' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; checklistId: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { id, checklistId } = await params;
    const bookingId = Number(id);
    const checklistItemId = Number(checklistId);
    if (!Number.isInteger(bookingId) || !Number.isInteger(checklistItemId)) {
      return NextResponse.json({ error: 'Invalid booking/checklist id' }, { status: 400 });
    }

    const [deleted] = await db
      .delete(bookingChecklistItems)
      .where(
        and(
          eq(bookingChecklistItems.id, checklistItemId),
          eq(bookingChecklistItems.bookingId, bookingId)
        )
      )
      .returning();

    if (!deleted) {
      return NextResponse.json({ error: 'Checklist item not found' }, { status: 404 });
    }

    await db.transaction(async (tx) => {
      await logActivity(tx, {
        bookingId,
        actorUserId: authCheck.currentUser.id,
        eventType: 'booking.checklist_item_removed',
        message: `Removed checklist item: ${deleted.title}`,
      });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/bookings/:id/checklist/:checklistId error:', error);
    return NextResponse.json({ error: 'Failed to delete checklist item' }, { status: 500 });
  }
}
