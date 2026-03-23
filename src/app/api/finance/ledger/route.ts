import { NextRequest, NextResponse } from 'next/server';
import { getFinanceLedger, parseFinanceFilters } from '@/lib/finance';
import { requireAuthUser } from '@/lib/route-auth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const filters = parseFinanceFilters(request.nextUrl.searchParams);
    const ledger = await getFinanceLedger(filters);
    return NextResponse.json(ledger);
  } catch (error) {
    console.error('GET /api/finance/ledger error:', error);
    return NextResponse.json({ error: 'Failed to load finance ledger' }, { status: 500 });
  }
}
