import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { inventoryItems } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { requireAuthUser } from '@/lib/route-auth';

// GET item by barcode
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { code } = await params;
    const item = await db.select().from(inventoryItems).where(eq(inventoryItems.barcode, code));
    
    if (!item.length) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    }

    return NextResponse.json(item[0]);
  } catch (error) {
    console.error('Error fetching item by barcode:', error);
    return NextResponse.json({ error: 'Failed to fetch item' }, { status: 500 });
  }
}
