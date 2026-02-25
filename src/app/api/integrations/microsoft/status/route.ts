import { NextRequest, NextResponse } from 'next/server';
import { getProviderStatus } from '@/lib/integration-oauth';
import { requireAuthUser } from '@/lib/route-auth';

export async function GET(request: NextRequest) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const status = await getProviderStatus('microsoft');
    return NextResponse.json(status);
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to load Microsoft integration status' },
      { status: 500 }
    );
  }
}
