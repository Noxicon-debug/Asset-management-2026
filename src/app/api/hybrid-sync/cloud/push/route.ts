import { NextRequest, NextResponse } from 'next/server';
import { verifyHybridRequest } from '@/lib/hybrid-sync-auth';
import { relayIncomingCloudChanges, type HybridChange } from '@/lib/hybrid-sync';

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const normalizeChange = (value: unknown): HybridChange | null => {
  if (!isObject(value)) return null;
  const sourceNodeId = typeof value.sourceNodeId === 'string' ? value.sourceNodeId.trim() : '';
  const sourceChangeId =
    typeof value.sourceChangeId === 'string' ? value.sourceChangeId.trim() : '';
  const entity = typeof value.entity === 'string' ? value.entity.trim() : '';
  const op = value.op === 'delete' ? 'delete' : value.op === 'upsert' ? 'upsert' : null;
  const syncUuid = typeof value.syncUuid === 'string' ? value.syncUuid.trim() : '';
  const occurredAt =
    typeof value.occurredAt === 'string' && value.occurredAt.trim()
      ? value.occurredAt
      : new Date().toISOString();
  const payload = isObject(value.payload) ? value.payload : null;

  if (!sourceNodeId || !sourceChangeId || !entity || !op || !syncUuid) return null;

  return {
    sourceNodeId,
    sourceChangeId,
    entity: entity as HybridChange['entity'],
    op,
    syncUuid,
    payload,
    occurredAt,
    id: Number.isInteger(value.id) ? Number(value.id) : undefined,
    direction: typeof value.direction === 'string' ? value.direction : undefined,
  };
};

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const bodyText = await request.text();
    const verification = await verifyHybridRequest({
      method: request.method,
      pathWithQuery: `${request.nextUrl.pathname}${request.nextUrl.search}`,
      headers: request.headers,
      bodyText,
    });

    if (!verification.ok) {
      return NextResponse.json({ error: verification.error }, { status: 401 });
    }

    const body = JSON.parse(bodyText || '{}') as Record<string, unknown>;
    const rawChanges = Array.isArray(body.changes) ? body.changes : [];
    const changes = rawChanges
      .map((item) => normalizeChange(item))
      .filter((item): item is HybridChange => !!item);

    const summary = await relayIncomingCloudChanges({
      peerNodeId: verification.peerNodeId,
      changes,
    });

    return NextResponse.json(
      {
        accepted: changes.length,
        applied: summary.applied,
        conflicts: summary.conflicts,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('POST /api/hybrid-sync/cloud/push error:', error);
    return NextResponse.json({ error: 'Failed to process cloud push' }, { status: 500 });
  }
}
