import { NextRequest, NextResponse } from 'next/server';
import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { projectActivity, projectTasks, projects } from '@/db/schema';
import { isProjectStageKey } from '@/lib/project-types';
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

    const tasks = await db
      .select()
      .from(projectTasks)
      .where(eq(projectTasks.projectId, projectId))
      .orderBy(asc(projectTasks.sortOrder));

    return NextResponse.json(tasks);
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to load tasks' },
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

    const body = await request.json();
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const stageKey = body?.stageKey;
    const isRequired = body?.isRequired === undefined ? true : !!body.isRequired;

    if (!title) {
      return NextResponse.json({ error: 'title is required' }, { status: 400 });
    }
    if (!isProjectStageKey(stageKey)) {
      return NextResponse.json({ error: 'Invalid stage key' }, { status: 400 });
    }

    const [project] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const [position] = await db
      .select({ value: sql<number>`coalesce(max(${projectTasks.sortOrder}), 0)` })
      .from(projectTasks)
      .where(eq(projectTasks.projectId, projectId));

    const [created] = await db
      .insert(projectTasks)
      .values({
        projectId,
        stageKey,
        title,
        isRequired,
        sortOrder: Number(position?.value || 0) + 1,
      })
      .returning();

    await db.insert(projectActivity).values({
      projectId,
      actorUserId: authCheck.currentUser.id,
      eventType: 'project.task_created',
      message: `Task created: ${title}`,
      payload: JSON.stringify({ stageKey, taskId: created.id }),
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to create task' },
      { status: 500 }
    );
  }
}
