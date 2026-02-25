import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { appSettings } from '@/db/schema';
import {
  AppSettings,
  DEFAULT_APP_SETTINGS,
  normalizeAppSettings,
  toPublicSettingsResponse,
  validateSettingsUpdate,
} from '@/lib/app-settings';
import { requireAdminUser } from '@/lib/route-auth';

const SETTINGS_ID = 1;

const ensureSettingsRow = async () => {
  await db
    .insert(appSettings)
    .values({
      id: SETTINGS_ID,
      appName: DEFAULT_APP_SETTINGS.appName,
      appTagline: DEFAULT_APP_SETTINGS.appTagline,
      logoUrl: DEFAULT_APP_SETTINGS.logoUrl,
      faviconUrl: DEFAULT_APP_SETTINGS.faviconUrl,
      themeMode: DEFAULT_APP_SETTINGS.themeMode,
      accentColor: DEFAULT_APP_SETTINGS.accentColor,
      backgroundMode: DEFAULT_APP_SETTINGS.backgroundMode,
      backgroundImageUrl: DEFAULT_APP_SETTINGS.backgroundImageUrl,
      backgroundGradientFrom: DEFAULT_APP_SETTINGS.backgroundGradientFrom,
      backgroundGradientTo: DEFAULT_APP_SETTINGS.backgroundGradientTo,
      backgroundOverlayOpacity: DEFAULT_APP_SETTINGS.backgroundOverlayOpacity,
      density: DEFAULT_APP_SETTINGS.density,
      radius: DEFAULT_APP_SETTINGS.radius,
      locale: DEFAULT_APP_SETTINGS.locale,
      timezone: DEFAULT_APP_SETTINGS.timezone,
      dateFormat: DEFAULT_APP_SETTINGS.dateFormat,
      enableGoogleCalendar: DEFAULT_APP_SETTINGS.enableGoogleCalendar,
      enableMicrosoftTeams: DEFAULT_APP_SETTINGS.enableMicrosoftTeams,
      bookingSyncIntervalSeconds: DEFAULT_APP_SETTINGS.bookingSyncIntervalSeconds,
      nasRootPath: DEFAULT_APP_SETTINGS.nasRootPath,
      enableProjectStorage: DEFAULT_APP_SETTINGS.enableProjectStorage,
      allowSmallFileUploads: DEFAULT_APP_SETTINGS.allowSmallFileUploads,
      smallUploadMaxMb: DEFAULT_APP_SETTINGS.smallUploadMaxMb,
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
    return NextResponse.json(
      { error: 'Failed to load settings' },
      { status: 500 }
    );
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
      toPublicSettingsResponse(normalizeAppSettings(updated)),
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
