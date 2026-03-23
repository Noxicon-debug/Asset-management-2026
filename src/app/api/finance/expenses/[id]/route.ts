import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { bookings, financeExpenses, projects } from '@/db/schema';
import { requireAdminUser, requireAuthUser } from '@/lib/route-auth';

const ALLOWED_EXPENSE_STATUSES = new Set(['draft', 'posted', 'cancelled']);

const parseId = async (params: Promise<{ id: string }>) => {
  const { id } = await params;
  const parsed = Number(id);
  return Number.isInteger(parsed) ? parsed : null;
};

const parseOptionalInt = (value: unknown) => {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
};

const normalizeText = (value: unknown, maxLength = 300) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
};

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const expenseId = await parseId(params);
    if (!expenseId) {
      return NextResponse.json({ error: 'Invalid expense id' }, { status: 400 });
    }

    const [expense] = await db
      .select()
      .from(financeExpenses)
      .where(eq(financeExpenses.id, expenseId))
      .limit(1);

    if (!expense) {
      return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
    }

    return NextResponse.json(expense);
  } catch (error) {
    console.error('GET /api/finance/expenses/:id error:', error);
    return NextResponse.json({ error: 'Failed to fetch expense' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminCheck = await requireAdminUser(request);
    if (!adminCheck.ok) return adminCheck.response;

    const expenseId = await parseId(params);
    if (!expenseId) {
      return NextResponse.json({ error: 'Invalid expense id' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(financeExpenses)
      .where(eq(financeExpenses.id, expenseId))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const updates: Record<string, unknown> = {
      updatedBy: adminCheck.currentUser.id,
      updatedAt: new Date(),
    };

    if (body.entryDate !== undefined) {
      const entryDate = body.entryDate ? new Date(String(body.entryDate)) : null;
      if (!entryDate || !Number.isFinite(entryDate.getTime())) {
        return NextResponse.json({ error: 'Invalid entryDate' }, { status: 400 });
      }
      updates.entryDate = entryDate;
    }

    if (body.amountCents !== undefined || body.amount !== undefined) {
      const rawAmount =
        body.amountCents !== undefined ? Number(body.amountCents) : Math.round(Number(body.amount) * 100);
      if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
        return NextResponse.json({ error: 'amount must be positive' }, { status: 400 });
      }
      updates.amountCents = Math.round(rawAmount);
    }

    if (body.category !== undefined) {
      const category = normalizeText(body.category, 100);
      if (!category) {
        return NextResponse.json({ error: 'category is required' }, { status: 400 });
      }
      updates.category = category;
    }
    if (body.vendor !== undefined) {
      updates.vendor = normalizeText(body.vendor, 160);
    }
    if (body.description !== undefined) {
      updates.description = normalizeText(body.description, 1200);
    }
    if (body.status !== undefined) {
      const status = normalizeText(body.status, 40)?.toLowerCase();
      if (!status || !ALLOWED_EXPENSE_STATUSES.has(status)) {
        return NextResponse.json(
          { error: 'status must be draft, posted, or cancelled' },
          { status: 400 }
        );
      }
      updates.status = status;
    }

    const bookingId = body.bookingId !== undefined ? parseOptionalInt(body.bookingId) : undefined;
    const projectId = body.projectId !== undefined ? parseOptionalInt(body.projectId) : undefined;

    let resolvedBookingId =
      bookingId === undefined ? existing.bookingId : bookingId;
    let resolvedProjectId =
      projectId === undefined ? existing.projectId : projectId;

    if (resolvedProjectId) {
      const [project] = await db
        .select({ id: projects.id, bookingId: projects.bookingId })
        .from(projects)
        .where(eq(projects.id, resolvedProjectId))
        .limit(1);
      if (!project) {
        return NextResponse.json({ error: 'Linked project not found' }, { status: 404 });
      }
      if (resolvedBookingId && resolvedBookingId !== project.bookingId) {
        return NextResponse.json(
          { error: 'projectId does not match bookingId' },
          { status: 400 }
        );
      }
      if (!resolvedBookingId) {
        resolvedBookingId = project.bookingId;
      }
    }

    if (resolvedBookingId) {
      const [booking] = await db
        .select({ id: bookings.id })
        .from(bookings)
        .where(eq(bookings.id, resolvedBookingId))
        .limit(1);
      if (!booking) {
        return NextResponse.json({ error: 'Linked booking not found' }, { status: 404 });
      }
    }

    if (body.bookingId !== undefined) updates.bookingId = resolvedBookingId;
    if (body.projectId !== undefined) updates.projectId = resolvedProjectId;

    const [updated] = await db
      .update(financeExpenses)
      .set(updates)
      .where(eq(financeExpenses.id, expenseId))
      .returning();

    return NextResponse.json(updated);
  } catch (error) {
    console.error('PUT /api/finance/expenses/:id error:', error);
    return NextResponse.json({ error: 'Failed to update expense' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminCheck = await requireAdminUser(request);
    if (!adminCheck.ok) return adminCheck.response;

    const expenseId = await parseId(params);
    if (!expenseId) {
      return NextResponse.json({ error: 'Invalid expense id' }, { status: 400 });
    }

    const [deleted] = await db
      .delete(financeExpenses)
      .where(eq(financeExpenses.id, expenseId))
      .returning({ id: financeExpenses.id });

    if (!deleted) {
      return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/finance/expenses/:id error:', error);
    return NextResponse.json({ error: 'Failed to delete expense' }, { status: 500 });
  }
}
