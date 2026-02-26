import { NextRequest, NextResponse } from 'next/server';
import { and, eq, ilike, or } from 'drizzle-orm';
import { db } from '@/db';
import { inventoryItems } from '@/db/schema';
import { isValidInventoryItemType } from '@/lib/booking-types';
import {
  contentTypeForFormat,
  fileExtensionForFormat,
  inventoryDbRowsToRoundTripRows,
  parseInventoryExportFormat,
  rowsToWorkbookBuffer,
} from '@/lib/inventory-files';
import { requireAuthUser } from '@/lib/route-auth';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const searchParams = request.nextUrl.searchParams;
    const type = searchParams.get('type');
    const status = searchParams.get('status');
    const search = searchParams.get('search');
    const format = parseInventoryExportFormat(searchParams.get('format'));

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

    const rows =
      conditions.length > 0
        ? await db.select().from(inventoryItems).where(and(...conditions))
        : await db.select().from(inventoryItems);

    const workbookRows = inventoryDbRowsToRoundTripRows(rows);
    const fileBuffer = rowsToWorkbookBuffer(workbookRows, format, 'Inventory');
    const extension = fileExtensionForFormat(format);
    const scope = type && isValidInventoryItemType(type) ? type : 'all';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `inventory-${scope}-${stamp}.${extension}`;

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentTypeForFormat(format),
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('GET /api/inventory/export error:', error);
    return NextResponse.json({ error: 'Failed to export inventory' }, { status: 500 });
  }
}
