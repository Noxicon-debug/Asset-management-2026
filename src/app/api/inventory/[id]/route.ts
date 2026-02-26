import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { inventoryItems } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { isValidInventoryItemType } from '@/lib/booking-types';
import { requireAuthUser } from '@/lib/route-auth';

const VALID_ITEM_STATUSES = new Set(['available', 'maintenance', 'retired']);

const normalizeText = (value: unknown, maxLength = 500) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
};

const normalizeYearPurchased = (value: unknown) => {
  if (value === undefined || value === null || value === '') return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  const rounded = Math.round(numeric);
  if (rounded < 1900 || rounded > 2100) return null;
  return rounded;
};

const normalizeDepreciationRate = (value: unknown) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const rounded = Math.round(numeric);
  if (rounded < 0) return 0;
  if (rounded > 100) return 100;
  return rounded;
};

const normalizeSpecsJson = (raw: unknown) => {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      return JSON.stringify(parsed);
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return JSON.stringify(raw);
  }
  return null;
};

// GET single inventory item
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { id } = await params;
    const itemId = Number(id);
    if (!Number.isInteger(itemId)) {
      return NextResponse.json({ error: 'Invalid item id' }, { status: 400 });
    }
    const item = await db.select().from(inventoryItems).where(eq(inventoryItems.id, itemId));
    
    if (!item.length) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    }

    return NextResponse.json(item[0]);
  } catch (error) {
    console.error('Error fetching inventory item:', error);
    return NextResponse.json({ error: 'Failed to fetch inventory item' }, { status: 500 });
  }
}

// PUT update inventory item
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { id } = await params;
    const itemId = Number(id);
    if (!Number.isInteger(itemId)) {
      return NextResponse.json({ error: 'Invalid item id' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.id, itemId))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    }

    const body = await request.json();
    const {
      name,
      description,
      barcode,
      category,
      serialNumber,
      model,
      yearPurchased,
      depreciationRate,
      specs,
      specsJson,
      itemType,
      quantity,
      available,
      price,
      status,
      imageUrl,
    } = body;

    const updateData: any = {
      updatedAt: new Date(),
    };

    const nextItemType =
      itemType !== undefined && isValidInventoryItemType(itemType) ? itemType : existing.itemType;

    if (name !== undefined) {
      const normalized = normalizeText(name, 200);
      if (!normalized) {
        return NextResponse.json({ error: 'Name cannot be empty' }, { status: 400 });
      }
      updateData.name = normalized;
    }
    if (description !== undefined) updateData.description = normalizeText(description, 2000);
    if (barcode !== undefined) updateData.barcode = normalizeText(barcode, 150);
    if (category !== undefined) updateData.category = normalizeText(category, 200);
    if (itemType !== undefined) {
      if (!isValidInventoryItemType(itemType)) {
        return NextResponse.json({ error: 'Invalid itemType' }, { status: 400 });
      }
      updateData.itemType = itemType;
    }

    const nextQuantity =
      quantity === undefined ? existing.quantity : Math.max(0, Math.round(Number(quantity)));
    const nextAvailable =
      available === undefined ? existing.available : Math.max(0, Math.round(Number(available)));

    if (!Number.isFinite(nextQuantity) || nextQuantity < 0) {
      return NextResponse.json({ error: 'Quantity must be a non-negative integer' }, { status: 400 });
    }
    if (!Number.isFinite(nextAvailable) || nextAvailable < 0) {
      return NextResponse.json({ error: 'Available must be a non-negative integer' }, { status: 400 });
    }
    if (nextAvailable > nextQuantity) {
      return NextResponse.json(
        { error: 'Available cannot exceed quantity' },
        { status: 400 }
      );
    }

    if (quantity !== undefined) updateData.quantity = nextQuantity;
    if (available !== undefined) updateData.available = nextAvailable;
    if (price !== undefined) {
      const parsedPrice = Number(price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return NextResponse.json({ error: 'Price must be a non-negative number' }, { status: 400 });
      }
      updateData.price = Math.round(parsedPrice * 100);
    }
    if (status !== undefined) {
      const normalized = typeof status === 'string' ? status.trim().toLowerCase() : '';
      if (!VALID_ITEM_STATUSES.has(normalized)) {
        return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
      }
      updateData.status = normalized;
    }
    if (imageUrl !== undefined) updateData.imageUrl = normalizeText(imageUrl, 1000);

    const metadataUpdateRequested =
      serialNumber !== undefined ||
      model !== undefined ||
      yearPurchased !== undefined ||
      depreciationRate !== undefined ||
      specs !== undefined ||
      specsJson !== undefined ||
      itemType !== undefined;

    if (metadataUpdateRequested) {
      if (nextItemType === 'fixed_asset') {
        if (serialNumber !== undefined) updateData.serialNumber = normalizeText(serialNumber, 200);
        if (model !== undefined) updateData.model = normalizeText(model, 200);
        if (yearPurchased !== undefined) {
          updateData.yearPurchased = normalizeYearPurchased(yearPurchased);
        }
        if (depreciationRate !== undefined) {
          updateData.depreciationRate = normalizeDepreciationRate(depreciationRate);
        }
        if (specs !== undefined || specsJson !== undefined) {
          updateData.specsJson = normalizeSpecsJson(specs ?? specsJson);
        }
      } else {
        updateData.serialNumber = null;
        updateData.model = null;
        updateData.yearPurchased = null;
        updateData.depreciationRate = 0;
        updateData.specsJson = null;
      }
    }

    const updated = await db.update(inventoryItems)
      .set(updateData)
      .where(eq(inventoryItems.id, itemId))
      .returning();

    return NextResponse.json(updated[0]);
  } catch (error) {
    console.error('Error updating inventory item:', error);
    return NextResponse.json({ error: 'Failed to update inventory item' }, { status: 500 });
  }
}

// DELETE inventory item
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { id } = await params;
    const itemId = Number(id);
    if (!Number.isInteger(itemId)) {
      return NextResponse.json({ error: 'Invalid item id' }, { status: 400 });
    }
    await db.delete(inventoryItems).where(eq(inventoryItems.id, itemId));
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting inventory item:', error);
    return NextResponse.json({ error: 'Failed to delete inventory item' }, { status: 500 });
  }
}
