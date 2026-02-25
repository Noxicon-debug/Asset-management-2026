import { NextRequest, NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { projectStageProgress, projectTasks, projects } from '@/db/schema';
import { ensureProjectWorkflowSeeded } from '@/lib/projects';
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

    const [project] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    await ensureProjectWorkflowSeeded(projectId, authCheck.currentUser.id);

    const [stages, tasks] = await Promise.all([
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
    ]);

    return NextResponse.json({
      stages: stages.map((stage) => ({
        ...stage,
        tasks: tasks.filter((task) => task.stageKey === stage.stageKey),
      })),
    });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to load workflow' },
      { status: 500 }
    );
  }
}
