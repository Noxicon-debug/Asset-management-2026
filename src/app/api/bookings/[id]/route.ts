import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { bookings, inventoryItems } from '@/db/schema';
import { eq } from 'drizzle-orm';

// GET single booking
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const booking = await db.select().from(bookings).where(eq(bookings.id, parseInt(id)));
    
    if (!booking.length) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    return NextResponse.json(booking[0]);
  } catch (error) {
    console.error('Error fetching booking:', error);
    return NextResponse.json({ error: 'Failed to fetch booking' }, { status: 500 });
  }
}

// PUT update booking
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();

    const updated = await db.update(bookings)
      .set({
        ...body,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, parseInt(id)))
      .returning();

    if (!updated.length) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    return NextResponse.json(updated[0]);
  } catch (error) {
    console.error('Error updating booking:', error);
    return NextResponse.json({ error: 'Failed to update booking' }, { status: 500 });
  }
}

// DELETE booking
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    
    // Get booking to update inventory
    const booking = await db.select().from(bookings).where(eq(bookings.id, parseInt(id)));
    
    if (booking.length > 0 && (booking[0].status === 'confirmed' || booking[0].status === 'checked-in')) {
      // Restore inventory availability
      await db.update(inventoryItems)
        .set({ 
          available: inventoryItems.available + 1,
          updatedAt: new Date(),
        })
        .where(eq(inventoryItems.id, booking[0].itemId));
    }

    await db.delete(bookings).where(eq(bookings.id, parseInt(id)));
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting booking:', error);
    return NextResponse.json({ error: 'Failed to delete booking' }, { status: 500 });
  }
}
