import { NextRequest, NextResponse } from 'next/server';
import { isValidInventoryItemType } from '@/lib/booking-types';
import {
  buildInventoryTemplateRows,
  contentTypeForFormat,
  fileExtensionForFormat,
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
    const format = parseInventoryExportFormat(searchParams.get('format'));
    const typeParam = searchParams.get('type');
    const itemType =
      typeParam && isValidInventoryItemType(typeParam) ? typeParam : 'fixed_asset';

    const rows = buildInventoryTemplateRows(itemType);
    const fileBuffer = rowsToWorkbookBuffer(rows, format, 'Template');
    const extension = fileExtensionForFormat(format);
    const filename = `inventory-import-template-${itemType}.${extension}`;

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentTypeForFormat(format),
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('GET /api/inventory/import-template error:', error);
    return NextResponse.json(
      { error: 'Failed to generate inventory import template' },
      { status: 500 }
    );
  }
}
