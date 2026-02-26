import { NextRequest, NextResponse } from 'next/server';
import { getHybridStatus } from '@/lib/hybrid-sync';
import { requireAdminUser } from '@/lib/route-auth';

export async function GET(request: NextRequest) {
  try {
    const authCheck = await requireAdminUser(request);
    if (!authCheck.ok) return authCheck.response;

    const status = await getHybridStatus();
    return NextResponse.json(status, { status: 200 });
  } catch (error) {
    console.error('GET /api/hybrid-sync/status error:', error);
    return NextResponse.json({ error: 'Failed to load hybrid sync status' }, { status: 500 });
  }
}
