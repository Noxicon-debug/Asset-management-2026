import { NextRequest, NextResponse } from 'next/server';
import { runHybridSyncCycle } from '@/lib/hybrid-sync';
import { requireAdminUser } from '@/lib/route-auth';

const isWorkerRequest = (request: NextRequest) => {
  const key = request.headers.get('x-sync-worker-key');
  return !!key && !!process.env.SYNC_WORKER_KEY && key === process.env.SYNC_WORKER_KEY;
};

export async function POST(request: NextRequest) {
  try {
    if (!isWorkerRequest(request)) {
      const adminCheck = await requireAdminUser(request);
      if (!adminCheck.ok) return adminCheck.response;
    }

    const summary = await runHybridSyncCycle();
    return NextResponse.json(summary, { status: 200 });
  } catch (error) {
    console.error('POST /api/hybrid-sync/run error:', error);
    return NextResponse.json({ error: 'Failed to run hybrid sync' }, { status: 500 });
  }
}
