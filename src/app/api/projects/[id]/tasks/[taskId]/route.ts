import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { projectActivity, projectTasks } from '@/db/schema';
import { requireAuthUser } from '@/lib/route-auth';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; taskId: string }> }
) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const { id, taskId } = await params;
    const projectId = Number(id);
    const parsedTaskId = Number(taskId);
    if (!Number.isInteger(projectId) || !Number.isInteger(parsedTaskId)) {
      return NextResponse.json({ error: 'Invalid ids' }, { status: 400 });
    }

    const body = await request.json();
    const updates: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (typeof body?.title === 'string' && body.title.trim()) {
      updates.title = body.title.trim();
    }
    if (typeof body?.isRequired === 'boolean') {
      updates.isRequired = body.isRequired;
    }
    if (typeof body?.sortOrder === 'number' && Number.isFinite(body.sortOrder)) {
      updates.sortOrder = Math.max(1, Math.round(body.sortOrder));
    }
    if (typeof body?.isDone === 'boolean') {
      updates.isDone = body.isDone;
      updates.doneBy = body.isDone ? authCheck.currentUser.id : null;
      updates.doneAt = body.isDone ? new Date() : null;
    }

    const [updated] = await db
      .update(projectTasks)
      .set(updates)
      .where(
        and(eq(projectTasks.id, parsedTaskId), eq(projectTasks.projectId, projectId))
      )
      .returning();
    if (!updated) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    await db.insert(projectActivity).values({
      projectId,
      actorUserId: authCheck.currentUser.id,
      eventType: 'project.task_updated',
      message: `Task updated: ${updated.title}`,
      payload: JSON.stringify({
        taskId: updated.id,
        isDone: updated.isDone,
      }),
    });

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to update task' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; taskId: string }> }
) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const { id, taskId } = await params;
    const projectId = Number(id);
    const parsedTaskId = Number(taskId);
    if (!Number.isInteger(projectId) || !Number.isInteger(parsedTaskId)) {
      return NextResponse.json({ error: 'Invalid ids' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(projectTasks)
      .where(
        and(eq(projectTasks.id, parsedTaskId), eq(projectTasks.projectId, projectId))
      )
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    await db
      .delete(projectTasks)
      .where(and(eq(projectTasks.id, parsedTaskId), eq(projectTasks.projectId, projectId)));

    await db.insert(projectActivity).values({
      projectId,
      actorUserId: authCheck.currentUser.id,
      eventType: 'project.task_deleted',
      message: `Task deleted: ${existing.title}`,
      payload: JSON.stringify({ taskId: existing.id }),
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to delete task' },
      { status: 500 }
    );
  }
}
