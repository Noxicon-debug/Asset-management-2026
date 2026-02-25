import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { hybridSyncPeers } from '@/db/schema';
import { generateHybridApiKey, hashHybridApiKey } from '@/lib/hybrid-sync-auth';
import { requireAdminUser } from '@/lib/route-auth';

export async function POST(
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

    const apiKey = generateHybridApiKey();
    const keyHash = hashHybridApiKey(apiKey);

    const [updated] = await db
      .update(hybridSyncPeers)
      .set({
        keyHash,
        updatedAt: new Date(),
      })
      .where(eq(hybridSyncPeers.id, id))
      .returning({
        id: hybridSyncPeers.id,
        nodeId: hybridSyncPeers.nodeId,
        displayName: hybridSyncPeers.displayName,
      });

    if (!updated) {
      return NextResponse.json({ error: 'Peer not found' }, { status: 404 });
    }

    return NextResponse.json(
      {
        ...updated,
        apiKey,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('POST /api/hybrid-sync/peers/:peerId/rotate-key error:', error);
    return NextResponse.json({ error: 'Failed to rotate key' }, { status: 500 });
  }
}
