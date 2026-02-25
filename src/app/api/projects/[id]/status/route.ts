import { NextRequest, NextResponse } from 'next/server';
import { updateProjectStatusDirect } from '@/lib/projects';
import { isProjectStatus } from '@/lib/project-types';
import { requireAuthUser } from '@/lib/route-auth';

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
    if (!isProjectStatus(body?.status)) {
      return NextResponse.json({ error: 'Invalid project status' }, { status: 400 });
    }

    const updated = await updateProjectStatusDirect({
      projectId,
      nextStatus: body.status,
      actorUserId: authCheck.currentUser.id,
      reason: typeof body?.reason === 'string' ? body.reason : null,
    });

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to update project status' },
      { status: 500 }
    );
  }
}
