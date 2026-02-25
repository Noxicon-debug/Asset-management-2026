import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { bookings, inventoryItems, packageItems, packages } from '@/db/schema';
import { PackageComponentInput } from '@/lib/booking-types';
import { requireAuthUser } from '@/lib/route-auth';

const parsePackageComponents = (
  raw: unknown
): { components: PackageComponentInput[]; error?: string } => {
  if (!Array.isArray(raw)) {
    return { components: [], error: 'components must be an array' };
  }
  if (raw.length === 0) {
    return { components: [], error: 'At least one package component is required' };
  }

  const seen = new Set<number>();
  const components: PackageComponentInput[] = [];

  for (let index = 0; index < raw.length; index += 1) {
    const entry = raw[index] as { itemId?: unknown; quantity?: unknown };
    const itemId = Number(entry?.itemId);
    const quantity = Number(entry?.quantity);

    if (!Number.isInteger(itemId) || itemId <= 0) {
      return {
        components: [],
        error: `components[${index}].itemId must be a positive integer`,
      };
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return {
        components: [],
        error: `components[${index}].quantity must be a positive integer`,
      };
    }
    if (seen.has(itemId)) {
      return {
        components: [],
        error: `Duplicate component itemId ${itemId} is not allowed`,
      };
    }

    seen.add(itemId);
    components.push({ itemId, quantity });
  }

  return { components };
};

const packageByIdResponse = async (id: number) => {
  const [pkg] = await db.select().from(packages).where(eq(packages.id, id)).limit(1);
  if (!pkg) return null;

  const components = await db
    .select({
      itemId: packageItems.inventoryItemId,
      quantity: packageItems.quantity,
      itemName: inventoryItems.name,
      itemType: inventoryItems.itemType,
      itemStatus: inventoryItems.status,
      available: inventoryItems.available,
    })
    .from(packageItems)
    .innerJoin(inventoryItems, eq(packageItems.inventoryItemId, inventoryItems.id))
    .where(eq(packageItems.packageId, id));

  return { ...pkg, components };
};

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { id } = await params;
    const packageId = Number(id);
    if (!Number.isInteger(packageId)) {
      return NextResponse.json({ error: 'Invalid package id' }, { status: 400 });
    }

    const payload = await packageByIdResponse(packageId);
    if (!payload) {
      return NextResponse.json({ error: 'Package not found' }, { status: 404 });
    }

    return NextResponse.json(payload);
  } catch (error) {
    console.error('GET /api/packages/:id error:', error);
    return NextResponse.json({ error: 'Failed to fetch package' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { id } = await params;
    const packageId = Number(id);
    if (!Number.isInteger(packageId)) {
      return NextResponse.json({ error: 'Invalid package id' }, { status: 400 });
    }

    const [existingPackage] = await db
      .select({ id: packages.id })
      .from(packages)
      .where(eq(packages.id, packageId))
      .limit(1);
    if (!existingPackage) {
      return NextResponse.json({ error: 'Package not found' }, { status: 404 });
    }

    const body = await request.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : undefined;
    const description =
      typeof body?.description === 'string'
        ? body.description.trim() || null
        : undefined;
    const status =
      typeof body?.status === 'string' && body.status.trim()
        ? body.status.trim()
        : undefined;
    const componentsRaw = body?.components;
    const parsedComponents =
      componentsRaw === undefined ? undefined : parsePackageComponents(componentsRaw);
    const components = parsedComponents?.components;

    if (name !== undefined && !name) {
      return NextResponse.json({ error: 'Package name cannot be empty' }, { status: 400 });
    }
    if (parsedComponents?.error) {
      return NextResponse.json(
        { error: parsedComponents.error },
        { status: 400 }
      );
    }

    if (components) {
      const componentItemIds = components.map((component) => component.itemId);
      const existingItems = await db
        .select({ id: inventoryItems.id })
        .from(inventoryItems)
        .where(inArray(inventoryItems.id, componentItemIds));

      if (existingItems.length !== componentItemIds.length) {
        return NextResponse.json(
          { error: 'One or more component items were not found' },
          { status: 400 }
        );
      }
    }

    await db.transaction(async (tx) => {
      const updates: Record<string, unknown> = {
        updatedAt: new Date(),
      };
      if (name !== undefined) updates.name = name;
      if (description !== undefined) updates.description = description;
      if (status !== undefined) updates.status = status;

      await tx.update(packages).set(updates).where(eq(packages.id, packageId));

      if (components) {
        await tx.delete(packageItems).where(eq(packageItems.packageId, packageId));
        await tx.insert(packageItems).values(
          components.map((component) => ({
            packageId,
            inventoryItemId: component.itemId,
            quantity: component.quantity,
          }))
        );
      }
    });

    const payload = await packageByIdResponse(packageId);
    return NextResponse.json(payload);
  } catch (error) {
    console.error('PUT /api/packages/:id error:', error);
    return NextResponse.json({ error: 'Failed to update package' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { id } = await params;
    const packageId = Number(id);
    if (!Number.isInteger(packageId)) {
      return NextResponse.json({ error: 'Invalid package id' }, { status: 400 });
    }

    const [activeBooking] = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(
        and(
          eq(bookings.packageId, packageId),
          inArray(bookings.status, ['draft', 'confirmed', 'in_progress'])
        )
      )
      .limit(1);

    if (activeBooking) {
      return NextResponse.json(
        { error: 'Cannot delete package with active bookings' },
        { status: 409 }
      );
    }

    await db.transaction(async (tx) => {
      await tx.delete(packageItems).where(eq(packageItems.packageId, packageId));
      await tx.delete(packages).where(eq(packages.id, packageId));
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/packages/:id error:', error);
    return NextResponse.json({ error: 'Failed to delete package' }, { status: 500 });
  }
}
