import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { inventoryItems } from '@/db/schema';
import { and, eq, ilike, or } from 'drizzle-orm';
import { isValidInventoryItemType } from '@/lib/booking-types';
import { requireAuthUser } from '@/lib/route-auth';

// GET all inventory items
export async function GET(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const searchParams = request.nextUrl.searchParams;
    const type = searchParams.get('type');
    const search = searchParams.get('search');
    const status = searchParams.get('status');

    const conditions = [];

    if (type && isValidInventoryItemType(type)) {
      conditions.push(eq(inventoryItems.itemType, type));
    }
    if (status && status.trim()) {
      conditions.push(eq(inventoryItems.status, status.trim()));
    }
    if (search && search.trim()) {
      const value = `%${search.trim()}%`;
      conditions.push(
        or(
          ilike(inventoryItems.name, value),
          ilike(inventoryItems.category, value),
          ilike(inventoryItems.barcode, value)
        )
      );
    }

    const items =
      conditions.length > 0
        ? await db.select().from(inventoryItems).where(and(...conditions))
        : await db.select().from(inventoryItems);
    return NextResponse.json(items);
  } catch (error) {
    console.error('Error fetching inventory:', error);
    return NextResponse.json({ error: 'Failed to fetch inventory' }, { status: 500 });
  }
}

// POST create new inventory item
export async function POST(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const body = await request.json();
    const {
      name,
      description,
      barcode,
      category,
      itemType,
      quantity,
      price,
      status,
      imageUrl,
    } = body;

    if (!name || price === undefined) {
      return NextResponse.json({ error: 'Name and price are required' }, { status: 400 });
    }

    const parsedItemType = isValidInventoryItemType(itemType) ? itemType : 'fixed_asset';
    const normalizedQuantity = Number(quantity || 0);
    const normalizedPrice = Number(price);

    if (!Number.isFinite(normalizedPrice)) {
      return NextResponse.json({ error: 'Price must be a valid number' }, { status: 400 });
    }

    const newItem = await db.insert(inventoryItems).values({
      name,
      description,
      barcode,
      category,
      itemType: parsedItemType,
      quantity: normalizedQuantity,
      available: normalizedQuantity,
      price: Math.round(normalizedPrice * 100), // convert to cents
      status: status || 'available',
      imageUrl,
    }).returning();

    return NextResponse.json(newItem[0], { status: 201 });
  } catch (error) {
    console.error('Error creating inventory item:', error);
    return NextResponse.json({ error: 'Failed to create inventory item' }, { status: 500 });
  }
}
