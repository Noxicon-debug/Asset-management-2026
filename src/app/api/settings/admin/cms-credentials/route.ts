import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { appSettings } from '@/db/schema';
import { requireAdminUser } from '@/lib/route-auth';
import { encryptSecret } from '@/lib/secret-crypto';

const SETTINGS_ID = 1;

const ensureSettingsRow = async () => {
  await db
    .insert(appSettings)
    .values({
      id: SETTINGS_ID,
      updatedAt: new Date(),
    })
    .onConflictDoNothing();
};

export async function POST(request: NextRequest) {
  try {
    const adminCheck = await requireAdminUser(request);
    if (!adminCheck.ok) return adminCheck.response;

    const body = await request.json().catch(() => ({}));
    const tokenInput =
      typeof body?.cmsApiToken === 'string' ? body.cmsApiToken.trim() : undefined;
    const webhookSecretInput =
      typeof body?.cmsWebhookSecret === 'string' ? body.cmsWebhookSecret.trim() : undefined;

    if (tokenInput === undefined && webhookSecretInput === undefined) {
      return NextResponse.json(
        { error: 'cmsApiToken and/or cmsWebhookSecret must be provided' },
        { status: 400 }
      );
    }

    const updates: Partial<typeof appSettings.$inferInsert> = {
      updatedBy: adminCheck.currentUser.id,
      updatedAt: new Date(),
    };

    if (tokenInput !== undefined) {
      updates.cmsApiTokenEncrypted = tokenInput ? encryptSecret(tokenInput) : null;
    }

    if (webhookSecretInput !== undefined) {
      updates.cmsWebhookSecretEncrypted = webhookSecretInput
        ? encryptSecret(webhookSecretInput)
        : null;
    }

    await ensureSettingsRow();

    await db.update(appSettings).set(updates).where(eq(appSettings.id, SETTINGS_ID));

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error('POST /api/settings/admin/cms-credentials error:', error);
    return NextResponse.json({ error: 'Failed to store CMS credentials' }, { status: 500 });
  }
}
