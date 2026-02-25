import { NextRequest, NextResponse } from 'next/server';
import { isProjectStageKey, isProjectStageState } from '@/lib/project-types';
import { updateProjectStage } from '@/lib/projects';
import { requireAuthUser } from '@/lib/route-auth';

export async function PUT(
  request: NextRequest,
  {
    params,
  }: { params: Promise<{ id: string; stageKey: string }> }
) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const { id, stageKey } = await params;
    const projectId = Number(id);

    if (!Number.isInteger(projectId)) {
      return NextResponse.json({ error: 'Invalid project id' }, { status: 400 });
    }
    if (!isProjectStageKey(stageKey)) {
      return NextResponse.json({ error: 'Invalid stage key' }, { status: 400 });
    }

    const body = await request.json();
    if (!isProjectStageState(body?.state)) {
      return NextResponse.json({ error: 'Invalid stage state' }, { status: 400 });
    }

    const updated = await updateProjectStage({
      projectId,
      stageKey,
      nextState: body.state,
      notes: typeof body?.notes === 'string' ? body.notes : null,
      actorUserId: authCheck.currentUser.id,
      isAdmin: authCheck.currentUser.role === 'admin',
    });

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to update stage' },
      { status: 500 }
    );
  }
}
