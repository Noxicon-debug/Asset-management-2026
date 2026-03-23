import { NextRequest, NextResponse } from 'next/server';
import { getFinanceSummary, parseFinanceFilters } from '@/lib/finance';
import { requireAuthUser } from '@/lib/route-auth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const filters = parseFinanceFilters(request.nextUrl.searchParams);
    const summary = await getFinanceSummary(filters);
    return NextResponse.json(summary);
  } catch (error) {
    console.error('GET /api/finance/summary error:', error);
    return NextResponse.json({ error: 'Failed to load finance summary' }, { status: 500 });
  }
}
