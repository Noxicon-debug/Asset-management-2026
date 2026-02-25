import { NextRequest, NextResponse } from 'next/server';
import { disconnectOAuthProvider } from '@/lib/integration-oauth';
import { requireAdminUser } from '@/lib/route-auth';

export async function POST(request: NextRequest) {
  const adminCheck = await requireAdminUser(request);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    await disconnectOAuthProvider({
      provider: 'microsoft',
      updatedBy: adminCheck.currentUser.id,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to disconnect Microsoft integration' },
      { status: 500 }
    );
  }
}
