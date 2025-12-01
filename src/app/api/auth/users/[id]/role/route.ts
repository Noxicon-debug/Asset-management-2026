import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { user } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';
import { eq } from 'drizzle-orm';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Get authenticated user
    const currentUser = await getCurrentUser(request);
    if (!currentUser) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'AUTH_REQUIRED' },
        { status: 401 }
      );
    }

    // Get current user's full details including role
    const [currentUserData] = await db
      .select()
      .from(user)
      .where(eq(user.id, currentUser.id))
      .limit(1);

    if (!currentUserData) {
      return NextResponse.json(
        { error: 'User session invalid', code: 'INVALID_SESSION' },
        { status: 401 }
      );
    }

    // Check if current user is admin
    if (currentUserData.role !== 'admin') {
      return NextResponse.json(
        { error: 'Admin access required', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    // Get target user ID from params
    const { id } = await params;

    // Parse request body
    const body = await request.json();
    const { role } = body;

    // Validate role value
    if (!role || (role !== 'admin' && role !== 'user')) {
      return NextResponse.json(
        {
          error: "Invalid role. Must be 'admin' or 'user'",
          code: 'INVALID_ROLE',
        },
        { status: 400 }
      );
    }

    // Check if target user exists
    const [targetUser] = await db
      .select()
      .from(user)
      .where(eq(user.id, id))
      .limit(1);

    if (!targetUser) {
      return NextResponse.json(
        { error: 'User not found', code: 'USER_NOT_FOUND' },
        { status: 404 }
      );
    }

    // Update target user's role
    const [updatedUser] = await db
      .update(user)
      .set({
        role,
        updatedAt: new Date(),
      })
      .where(eq(user.id, id))
      .returning();

    return NextResponse.json(updatedUser, { status: 200 });
  } catch (error) {
    console.error('PATCH error:', error);
    return NextResponse.json(
      {
        error: 'Internal server error: ' + (error as Error).message,
      },
      { status: 500 }
    );
  }
}