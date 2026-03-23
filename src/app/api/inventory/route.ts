import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { inventoryItems } from '@/db/schema';
import { and, eq, ilike, or } from 'drizzle-orm';
import { isValidInventoryItemType } from '@/lib/booking-types';
import { requireAuthUser } from '@/lib/route-auth';

const VALID_ITEM_STATUSES = new Set(['available', 'maintenance', 'retired']);
export const dynamic = 'force-dynamic';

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
          ilike(inventoryItems.barcode, value),
          ilike(inventoryItems.serialNumber, value),
          ilike(inventoryItems.model, value)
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
      serialNumber,
      model,
      yearPurchased,
      depreciationRate,
      specs,
      specsJson,
      itemType,
      quantity,
      price,
      status,
      imageUrl,
    } = body;

    const normalizedName = normalizeText(name, 200);

    if (!normalizedName || price === undefined) {
      return NextResponse.json({ error: 'Name and price are required' }, { status: 400 });
    }

    const parsedItemType = isValidInventoryItemType(itemType) ? itemType : 'fixed_asset';
    const normalizedQuantity = Number(quantity || 0);
    const normalizedPrice = Number(price);
    const statusText = typeof status === 'string' ? status.trim().toLowerCase() : '';
    const normalizedStatus =
      VALID_ITEM_STATUSES.has(statusText)
        ? statusText
        : 'available';

    const normalizedDescription = normalizeText(description, 2000);
    const normalizedBarcode = normalizeText(barcode, 150);
    const normalizedCategory = normalizeText(category, 200);
    const normalizedImageUrl = normalizeText(imageUrl, 1000);
    const normalizedSerial = parsedItemType === 'fixed_asset' ? normalizeText(serialNumber, 200) : null;
    const normalizedModel = parsedItemType === 'fixed_asset' ? normalizeText(model, 200) : null;
    const normalizedYear =
      parsedItemType === 'fixed_asset' ? normalizeYearPurchased(yearPurchased) : null;
    const normalizedDepreciation =
      parsedItemType === 'fixed_asset' ? normalizeDepreciationRate(depreciationRate) : 0;
    const normalizedSpecs =
      parsedItemType === 'fixed_asset' ? normalizeSpecsJson(specs ?? specsJson) : null;

    if (!Number.isFinite(normalizedPrice)) {
      return NextResponse.json({ error: 'Price must be a valid number' }, { status: 400 });
    }
    if (!Number.isFinite(normalizedQuantity) || normalizedQuantity < 0) {
      return NextResponse.json({ error: 'Quantity must be a non-negative number' }, { status: 400 });
    }

    const newItem = await db.insert(inventoryItems).values({
      name: normalizedName,
      description: normalizedDescription,
      barcode: normalizedBarcode,
      category: normalizedCategory,
      serialNumber: normalizedSerial,
      model: normalizedModel,
      yearPurchased: normalizedYear,
      depreciationRate: normalizedDepreciation,
      specsJson: normalizedSpecs,
      itemType: parsedItemType,
      quantity: normalizedQuantity,
      available: normalizedQuantity,
      price: Math.round(normalizedPrice * 100), // convert to cents
      status: normalizedStatus,
      imageUrl: normalizedImageUrl,
    }).returning();

    return NextResponse.json(newItem[0], { status: 201 });
  } catch (error) {
    console.error('Error creating inventory item:', error);
    return NextResponse.json({ error: 'Failed to create inventory item' }, { status: 500 });
  }
}
