import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { hybridSyncPeers } from '@/db/schema';
import { generateHybridApiKey, hashHybridApiKey } from '@/lib/hybrid-sync-auth';
import { requireAdminUser } from '@/lib/route-auth';

const sanitizeNodeId = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^[a-zA-Z0-9_.:-]{2,80}$/.test(trimmed)) return null;
  return trimmed;
};

export async function GET(request: NextRequest) {
  try {
    const adminCheck = await requireAdminUser(request);
    if (!adminCheck.ok) return adminCheck.response;

    const peers = await db
      .select({
        id: hybridSyncPeers.id,
        nodeId: hybridSyncPeers.nodeId,
        displayName: hybridSyncPeers.displayName,
        enabled: hybridSyncPeers.enabled,
        lastSeenAt: hybridSyncPeers.lastSeenAt,
        createdAt: hybridSyncPeers.createdAt,
        updatedAt: hybridSyncPeers.updatedAt,
      })
      .from(hybridSyncPeers)
      .orderBy(hybridSyncPeers.id);

    return NextResponse.json(peers, { status: 200 });
  } catch (error) {
    console.error('GET /api/hybrid-sync/peers error:', error);
    return NextResponse.json({ error: 'Failed to load peers' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const adminCheck = await requireAdminUser(request);
    if (!adminCheck.ok) return adminCheck.response;

    const body = await request.json().catch(() => ({}));
    const nodeId = sanitizeNodeId(body?.nodeId);
    const displayName =
      typeof body?.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 120)
        : null;

    if (!nodeId) {
      return NextResponse.json({ error: 'Valid nodeId is required' }, { status: 400 });
    }

    const [existing] = await db
      .select({ id: hybridSyncPeers.id })
      .from(hybridSyncPeers)
      .where(eq(hybridSyncPeers.nodeId, nodeId))
      .limit(1);

    if (existing) {
      return NextResponse.json({ error: 'Peer nodeId already exists' }, { status: 409 });
    }

    const apiKey = generateHybridApiKey();
    const keyHash = hashHybridApiKey(apiKey);

    const [created] = await db
      .insert(hybridSyncPeers)
      .values({
        nodeId,
        displayName: displayName || nodeId,
        keyHash,
        enabled: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning({
        id: hybridSyncPeers.id,
        nodeId: hybridSyncPeers.nodeId,
        displayName: hybridSyncPeers.displayName,
        enabled: hybridSyncPeers.enabled,
      });

    return NextResponse.json(
      {
        ...created,
        apiKey,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST /api/hybrid-sync/peers error:', error);
    return NextResponse.json({ error: 'Failed to create peer' }, { status: 500 });
  }
}
