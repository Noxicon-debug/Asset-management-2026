import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { projects } from '@/db/schema';
import {
  ensureProjectWorkflowSeeded,
  hydrateProject,
  updateProjectStatusDirect,
} from '@/lib/projects';
import {
  isProjectPriority,
  isProjectServiceType,
  isProjectStatus,
} from '@/lib/project-types';
import { requireAdminUser, requireAuthUser } from '@/lib/route-auth';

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

    const [existing] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    await ensureProjectWorkflowSeeded(projectId, authCheck.currentUser.id);
    const payload = await hydrateProject(projectId);
    if (!payload) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }
    return NextResponse.json(payload);
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to load project' },
      { status: 500 }
    );
  }
}

export async function PUT(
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
    const updates: Record<string, unknown> = {
      updatedBy: authCheck.currentUser.id,
      updatedAt: new Date(),
    };

    if (typeof body?.title === 'string' && body.title.trim()) {
      updates.title = body.title.trim();
    }
    if (typeof body?.description === 'string' || body?.description === null) {
      updates.description = typeof body.description === 'string' ? body.description.trim() : null;
    }
    if (isProjectServiceType(body?.serviceType)) {
      updates.serviceType = body.serviceType;
    }
    if (isProjectPriority(body?.priority)) {
      updates.priority = body.priority;
    }
    if (body?.startDate !== undefined) {
      const startDate = body.startDate ? new Date(body.startDate) : null;
      if (startDate && !Number.isFinite(startDate.getTime())) {
        return NextResponse.json({ error: 'Invalid startDate' }, { status: 400 });
      }
      updates.startDate = startDate;
    }
    if (body?.dueDate !== undefined) {
      const dueDate = body.dueDate ? new Date(body.dueDate) : null;
      if (dueDate && !Number.isFinite(dueDate.getTime())) {
        return NextResponse.json({ error: 'Invalid dueDate' }, { status: 400 });
      }
      updates.dueDate = dueDate;
    }

    const [existing] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    await db.update(projects).set(updates).where(eq(projects.id, projectId));

    if (isProjectStatus(body?.status)) {
      await updateProjectStatusDirect({
        projectId,
        nextStatus: body.status,
        actorUserId: authCheck.currentUser.id,
        reason: body?.reason || null,
      });
    }

    await ensureProjectWorkflowSeeded(projectId, authCheck.currentUser.id);
    const payload = await hydrateProject(projectId);
    return NextResponse.json(payload);
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to update project' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const adminCheck = await requireAdminUser(request);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    const { id } = await params;
    const projectId = Number(id);
    if (!Number.isInteger(projectId)) {
      return NextResponse.json({ error: 'Invalid project id' }, { status: 400 });
    }

    const [existing] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    await db.delete(projects).where(eq(projects.id, projectId));
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to delete project' },
      { status: 500 }
    );
  }
}
