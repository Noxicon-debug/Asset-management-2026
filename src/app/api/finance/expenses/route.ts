import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { bookings, customers, financeExpenses, projects } from '@/db/schema';
import { requireAdminUser, requireAuthUser } from '@/lib/route-auth';

const ALLOWED_EXPENSE_STATUSES = new Set(['draft', 'posted', 'cancelled']);

const parseOptionalInt = (value: unknown) => {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
};

const parseAmountCents = (body: Record<string, unknown>) => {
  if (Number.isFinite(Number(body.amountCents))) {
    const amountCents = Math.round(Number(body.amountCents));
    return amountCents > 0 ? amountCents : null;
  }
  if (Number.isFinite(Number(body.amount))) {
    const amountCents = Math.round(Number(body.amount) * 100);
    return amountCents > 0 ? amountCents : null;
  }
  return null;
};

const parseEntryDate = (value: unknown) => {
  const parsed = value ? new Date(String(value)) : new Date();
  return Number.isFinite(parsed.getTime()) ? parsed : null;
};

const normalizeText = (value: unknown, maxLength = 300) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
};

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const params = request.nextUrl.searchParams;
    const from = params.get('from') ? new Date(params.get('from') as string) : null;
    const to = params.get('to') ? new Date(params.get('to') as string) : null;
    const bookingId = parseOptionalInt(params.get('bookingId'));
    const projectId = parseOptionalInt(params.get('projectId'));
    const status = normalizeText(params.get('status'), 40)?.toLowerCase() || null;
    const category = normalizeText(params.get('category'), 100)?.toLowerCase() || null;

    const conditions = [];
    if (from && Number.isFinite(from.getTime())) conditions.push(gte(financeExpenses.entryDate, from));
    if (to && Number.isFinite(to.getTime())) conditions.push(lte(financeExpenses.entryDate, to));
    if (bookingId) conditions.push(eq(financeExpenses.bookingId, bookingId));
    if (projectId) conditions.push(eq(financeExpenses.projectId, projectId));
    if (status) conditions.push(eq(sql`lower(${financeExpenses.status})`, status));
    if (category) conditions.push(eq(sql`lower(${financeExpenses.category})`, category));

    const rows = await db
      .select({
        expense: financeExpenses,
        booking: bookings,
        project: projects,
        customer: customers,
      })
      .from(financeExpenses)
      .leftJoin(bookings, eq(bookings.id, financeExpenses.bookingId))
      .leftJoin(projects, eq(projects.id, financeExpenses.projectId))
      .leftJoin(customers, eq(customers.id, bookings.customerId))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(financeExpenses.entryDate));

    return NextResponse.json(rows);
  } catch (error) {
    console.error('GET /api/finance/expenses error:', error);
    return NextResponse.json({ error: 'Failed to fetch expenses' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const adminCheck = await requireAdminUser(request);
    if (!adminCheck.ok) return adminCheck.response;

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const entryDate = parseEntryDate(body.entryDate);
    const amountCents = parseAmountCents(body);
    const category = normalizeText(body.category, 100);
    const vendor = normalizeText(body.vendor, 160);
    const description = normalizeText(body.description, 1200);
    const statusRaw = normalizeText(body.status, 40)?.toLowerCase() || 'posted';
    const bookingId = parseOptionalInt(body.bookingId);
    const projectId = parseOptionalInt(body.projectId);

    if (!entryDate) {
      return NextResponse.json({ error: 'Valid entryDate is required' }, { status: 400 });
    }
    if (!amountCents) {
      return NextResponse.json({ error: 'Valid positive amount is required' }, { status: 400 });
    }
    if (!category) {
      return NextResponse.json({ error: 'Category is required' }, { status: 400 });
    }
    if (!ALLOWED_EXPENSE_STATUSES.has(statusRaw)) {
      return NextResponse.json(
        { error: 'status must be draft, posted, or cancelled' },
        { status: 400 }
      );
    }

    let resolvedBookingId = bookingId;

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

    if (projectId) {
      const [project] = await db
        .select({ id: projects.id, bookingId: projects.bookingId })
        .from(projects)
        .where(eq(projects.id, projectId))
        .limit(1);
      if (!project) {
        return NextResponse.json({ error: 'Linked project not found' }, { status: 404 });
      }
      if (resolvedBookingId && project.bookingId !== resolvedBookingId) {
        return NextResponse.json(
          { error: 'projectId does not match bookingId' },
          { status: 400 }
        );
      }
      if (!resolvedBookingId) {
        resolvedBookingId = project.bookingId;
      }
    }

    const [created] = await db
      .insert(financeExpenses)
      .values({
        entryDate,
        amountCents,
        category,
        vendor,
        description,
        bookingId: resolvedBookingId,
        projectId,
        status: statusRaw,
        createdBy: adminCheck.currentUser.id,
        updatedBy: adminCheck.currentUser.id,
        updatedAt: new Date(),
      })
      .returning();

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error('POST /api/finance/expenses error:', error);
    return NextResponse.json({ error: 'Failed to create expense' }, { status: 500 });
  }
}
