import { NextRequest, NextResponse } from 'next/server';
import {
  applyInventoryBarcodeAction,
  isInventoryScanError,
} from '@/lib/inventory-scan';
import { requireAuthUser } from '@/lib/route-auth';

export async function POST(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const body = await request.json().catch(() => ({}));
    const barcode = typeof body?.barcode === 'string' ? body.barcode : '';
    const quantity = Number(body?.quantity || 1);
    const message = typeof body?.message === 'string' ? body.message : null;

    const result = await applyInventoryBarcodeAction({
      barcode,
      quantity,
      action: 'checkout',
      actorUserId: authCheck.currentUser.id,
      source: 'barcode_scan',
      message,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (isInventoryScanError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('POST /api/inventory/scan/checkout error:', error);
    return NextResponse.json(
      { error: 'Failed to process inventory check-out scan' },
      { status: 500 }
    );
  }
}
