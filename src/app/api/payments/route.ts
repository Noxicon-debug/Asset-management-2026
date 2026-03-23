import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { db } from '@/db';
import { payments, bookings, customers } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { requireAuthUser } from '@/lib/route-auth';

export const dynamic = 'force-dynamic';

// GET all payments
export async function GET(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const allPayments = await db.select({
      payment: payments,
      booking: bookings,
      customer: customers,
    })
    .from(payments)
    .leftJoin(bookings, eq(payments.bookingId, bookings.id))
    .leftJoin(customers, eq(payments.customerId, customers.id));

    const normalized = allPayments.map((entry) => ({
      ...entry,
      payment: {
        ...entry.payment,
        invoiceNumber:
          entry.payment.invoiceNumber ||
          `INV-${String(entry.payment.id).padStart(6, '0')}`,
      },
    }));

    return NextResponse.json(normalized);
  } catch (error) {
    console.error('Error fetching payments:', error);
    return NextResponse.json({ error: 'Failed to fetch payments' }, { status: 500 });
  }
}

// POST create new payment/invoice
export async function POST(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const body = await request.json();
    const bookingId = Number(body?.bookingId);
    const requestedCustomerId =
      body?.customerId === undefined || body?.customerId === null
        ? null
        : Number(body.customerId);
    const amount = Number(body?.amount);
    const method = typeof body?.method === 'string' ? body.method.trim() : '';

    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return NextResponse.json({ error: 'A valid booking ID is required' }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'A valid payment amount is required' }, { status: 400 });
    }

    const [booking] = await db
      .select({
        id: bookings.id,
        customerId: bookings.customerId,
      })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);

    if (!booking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    if (
      requestedCustomerId !== null &&
      (Number.isNaN(requestedCustomerId) || requestedCustomerId !== booking.customerId)
    ) {
      return NextResponse.json(
        { error: 'customerId does not match the selected booking' },
        { status: 400 }
      );
    }

    // Generate invoice number
    const invoiceNumber = `INV-${Date.now()}-${randomUUID().slice(0, 8).toUpperCase()}`;

    const newPayment = await db.insert(payments).values({
      bookingId,
      customerId: booking.customerId,
      amount: Math.round(amount * 100), // convert to cents
      method: method || 'cash',
      invoiceNumber,
      status: 'pending',
    }).returning();

    return NextResponse.json(newPayment[0], { status: 201 });
  } catch (error) {
    console.error('Error creating payment:', error);
    return NextResponse.json({ error: 'Failed to create payment' }, { status: 500 });
  }
}
