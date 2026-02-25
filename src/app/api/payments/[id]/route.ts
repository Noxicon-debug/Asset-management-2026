import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { payments } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { requireAuthUser } from '@/lib/route-auth';

// GET single payment
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { id } = await params;
    const payment = await db.select().from(payments).where(eq(payments.id, parseInt(id)));
    
    if (!payment.length) {
      return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    }

    return NextResponse.json(payment[0]);
  } catch (error) {
    console.error('Error fetching payment:', error);
    return NextResponse.json({ error: 'Failed to fetch payment' }, { status: 500 });
  }
}

// PUT update payment
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { id } = await params;
    const body = await request.json();

    const updateData: any = {
      updatedAt: new Date(),
    };

    if (body.status !== undefined) {
      updateData.status = body.status;
      if (body.status === 'paid' && !body.paidAt) {
        updateData.paidAt = new Date();
      }
    }
    if (body.method !== undefined) updateData.method = body.method;
    if (body.transactionId !== undefined) updateData.transactionId = body.transactionId;
    if (body.amount !== undefined) updateData.amount = Math.round(body.amount * 100);

    const updated = await db.update(payments)
      .set(updateData)
      .where(eq(payments.id, parseInt(id)))
      .returning();

    if (!updated.length) {
      return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    }

    return NextResponse.json(updated[0]);
  } catch (error) {
    console.error('Error updating payment:', error);
    return NextResponse.json({ error: 'Failed to update payment' }, { status: 500 });
  }
}
