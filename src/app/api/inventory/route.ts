import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { inventoryItems } from '@/db/schema';
import { eq } from 'drizzle-orm';

// GET all inventory items
export async function GET() {
  try {
    const items = await db.select().from(inventoryItems);
    return NextResponse.json(items);
  } catch (error) {
    console.error('Error fetching inventory:', error);
    return NextResponse.json({ error: 'Failed to fetch inventory' }, { status: 500 });
  }
}

// POST create new inventory item
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { name, description, barcode, category, quantity, price, status, imageUrl } = body;

    if (!name || price === undefined) {
      return NextResponse.json({ error: 'Name and price are required' }, { status: 400 });
    }

    const newItem = await db.insert(inventoryItems).values({
      name,
      description,
      barcode,
      category,
      quantity: quantity || 0,
      available: quantity || 0,
      price: Math.round(price * 100), // convert to cents
      status: status || 'available',
      imageUrl,
    }).returning();

    return NextResponse.json(newItem[0], { status: 201 });
  } catch (error) {
    console.error('Error creating inventory item:', error);
    return NextResponse.json({ error: 'Failed to create inventory item' }, { status: 500 });
  }
}
