import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { inventoryImportErrors, inventoryImportRuns } from '@/db/schema';
import { requireAdminUser } from '@/lib/route-auth';

export const runtime = 'nodejs';

import { escapeSpreadsheetFormula } from '@/lib/inventory-files';

const csvEscape = (value: string) => `"${escapeSpreadsheetFormula(value).replace(/"/g, '""')}"`;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ runId: string }> }
) {
  try {
    const adminCheck = await requireAdminUser(request);
    if (!adminCheck.ok) return adminCheck.response;

    const { runId: rawRunId } = await params;
    const runId = Number(rawRunId);
    if (!Number.isInteger(runId)) {
      return NextResponse.json({ error: 'Invalid run id' }, { status: 400 });
    }

    const [run] = await db
      .select({
        id: inventoryImportRuns.id,
        fileName: inventoryImportRuns.fileName,
      })
      .from(inventoryImportRuns)
      .where(eq(inventoryImportRuns.id, runId))
      .limit(1);

    if (!run) {
      return NextResponse.json({ error: 'Import run not found' }, { status: 404 });
    }

    const errors = await db
      .select({
        rowNumber: inventoryImportErrors.rowNumber,
        barcode: inventoryImportErrors.barcode,
        message: inventoryImportErrors.message,
        rawRow: inventoryImportErrors.rawRow,
      })
      .from(inventoryImportErrors)
      .where(eq(inventoryImportErrors.runId, runId));

    const lines = ['row_number,barcode,message,raw_row'];
    for (const error of errors) {
      lines.push(
        [
          String(error.rowNumber),
          csvEscape(error.barcode || ''),
          csvEscape(error.message || ''),
          csvEscape(error.rawRow || ''),
        ].join(',')
      );
    }
    const csv = `${lines.join('\n')}\n`;

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="inventory-import-${run.id}-errors.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('GET /api/inventory/import/:runId/errors.csv error:', error);
    return NextResponse.json(
      { error: 'Failed to generate import error report' },
      { status: 500 }
    );
  }
}
