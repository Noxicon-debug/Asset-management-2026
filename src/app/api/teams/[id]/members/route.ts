import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { teamMembers, user, teams } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { requireAuthUser } from '@/lib/route-auth';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { id } = await params;
    const teamId = parseInt(id);

    if (isNaN(teamId)) {
      return NextResponse.json(
        { error: 'Valid team ID is required', code: 'INVALID_TEAM_ID' },
        { status: 400 }
      );
    }

    // Check if team exists
    const team = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
    if (team.length === 0) {
      return NextResponse.json(
        { error: 'Team not found', code: 'TEAM_NOT_FOUND' },
        { status: 404 }
      );
    }

    // Get all team members with user details
    const members = await db
      .select({
        id: teamMembers.id,
        teamId: teamMembers.teamId,
        userId: teamMembers.userId,
        role: teamMembers.role,
        joinedAt: teamMembers.joinedAt,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
        },
      })
      .from(teamMembers)
      .innerJoin(user, eq(teamMembers.userId, user.id))
      .where(eq(teamMembers.teamId, teamId));

    return NextResponse.json(members, { status: 200 });
  } catch (error) {
    console.error('GET team members error:', error);
    return NextResponse.json(
      { error: 'Internal server error: ' + (error as Error).message },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;
    const currentUser = authCheck.currentUser;

    const { id } = await params;
    const teamId = parseInt(id);

    if (isNaN(teamId)) {
      return NextResponse.json(
        { error: 'Valid team ID is required', code: 'INVALID_TEAM_ID' },
        { status: 400 }
      );
    }

    const body = await request.json();
    const { userId, role = 'member' } = body;

    // Validation
    if (!userId) {
      return NextResponse.json(
        { error: 'User ID is required', code: 'MISSING_USER_ID' },
        { status: 400 }
      );
    }

    // Check if team exists
    const team = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
    if (team.length === 0) {
      return NextResponse.json(
        { error: 'Team not found', code: 'TEAM_NOT_FOUND' },
        { status: 404 }
      );
    }

    if (team[0].createdBy !== currentUser.id && currentUser.role !== 'admin') {
      return NextResponse.json(
        { error: 'You do not have permission to manage this team', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    // Check if user exists
    const userExists = await db.select().from(user).where(eq(user.id, userId)).limit(1);
    if (userExists.length === 0) {
      return NextResponse.json(
        { error: 'User not found', code: 'USER_NOT_FOUND' },
        { status: 404 }
      );
    }

    // Check for duplicate membership
    const existingMember = await db
      .select()
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)))
      .limit(1);

    if (existingMember.length > 0) {
      return NextResponse.json(
        { error: 'User is already a team member', code: 'DUPLICATE_MEMBER' },
        { status: 409 }
      );
    }

    // Add member to team
    const newMember = await db
      .insert(teamMembers)
      .values({
        teamId,
        userId,
        role,
        joinedAt: new Date(),
      })
      .returning();

    // Get member with user details
    const memberWithUser = await db
      .select({
        id: teamMembers.id,
        teamId: teamMembers.teamId,
        userId: teamMembers.userId,
        role: teamMembers.role,
        joinedAt: teamMembers.joinedAt,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
        },
      })
      .from(teamMembers)
      .innerJoin(user, eq(teamMembers.userId, user.id))
      .where(eq(teamMembers.id, newMember[0].id))
      .limit(1);

    return NextResponse.json(memberWithUser[0], { status: 201 });
  } catch (error) {
    console.error('POST team member error:', error);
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
    const teamId = parseInt(id);

    if (isNaN(teamId)) {
      return NextResponse.json(
        { error: 'Valid team ID is required', code: 'INVALID_TEAM_ID' },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');

    if (!userId) {
      return NextResponse.json(
        { error: 'User ID query parameter is required', code: 'MISSING_USER_ID' },
        { status: 400 }
      );
    }

    // Check if team exists
    const team = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
    if (team.length === 0) {
      return NextResponse.json(
        { error: 'Team not found', code: 'TEAM_NOT_FOUND' },
        { status: 404 }
      );
    }

    if (team[0].createdBy !== currentUser.id && currentUser.role !== 'admin') {
      return NextResponse.json(
        { error: 'You do not have permission to manage this team', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    // Check if member exists
    const member = await db
      .select()
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)))
      .limit(1);

    if (member.length === 0) {
      return NextResponse.json(
        { error: 'Team member not found', code: 'MEMBER_NOT_FOUND' },
        { status: 404 }
      );
    }

    // Delete member
    await db
      .delete(teamMembers)
      .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)));

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    console.error('DELETE team member error:', error);
    return NextResponse.json(
      { error: 'Internal server error: ' + (error as Error).message },
      { status: 500 }
    );
  }
}
