import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { appSettings, hybridSyncConnection } from '@/db/schema';
import { encryptSecret } from '@/lib/secret-crypto';
import { requireAdminUser } from '@/lib/route-auth';

const SETTINGS_ID = 1;
const CONNECTION_ID = 1;

const ensureSettingsRow = async () => {
  await db
    .insert(appSettings)
    .values({
      id: SETTINGS_ID,
      updatedAt: new Date(),
    })
    .onConflictDoNothing();
};

const sanitizeHubUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
};

const sanitizeNodeId = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^[a-zA-Z0-9_.:-]{2,80}$/.test(trimmed)) return null;
  return trimmed;
};

export async function POST(request: NextRequest) {
  try {
    const adminCheck = await requireAdminUser(request);
    if (!adminCheck.ok) return adminCheck.response;

    const body = await request.json().catch(() => ({}));

    const hubUrl = sanitizeHubUrl(body?.hubUrl);
    const peerNodeId = sanitizeNodeId(body?.peerNodeId);
    const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
    const enabled = typeof body?.enabled === 'boolean' ? body.enabled : true;

    if (!hubUrl) {
      return NextResponse.json({ error: 'Valid hubUrl is required' }, { status: 400 });
    }
    if (!peerNodeId) {
      return NextResponse.json({ error: 'Valid peerNodeId is required' }, { status: 400 });
    }
    if (!apiKey || apiKey.length < 24) {
      return NextResponse.json({ error: 'apiKey is required (min 24 chars)' }, { status: 400 });
    }

    const encryptedApiKey = encryptSecret(apiKey);

    await ensureSettingsRow();

    await db
      .insert(hybridSyncConnection)
      .values({
        id: CONNECTION_ID,
        hubUrl,
        peerNodeId,
        apiKeyEncrypted: encryptedApiKey,
        enabled,
        updatedBy: adminCheck.currentUser.id,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: hybridSyncConnection.id,
        set: {
          hubUrl,
          peerNodeId,
          apiKeyEncrypted: encryptedApiKey,
          enabled,
          updatedBy: adminCheck.currentUser.id,
          updatedAt: new Date(),
        },
      });

    await db
      .update(appSettings)
      .set({
        hybridSyncHubUrl: hubUrl,
        updatedBy: adminCheck.currentUser.id,
        updatedAt: new Date(),
      })
      .where(eq(appSettings.id, SETTINGS_ID));

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error('POST /api/settings/admin/credentials error:', error);
    return NextResponse.json({ error: 'Failed to store credentials' }, { status: 500 });
  }
}
