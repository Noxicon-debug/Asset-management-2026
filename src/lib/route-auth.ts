import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { user } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';

export type AuthenticatedUser = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export const requireAuthUser = async (
  request: NextRequest
): Promise<
  | { ok: true; currentUser: AuthenticatedUser }
  | { ok: false; response: NextResponse }
> => {
  const sessionUser = await getCurrentUser(request);
  if (!sessionUser) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Authentication required', code: 'AUTH_REQUIRED' },
        { status: 401 }
      ),
    };
  }

  const [currentUser] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    })
    .from(user)
    .where(eq(user.id, sessionUser.id))
    .limit(1);

  if (!currentUser) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'User not found' }, { status: 404 }),
    };
  }

  return { ok: true, currentUser };
};

export const requireAdminUser = async (
  request: NextRequest
): Promise<
  | { ok: true; currentUser: AuthenticatedUser }
  | { ok: false; response: NextResponse }
> => {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck;

  if (authCheck.currentUser.role !== 'admin') {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Admin access required', code: 'FORBIDDEN' },
        { status: 403 }
      ),
    };
  }

  return authCheck;
};
