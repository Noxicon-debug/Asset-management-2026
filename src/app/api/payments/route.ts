import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { payments, bookings, customers } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { requireAuthUser } from '@/lib/route-auth';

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
    const { bookingId, customerId, amount, method } = body;

    if (!bookingId || !customerId || !amount) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Generate invoice number
    const invoiceNumber = `INV-${Date.now()}-${Math.random().toString(36).substr(2, 9).toUpperCase()}`;

    const newPayment = await db.insert(payments).values({
      bookingId,
      customerId,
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
