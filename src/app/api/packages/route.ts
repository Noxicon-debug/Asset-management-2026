import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { inventoryItems, packageItems, packages } from '@/db/schema';
import { requireAuthUser } from '@/lib/route-auth';
import { PackageComponentInput } from '@/lib/booking-types';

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

const buildPackagesResponse = async (onlyPackageId?: number) => {
  const packageRows = onlyPackageId
    ? await db.select().from(packages).where(eq(packages.id, onlyPackageId))
    : await db.select().from(packages);

  if (packageRows.length === 0) return [];

  const packageIds = packageRows.map((pkg) => pkg.id);
  const componentRows = await db
    .select({
      packageId: packageItems.packageId,
      itemId: packageItems.inventoryItemId,
      quantity: packageItems.quantity,
      itemName: inventoryItems.name,
      itemType: inventoryItems.itemType,
      itemStatus: inventoryItems.status,
      available: inventoryItems.available,
    })
    .from(packageItems)
    .innerJoin(inventoryItems, eq(packageItems.inventoryItemId, inventoryItems.id))
    .where(inArray(packageItems.packageId, packageIds));

  return packageRows.map((pkg) => ({
    ...pkg,
    components: componentRows
      .filter((component) => component.packageId === pkg.id)
      .map((component) => ({
        itemId: component.itemId,
        itemName: component.itemName,
        itemType: component.itemType,
        itemStatus: component.itemStatus,
        available: component.available,
        quantity: component.quantity,
      })),
  }));
};

export async function GET(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const search = request.nextUrl.searchParams.get('search')?.trim().toLowerCase();
    const status = request.nextUrl.searchParams.get('status')?.trim();
    let data = await buildPackagesResponse();

    if (status) {
      data = data.filter((pkg) => pkg.status === status);
    }
    if (search) {
      data = data.filter((pkg) => {
        const componentMatch = pkg.components.some((component) =>
          component.itemName.toLowerCase().includes(search)
        );
        return (
          pkg.name.toLowerCase().includes(search) ||
          (pkg.description || '').toLowerCase().includes(search) ||
          componentMatch
        );
      });
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('GET /api/packages error:', error);
    return NextResponse.json({ error: 'Failed to fetch packages' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const body = await request.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const description =
      typeof body?.description === 'string' && body.description.trim()
        ? body.description.trim()
        : null;
    const status = typeof body?.status === 'string' && body.status.trim() ? body.status.trim() : 'active';
    const parsedComponents = parsePackageComponents(body?.components);

    if (!name) {
      return NextResponse.json({ error: 'Package name is required' }, { status: 400 });
    }
    if (parsedComponents.error) {
      return NextResponse.json(
        { error: parsedComponents.error },
        { status: 400 }
      );
    }

    const components = parsedComponents.components;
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

    const createdPackage = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(packages)
        .values({
          name,
          description,
          status,
        })
        .returning();

      await tx.insert(packageItems).values(
        components.map((component) => ({
          packageId: created.id,
          inventoryItemId: component.itemId,
          quantity: component.quantity,
        }))
      );

      return created;
    });

    const [payload] = await buildPackagesResponse(createdPackage.id);
    return NextResponse.json(payload, { status: 201 });
  } catch (error) {
    console.error('POST /api/packages error:', error);
    return NextResponse.json({ error: 'Failed to create package' }, { status: 500 });
  }
}
