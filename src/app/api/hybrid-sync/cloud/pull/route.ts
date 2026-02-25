import { NextRequest, NextResponse } from 'next/server';
import { buildCloudSeedSnapshot, listCloudChanges } from '@/lib/hybrid-sync';
import { verifyHybridRequest } from '@/lib/hybrid-sync-auth';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const verification = await verifyHybridRequest({
      method: request.method,
      pathWithQuery: `${request.nextUrl.pathname}${request.nextUrl.search}`,
      headers: request.headers,
      bodyText: '',
    });

    if (!verification.ok) {
      return NextResponse.json({ error: verification.error }, { status: 401 });
    }

    const search = request.nextUrl.searchParams;
    const seed = search.get('seed') === 'true';
    const limit = Math.max(1, Math.min(Number(search.get('limit') || '200'), 2000));

    if (seed) {
      const snapshot = await buildCloudSeedSnapshot(limit);
      return NextResponse.json(
        {
          mode: 'seed',
          highWaterMark: snapshot.highWaterMark,
          changes: snapshot.changes,
        },
        { status: 200 }
      );
    }

    const since = Math.max(0, Number(search.get('since') || '0'));
    const delta = await listCloudChanges({
      since,
      limit,
      requesterNodeId: verification.peerNodeId,
    });

    return NextResponse.json(
      {
        mode: 'delta',
        changes: delta.changes,
        highWaterMark: delta.highWaterMark,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('GET /api/hybrid-sync/cloud/pull error:', error);
    return NextResponse.json({ error: 'Failed to fetch cloud changes' }, { status: 500 });
  }
}
