import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { hybridSyncPeers } from '@/db/schema';
import { requireAdminUser } from '@/lib/route-auth';

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ peerId: string }> }
) {
  try {
    const adminCheck = await requireAdminUser(request);
    if (!adminCheck.ok) return adminCheck.response;

    const { peerId } = await context.params;
    const id = Number(peerId);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: 'Invalid peer id' }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const displayName =
      typeof body?.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 120)
        : null;

    const patch: {
      displayName?: string;
      enabled?: boolean;
      updatedAt: Date;
    } = { updatedAt: new Date() };

    if (displayName) patch.displayName = displayName;
    if (typeof body?.enabled === 'boolean') patch.enabled = body.enabled;

    const [updated] = await db
      .update(hybridSyncPeers)
      .set(patch)
      .where(eq(hybridSyncPeers.id, id))
      .returning({
        id: hybridSyncPeers.id,
        nodeId: hybridSyncPeers.nodeId,
        displayName: hybridSyncPeers.displayName,
        enabled: hybridSyncPeers.enabled,
        lastSeenAt: hybridSyncPeers.lastSeenAt,
        updatedAt: hybridSyncPeers.updatedAt,
      });

    if (!updated) {
      return NextResponse.json({ error: 'Peer not found' }, { status: 404 });
    }

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error('PUT /api/hybrid-sync/peers/:peerId error:', error);
    return NextResponse.json({ error: 'Failed to update peer' }, { status: 500 });
  }
}
