import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { teams } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { requireAuthUser } from '@/lib/route-auth';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { id } = await params;

    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json(
        { error: 'Valid ID is required', code: 'INVALID_ID' },
        { status: 400 }
      );
    }

    const team = await db
      .select()
      .from(teams)
      .where(eq(teams.id, parseInt(id)))
      .limit(1);

    if (team.length === 0) {
      return NextResponse.json(
        { error: 'Team not found', code: 'TEAM_NOT_FOUND' },
        { status: 404 }
      );
    }

    return NextResponse.json(team[0], { status: 200 });
  } catch (error) {
    console.error('GET error:', error);
    return NextResponse.json(
      { error: 'Internal server error: ' + (error as Error).message },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;
    const currentUser = authCheck.currentUser;

    const { id } = await params;

    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json(
        { error: 'Valid ID is required', code: 'INVALID_ID' },
        { status: 400 }
      );
    }

    const body = await request.json();

    if ('createdBy' in body) {
      return NextResponse.json(
        {
          error: 'User ID cannot be provided in request body',
          code: 'USER_ID_NOT_ALLOWED',
        },
        { status: 400 }
      );
    }

    const existingTeam = await db
      .select()
      .from(teams)
      .where(eq(teams.id, parseInt(id)))
      .limit(1);

    if (existingTeam.length === 0) {
      return NextResponse.json(
        { error: 'Team not found', code: 'TEAM_NOT_FOUND' },
        { status: 404 }
      );
    }

    if (existingTeam[0].createdBy !== currentUser.id && currentUser.role !== 'admin') {
      return NextResponse.json(
        { error: 'You do not have permission to update this team', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    const updates: {
      updatedAt: Date;
      name?: string;
      description?: string | null;
    } = {
      updatedAt: new Date(),
    };

    if (body.name !== undefined) {
      updates.name = body.name.trim();
    }

    if (body.description !== undefined) {
      updates.description = body.description ? body.description.trim() : body.description;
    }

    const updated = await db
      .update(teams)
      .set(updates)
      .where(eq(teams.id, parseInt(id)))
      .returning();

    if (updated.length === 0) {
      return NextResponse.json(
        { error: 'Failed to update team', code: 'UPDATE_FAILED' },
        { status: 500 }
      );
    }

    return NextResponse.json(updated[0], { status: 200 });
  } catch (error) {
    console.error('PUT error:', error);
    return NextResponse.json(
      { error: 'Internal server error: ' + (error as Error).message },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;
    const currentUser = authCheck.currentUser;

    const { id } = await params;

    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json(
        { error: 'Valid ID is required', code: 'INVALID_ID' },
        { status: 400 }
      );
    }

    const existingTeam = await db
      .select()
      .from(teams)
      .where(eq(teams.id, parseInt(id)))
      .limit(1);

    if (existingTeam.length === 0) {
      return NextResponse.json(
        { error: 'Team not found', code: 'TEAM_NOT_FOUND' },
        { status: 404 }
      );
    }

    if (existingTeam[0].createdBy !== currentUser.id && currentUser.role !== 'admin') {
      return NextResponse.json(
        { error: 'You do not have permission to delete this team', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    await db.delete(teams).where(eq(teams.id, parseInt(id)));

    return NextResponse.json(
      { success: true },
      { status: 200 }
    );
  } catch (error) {
    console.error('DELETE error:', error);
    return NextResponse.json(
      { error: 'Internal server error: ' + (error as Error).message },
      { status: 500 }
    );
  }
}
