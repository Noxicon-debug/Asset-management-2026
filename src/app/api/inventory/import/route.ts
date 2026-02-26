import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import {
  inventoryImportErrors,
  inventoryImportRuns,
  inventoryItems,
} from '@/db/schema';
import { isValidInventoryItemType } from '@/lib/booking-types';
import {
  INVENTORY_FILE_MAX_SIZE_BYTES,
  INVENTORY_IMPORT_MAX_ROWS,
  normalizeInventoryImportRow,
  readInventoryUpload,
} from '@/lib/inventory-files';
import { requireAdminUser } from '@/lib/route-auth';

export const runtime = 'nodejs';

const filterBlankRows = (rows: Array<Record<string, unknown>>) =>
  rows.filter((row) =>
    Object.values(row).some((value) => {
      if (typeof value === 'number') return Number.isFinite(value);
      if (typeof value === 'string') return value.trim().length > 0;
      return value !== null && value !== undefined;
    })
  );

export async function POST(request: NextRequest) {
  try {
    const adminCheck = await requireAdminUser(request);
    if (!adminCheck.ok) return adminCheck.response;

    const typeParam = request.nextUrl.searchParams.get('type');
    if (!typeParam || !isValidInventoryItemType(typeParam)) {
      return NextResponse.json(
        { error: 'Query param "type" must be fixed_asset or consumable' },
        { status: 400 }
      );
    }

    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'file is required' }, { status: 400 });
    }
    if (file.size <= 0) {
      return NextResponse.json({ error: 'Uploaded file is empty' }, { status: 400 });
    }
    if (file.size > INVENTORY_FILE_MAX_SIZE_BYTES) {
      return NextResponse.json(
        {
          error: `File too large. Max size is ${Math.round(
            INVENTORY_FILE_MAX_SIZE_BYTES / (1024 * 1024)
          )}MB`,
        },
        { status: 400 }
      );
    }

    const fileBuffer = Buffer.from(await file.arrayBuffer());
    const parsed = await readInventoryUpload(file.name || 'inventory.csv', fileBuffer);
    const rows = filterBlankRows(parsed.rows);

    if (rows.length === 0) {
      return NextResponse.json({ error: 'No data rows found in file' }, { status: 400 });
    }
    if (rows.length > INVENTORY_IMPORT_MAX_ROWS) {
      return NextResponse.json(
        {
          error: `Too many rows. Max allowed is ${INVENTORY_IMPORT_MAX_ROWS}`,
        },
        { status: 400 }
      );
    }

    const [run] = await db
      .insert(inventoryImportRuns)
      .values({
        fileName: file.name || 'inventory-import',
        fileFormat: parsed.format,
        itemType: typeParam,
        totalRows: rows.length,
        status: 'processing',
        uploadedBy: adminCheck.currentUser.id,
      })
      .returning();

    let createdCount = 0;
    let updatedCount = 0;
    const rowErrors: Array<{
      rowNumber: number;
      barcode: string | null;
      message: string;
      rawRow: string;
    }> = [];

    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      const rowNumber = index + 2;
      const normalized = normalizeInventoryImportRow(row, typeParam);

      if (!normalized.ok) {
        rowErrors.push({
          rowNumber,
          barcode: null,
          message: normalized.message,
          rawRow: JSON.stringify(row).slice(0, 2000),
        });
        continue;
      }

      try {
        const [existing] = await db
          .select({ id: inventoryItems.id })
          .from(inventoryItems)
          .where(eq(inventoryItems.barcode, normalized.value.barcode))
          .limit(1);

        if (existing) {
          await db
            .update(inventoryItems)
            .set({
              name: normalized.value.name,
              description: normalized.value.description,
              category: normalized.value.category,
              serialNumber: normalized.value.serialNumber,
              model: normalized.value.model,
              yearPurchased: normalized.value.yearPurchased,
              depreciationRate: normalized.value.depreciationRate,
              specsJson: normalized.value.specsJson,
              itemType: normalized.value.itemType,
              quantity: normalized.value.quantity,
              available: normalized.value.available,
              price: normalized.value.priceCents,
              status: normalized.value.status,
              imageUrl: normalized.value.imageUrl,
              updatedAt: new Date(),
            })
            .where(eq(inventoryItems.id, existing.id));
          updatedCount += 1;
        } else {
          await db.insert(inventoryItems).values({
            barcode: normalized.value.barcode,
            name: normalized.value.name,
            description: normalized.value.description,
            category: normalized.value.category,
            serialNumber: normalized.value.serialNumber,
            model: normalized.value.model,
            yearPurchased: normalized.value.yearPurchased,
            depreciationRate: normalized.value.depreciationRate,
            specsJson: normalized.value.specsJson,
            itemType: normalized.value.itemType,
            quantity: normalized.value.quantity,
            available: normalized.value.available,
            price: normalized.value.priceCents,
            status: normalized.value.status,
            imageUrl: normalized.value.imageUrl,
          });
          createdCount += 1;
        }
      } catch (error) {
        rowErrors.push({
          rowNumber,
          barcode: normalized.value.barcode,
          message: (error as Error).message || 'Failed to upsert row',
          rawRow: JSON.stringify(row).slice(0, 2000),
        });
      }
    }

    if (rowErrors.length > 0) {
      await db.insert(inventoryImportErrors).values(
        rowErrors.map((entry) => ({
          runId: run.id,
          rowNumber: entry.rowNumber,
          barcode: entry.barcode,
          message: entry.message.slice(0, 500),
          rawRow: entry.rawRow,
        }))
      );
    }

    await db
      .update(inventoryImportRuns)
      .set({
        createdCount,
        updatedCount,
        failedCount: rowErrors.length,
        status: rowErrors.length > 0 ? 'completed_with_errors' : 'completed',
      })
      .where(eq(inventoryImportRuns.id, run.id));

    return NextResponse.json(
      {
        runId: run.id,
        fileFormat: parsed.format,
        totalRows: rows.length,
        createdCount,
        updatedCount,
        failedCount: rowErrors.length,
        errorReportUrl:
          rowErrors.length > 0
            ? `/api/inventory/import/${run.id}/errors.csv`
            : null,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('POST /api/inventory/import error:', error);
    return NextResponse.json({ error: 'Failed to import inventory file' }, { status: 500 });
  }
}
