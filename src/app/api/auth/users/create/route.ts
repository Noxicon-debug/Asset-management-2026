import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { user } from '@/db/schema';
import { auth } from '@/lib/auth';
import { requireAdminUser } from '@/lib/route-auth';

const ROLE_VALUES = new Set(['user', 'admin']);

const normalizeEmail = (value: string) => value.trim().toLowerCase();

const isValidEmail = (value: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export async function POST(request: NextRequest) {
  try {
    const adminCheck = await requireAdminUser(request);
    if (!adminCheck.ok) return adminCheck.response;

    const body = await request.json().catch(() => ({}));
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = typeof body?.email === 'string' ? normalizeEmail(body.email) : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const role =
      typeof body?.role === 'string' && ROLE_VALUES.has(body.role)
        ? body.role
        : 'user';

    if (!name) {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    }
    if (!email || !isValidEmail(email)) {
      return NextResponse.json({ error: 'Valid email is required' }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: 'Password must be at least 8 characters' },
        { status: 400 }
      );
    }

    try {
      await auth.api.signUpEmail({
        body: {
          name,
          email,
          password,
        },
        headers: request.headers,
      });
    } catch (error) {
      const message = (error as Error)?.message?.toLowerCase?.() || '';
      if (message.includes('exists') || message.includes('already')) {
        return NextResponse.json({ error: 'User already exists' }, { status: 409 });
      }
      console.error('POST /api/auth/users/create sign-up error:', error);
      return NextResponse.json({ error: 'Failed to create user' }, { status: 400 });
    }

    let [createdUser] = await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);

    if (!createdUser) {
      return NextResponse.json({ error: 'Failed to load created user' }, { status: 500 });
    }

    if (role === 'admin' && createdUser.role !== 'admin') {
      [createdUser] = await db
        .update(user)
        .set({
          role: 'admin',
          updatedAt: new Date(),
        })
        .where(eq(user.id, createdUser.id))
        .returning({
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        });
    }

    return NextResponse.json(createdUser, { status: 201 });
  } catch (error) {
    console.error('POST /api/auth/users/create error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
