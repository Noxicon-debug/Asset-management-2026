import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { bookings, inventoryItems } from '@/db/schema';
import { eq } from 'drizzle-orm';

// POST check-out booking
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const booking = await db.select().from(bookings).where(eq(bookings.id, parseInt(id)));
    
    if (!booking.length) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    const updated = await db.update(bookings)
      .set({
        status: 'checked-out',
        checkedOutAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, parseInt(id)))
      .returning();

    // Restore inventory availability
    await db.update(inventoryItems)
      .set({ 
        available: inventoryItems.available + 1,
        updatedAt: new Date(),
      })
      .where(eq(inventoryItems.id, booking[0].itemId));

    return NextResponse.json(updated[0]);
  } catch (error) {
    console.error('Error checking out booking:', error);
    return NextResponse.json({ error: 'Failed to check out booking' }, { status: 500 });
  }
}
