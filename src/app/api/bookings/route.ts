import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { bookings, inventoryItems, customers } from '@/db/schema';
import { eq, and, or, lte, gte } from 'drizzle-orm';

// GET all bookings
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const itemId = searchParams.get('itemId');
    const customerId = searchParams.get('customerId');

    let query = db.select({
      booking: bookings,
      customer: customers,
      item: inventoryItems,
    })
    .from(bookings)
    .leftJoin(customers, eq(bookings.customerId, customers.id))
    .leftJoin(inventoryItems, eq(bookings.itemId, inventoryItems.id));

    const allBookings = await query;
    return NextResponse.json(allBookings);
  } catch (error) {
    console.error('Error fetching bookings:', error);
    return NextResponse.json({ error: 'Failed to fetch bookings' }, { status: 500 });
  }
}

// POST create new booking (with double-booking prevention)
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { customerId, itemId, startDate, endDate, notes } = body;

    if (!customerId || !itemId || !startDate || !endDate) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const start = new Date(startDate);
    const end = new Date(endDate);

    if (end <= start) {
      return NextResponse.json({ error: 'End date must be after start date' }, { status: 400 });
    }

    // Check for double-booking
    const conflictingBookings = await db.select()
      .from(bookings)
      .where(
        and(
          eq(bookings.itemId, itemId),
          or(
            eq(bookings.status, 'confirmed'),
            eq(bookings.status, 'checked-in')
          ),
          or(
            and(
              lte(bookings.startDate, start),
              gte(bookings.endDate, start)
            ),
            and(
              lte(bookings.startDate, end),
              gte(bookings.endDate, end)
            ),
            and(
              gte(bookings.startDate, start),
              lte(bookings.endDate, end)
            )
          )
        )
      );

    if (conflictingBookings.length > 0) {
      return NextResponse.json({ 
        error: 'Item is already booked for this time period',
        conflicts: conflictingBookings 
      }, { status: 409 });
    }

    // Create booking
    const newBooking = await db.insert(bookings).values({
      customerId,
      itemId,
      startDate: start,
      endDate: end,
      status: 'confirmed',
      notes,
    }).returning();

    // Update inventory availability
    await db.update(inventoryItems)
      .set({ 
        available: inventoryItems.available - 1,
        updatedAt: new Date(),
      })
      .where(eq(inventoryItems.id, itemId));

    return NextResponse.json(newBooking[0], { status: 201 });
  } catch (error) {
    console.error('Error creating booking:', error);
    return NextResponse.json({ error: 'Failed to create booking' }, { status: 500 });
  }
}
