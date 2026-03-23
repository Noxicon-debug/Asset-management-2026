import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { appSettings } from '@/db/schema';
import {
  AppSettings,
  DEFAULT_APP_SETTINGS,
  normalizeAppSettings,
  toAdminSettingsResponse,
  toPublicSettingsResponse,
  validateSettingsUpdate,
} from '@/lib/app-settings';
import { requireAdminUser } from '@/lib/route-auth';

const SETTINGS_ID = 1;
export const dynamic = 'force-dynamic';

const ensureSettingsRow = async () => {
  await db
    .insert(appSettings)
    .values({
      id: SETTINGS_ID,
      updatedAt: new Date(),
    })
    .onConflictDoNothing();
};

const getSettings = async (): Promise<AppSettings> => {
  await ensureSettingsRow();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.id, SETTINGS_ID))
    .limit(1);
  return normalizeAppSettings(row);
};

export async function GET() {
  try {
    const settings = await getSettings();
    return NextResponse.json(toPublicSettingsResponse(settings), { status: 200 });
  } catch (error) {
    console.error('GET /api/settings error:', error);
    return NextResponse.json(toPublicSettingsResponse(DEFAULT_APP_SETTINGS), {
      status: 200,
      headers: {
        'x-settings-fallback': 'default',
      },
    });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const adminCheck = await requireAdminUser(request);
    if (!adminCheck.ok) return adminCheck.response;

    const body = await request.json();
    const { data, errors } = validateSettingsUpdate(body);

    if (errors.length > 0) {
      return NextResponse.json(
        { error: 'Validation failed', details: errors },
        { status: 400 }
      );
    }

    await ensureSettingsRow();

    const [updated] = await db
      .update(appSettings)
      .set({
        ...data,
        updatedBy: adminCheck.currentUser.id,
        updatedAt: new Date(),
      })
      .where(eq(appSettings.id, SETTINGS_ID))
      .returning();

    return NextResponse.json(
      toAdminSettingsResponse(normalizeAppSettings(updated)),
      { status: 200 }
    );
  } catch (error) {
    console.error('PUT /api/settings error:', error);
    return NextResponse.json(
      { error: 'Failed to save settings' },
      { status: 500 }
    );
  }
}
