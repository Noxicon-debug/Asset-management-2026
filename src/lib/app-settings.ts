import { appSettings } from '@/db/schema';

export const THEME_MODES = ['system', 'light', 'dark'] as const;
export const BACKGROUND_MODES = ['gradient', 'image', 'solid'] as const;
export const DENSITIES = ['compact', 'comfortable', 'spacious'] as const;
export const RADII = ['sm', 'md', 'lg'] as const;
export const DEPLOYMENT_MODES = ['standalone', 'cloud_hub', 'onprem_edge'] as const;
export const CMS_PROVIDERS = ['generic'] as const;

export type ThemeMode = (typeof THEME_MODES)[number];
export type BackgroundMode = (typeof BACKGROUND_MODES)[number];
export type DensityMode = (typeof DENSITIES)[number];
export type RadiusMode = (typeof RADII)[number];
export type DeploymentMode = (typeof DEPLOYMENT_MODES)[number];
export type CmsProvider = (typeof CMS_PROVIDERS)[number];

export type AppSettings = {
  syncUuid: string;
  appName: string;
  appTagline: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  themeMode: ThemeMode;
  accentColor: string;
  backgroundMode: BackgroundMode;
  backgroundImageUrl: string | null;
  backgroundGradientFrom: string;
  backgroundGradientTo: string;
  backgroundOverlayOpacity: number; // 0..100
  density: DensityMode;
  radius: RadiusMode;
  locale: string;
  timezone: string;
  dateFormat: string;
  financeCurrencyCode: string;
  enableGoogleCalendar: boolean;
  enableMicrosoftTeams: boolean;
  bookingSyncIntervalSeconds: number;
  nasRootPath: string;
  enableProjectStorage: boolean;
  allowSmallFileUploads: boolean;
  smallUploadMaxMb: number;
  deploymentMode: DeploymentMode;
  instanceId: string;
  instanceName: string;
  hybridSyncEnabled: boolean;
  hybridSyncHubUrl: string | null;
  hybridSyncIntervalSeconds: number;
  hybridSyncBatchSize: number;
  hybridSyncTimeoutSeconds: number;
  hybridSyncMaxRetries: number;
  hybridSyncBackoffSeconds: number;
  hybridSyncPushEnabled: boolean;
  hybridSyncPullEnabled: boolean;
  hybridSyncIncludeSettings: boolean;
  hybridSyncIncludeSmallUploads: boolean;
  hybridSyncSmallUploadMaxMb: number;
  maintenanceMode: boolean;
  readOnlyMode: boolean;
  maintenanceBanner: string;
  activityRetentionDays: number;
  conflictRetentionDays: number;
  tombstoneRetentionDays: number;
  cmsEnabled: boolean;
  cmsProvider: CmsProvider;
  cmsBaseUrl: string | null;
  cmsContentEndpoint: string;
  cmsCacheTtlSeconds: number;
  cmsWebhookEnabled: boolean;
  cmsLastSyncedAt: Date | null;
  cmsSyncStatus: string;
  cmsSyncError: string | null;
  updatedBy: string | null;
  updatedAt: Date;
};

export type AppSettingsUpdateInput = Partial<
  Omit<AppSettings, 'updatedAt' | 'updatedBy' | 'syncUuid'>
>;

export type AppSettingsPublicResponse = Pick<
  AppSettings,
  | 'appName'
  | 'appTagline'
  | 'logoUrl'
  | 'faviconUrl'
  | 'themeMode'
  | 'accentColor'
  | 'backgroundMode'
  | 'backgroundImageUrl'
  | 'backgroundGradientFrom'
  | 'backgroundGradientTo'
  | 'backgroundOverlayOpacity'
  | 'density'
  | 'radius'
  | 'locale'
  | 'timezone'
  | 'dateFormat'
  | 'financeCurrencyCode'
  | 'enableGoogleCalendar'
  | 'enableMicrosoftTeams'
  | 'bookingSyncIntervalSeconds'
  | 'hybridSyncEnabled'
  | 'hybridSyncIntervalSeconds'
  | 'cmsEnabled'
  | 'cmsCacheTtlSeconds'
  | 'cmsLastSyncedAt'
  | 'cmsSyncStatus'
  | 'maintenanceMode'
  | 'readOnlyMode'
  | 'maintenanceBanner'
  | 'updatedAt'
>;

export type AppSettingsAdminResponse = Omit<AppSettings, 'updatedBy'>;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  syncUuid: '00000000-0000-0000-0000-000000000000',
  appName: 'Inventory System',
  appTagline: 'Manage inventory, bookings, and payments',
  logoUrl: null,
  faviconUrl: null,
  themeMode: 'system',
  accentColor: '#22a06b',
  backgroundMode: 'image',
  backgroundImageUrl:
    'https://slelguoygbfzlpylpxfs.supabase.co/storage/v1/object/public/project-uploads/aa6e5bbc-bf9a-476a-9b40-5d6c141eb28d/generated_images/silhouette-of-a-tribal-group-of-people-s-c9815e9f-20251119052901.jpg',
  backgroundGradientFrom: '#22a06b',
  backgroundGradientTo: '#000000',
  backgroundOverlayOpacity: 10,
  density: 'comfortable',
  radius: 'md',
  locale: 'en-US',
  timezone: 'UTC',
  dateFormat: 'yyyy-MM-dd',
  financeCurrencyCode: 'PGK',
  enableGoogleCalendar: false,
  enableMicrosoftTeams: false,
  bookingSyncIntervalSeconds: 60,
  nasRootPath: '/mnt/hybrid-nas/projects',
  enableProjectStorage: true,
  allowSmallFileUploads: true,
  smallUploadMaxMb: 50,
  deploymentMode: 'standalone',
  instanceId: 'local-instance',
  instanceName: 'Local Instance',
  hybridSyncEnabled: false,
  hybridSyncHubUrl: null,
  hybridSyncIntervalSeconds: 60,
  hybridSyncBatchSize: 200,
  hybridSyncTimeoutSeconds: 15,
  hybridSyncMaxRetries: 5,
  hybridSyncBackoffSeconds: 10,
  hybridSyncPushEnabled: true,
  hybridSyncPullEnabled: true,
  hybridSyncIncludeSettings: true,
  hybridSyncIncludeSmallUploads: true,
  hybridSyncSmallUploadMaxMb: 25,
  maintenanceMode: false,
  readOnlyMode: false,
  maintenanceBanner: '',
  activityRetentionDays: 180,
  conflictRetentionDays: 180,
  tombstoneRetentionDays: 90,
  cmsEnabled: false,
  cmsProvider: 'generic',
  cmsBaseUrl: null,
  cmsContentEndpoint: '/content',
  cmsCacheTtlSeconds: 300,
  cmsWebhookEnabled: true,
  cmsLastSyncedAt: null,
  cmsSyncStatus: 'idle',
  cmsSyncError: null,
  updatedBy: null,
  updatedAt: new Date(0),
};

export type AppSettingsRow = typeof appSettings.$inferSelect;

const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;
const NODE_ID_REGEX = /^[a-zA-Z0-9_.:-]{2,80}$/;
const CURRENCY_CODE_REGEX = /^[A-Z]{3}$/;

const toNullableText = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const isAllowedValue = <T extends readonly string[]>(
  value: unknown,
  allowed: T
): value is T[number] => typeof value === 'string' && allowed.includes(value);

const sanitizeUrl = (value: unknown): string | null => {
  const str = toNullableText(value);
  if (!str) return null;
  if (str.startsWith('/')) return str;
  try {
    const parsed = new URL(str);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
};

const sanitizeColor = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return HEX_COLOR_REGEX.test(trimmed) ? trimmed : fallback;
};

const sanitizeText = (value: unknown, fallback: string, maxLength = 200): string => {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLength);
};

const sanitizeNodeId = (value: unknown, fallback: string) => {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!NODE_ID_REGEX.test(trimmed)) return fallback;
  return trimmed;
};

const sanitizeNasRootPath = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/')) return fallback;
  const collapsed = trimmed.replace(/\/{2,}/g, '/');
  return collapsed.length > 1 ? collapsed.replace(/\/+$/, '') : collapsed;
};

const sanitizeOptionalHttpsUrl = (value: unknown): string | null => {
  const str = toNullableText(value);
  if (!str) return null;
  try {
    const parsed = new URL(str);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
};

const sanitizeCmsEndpoint = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (!trimmed.startsWith('/')) return fallback;
  return trimmed.slice(0, 200);
};

const sanitizeCurrencyCode = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toUpperCase();
  return CURRENCY_CODE_REGEX.test(normalized) ? normalized : fallback;
};

export const normalizeAppSettings = (
  row?: Partial<AppSettingsRow> | null
): AppSettings => ({
  syncUuid: sanitizeText(row?.syncUuid, DEFAULT_APP_SETTINGS.syncUuid, 100),
  appName: sanitizeText(row?.appName, DEFAULT_APP_SETTINGS.appName, 80),
  appTagline: sanitizeText(row?.appTagline, DEFAULT_APP_SETTINGS.appTagline, 180),
  logoUrl: sanitizeUrl(row?.logoUrl),
  faviconUrl: sanitizeUrl(row?.faviconUrl),
  themeMode: isAllowedValue(row?.themeMode, THEME_MODES)
    ? row.themeMode
    : DEFAULT_APP_SETTINGS.themeMode,
  accentColor: sanitizeColor(row?.accentColor, DEFAULT_APP_SETTINGS.accentColor),
  backgroundMode: isAllowedValue(row?.backgroundMode, BACKGROUND_MODES)
    ? row.backgroundMode
    : DEFAULT_APP_SETTINGS.backgroundMode,
  backgroundImageUrl:
    sanitizeUrl(row?.backgroundImageUrl) ?? DEFAULT_APP_SETTINGS.backgroundImageUrl,
  backgroundGradientFrom: sanitizeColor(
    row?.backgroundGradientFrom,
    DEFAULT_APP_SETTINGS.backgroundGradientFrom
  ),
  backgroundGradientTo: sanitizeColor(
    row?.backgroundGradientTo,
    DEFAULT_APP_SETTINGS.backgroundGradientTo
  ),
  backgroundOverlayOpacity: clamp(
    Number.isFinite(row?.backgroundOverlayOpacity as number)
      ? Number(row?.backgroundOverlayOpacity)
      : DEFAULT_APP_SETTINGS.backgroundOverlayOpacity,
    0,
    100
  ),
  density: isAllowedValue(row?.density, DENSITIES)
    ? row.density
    : DEFAULT_APP_SETTINGS.density,
  radius: isAllowedValue(row?.radius, RADII) ? row.radius : DEFAULT_APP_SETTINGS.radius,
  locale: sanitizeText(row?.locale, DEFAULT_APP_SETTINGS.locale, 20),
  timezone: sanitizeText(row?.timezone, DEFAULT_APP_SETTINGS.timezone, 60),
  dateFormat: sanitizeText(row?.dateFormat, DEFAULT_APP_SETTINGS.dateFormat, 40),
  financeCurrencyCode: sanitizeCurrencyCode(
    row?.financeCurrencyCode,
    DEFAULT_APP_SETTINGS.financeCurrencyCode
  ),
  enableGoogleCalendar:
    typeof row?.enableGoogleCalendar === 'boolean'
      ? row.enableGoogleCalendar
      : DEFAULT_APP_SETTINGS.enableGoogleCalendar,
  enableMicrosoftTeams:
    typeof row?.enableMicrosoftTeams === 'boolean'
      ? row.enableMicrosoftTeams
      : DEFAULT_APP_SETTINGS.enableMicrosoftTeams,
  bookingSyncIntervalSeconds: clamp(
    Number.isFinite(row?.bookingSyncIntervalSeconds as number)
      ? Number(row?.bookingSyncIntervalSeconds)
      : DEFAULT_APP_SETTINGS.bookingSyncIntervalSeconds,
    10,
    3600
  ),
  nasRootPath: sanitizeNasRootPath(row?.nasRootPath, DEFAULT_APP_SETTINGS.nasRootPath),
  enableProjectStorage:
    typeof row?.enableProjectStorage === 'boolean'
      ? row.enableProjectStorage
      : DEFAULT_APP_SETTINGS.enableProjectStorage,
  allowSmallFileUploads:
    typeof row?.allowSmallFileUploads === 'boolean'
      ? row.allowSmallFileUploads
      : DEFAULT_APP_SETTINGS.allowSmallFileUploads,
  smallUploadMaxMb: clamp(
    Number.isFinite(row?.smallUploadMaxMb as number)
      ? Number(row?.smallUploadMaxMb)
      : DEFAULT_APP_SETTINGS.smallUploadMaxMb,
    1,
    1024
  ),
  deploymentMode: isAllowedValue(row?.deploymentMode, DEPLOYMENT_MODES)
    ? row.deploymentMode
    : DEFAULT_APP_SETTINGS.deploymentMode,
  instanceId: sanitizeNodeId(row?.instanceId, DEFAULT_APP_SETTINGS.instanceId),
  instanceName: sanitizeText(row?.instanceName, DEFAULT_APP_SETTINGS.instanceName, 80),
  hybridSyncEnabled:
    typeof row?.hybridSyncEnabled === 'boolean'
      ? row.hybridSyncEnabled
      : DEFAULT_APP_SETTINGS.hybridSyncEnabled,
  hybridSyncHubUrl: sanitizeOptionalHttpsUrl(row?.hybridSyncHubUrl),
  hybridSyncIntervalSeconds: clamp(
    Number.isFinite(row?.hybridSyncIntervalSeconds as number)
      ? Number(row?.hybridSyncIntervalSeconds)
      : DEFAULT_APP_SETTINGS.hybridSyncIntervalSeconds,
    10,
    3600
  ),
  hybridSyncBatchSize: clamp(
    Number.isFinite(row?.hybridSyncBatchSize as number)
      ? Number(row?.hybridSyncBatchSize)
      : DEFAULT_APP_SETTINGS.hybridSyncBatchSize,
    10,
    2000
  ),
  hybridSyncTimeoutSeconds: clamp(
    Number.isFinite(row?.hybridSyncTimeoutSeconds as number)
      ? Number(row?.hybridSyncTimeoutSeconds)
      : DEFAULT_APP_SETTINGS.hybridSyncTimeoutSeconds,
    5,
    300
  ),
  hybridSyncMaxRetries: clamp(
    Number.isFinite(row?.hybridSyncMaxRetries as number)
      ? Number(row?.hybridSyncMaxRetries)
      : DEFAULT_APP_SETTINGS.hybridSyncMaxRetries,
    0,
    20
  ),
  hybridSyncBackoffSeconds: clamp(
    Number.isFinite(row?.hybridSyncBackoffSeconds as number)
      ? Number(row?.hybridSyncBackoffSeconds)
      : DEFAULT_APP_SETTINGS.hybridSyncBackoffSeconds,
    1,
    600
  ),
  hybridSyncPushEnabled:
    typeof row?.hybridSyncPushEnabled === 'boolean'
      ? row.hybridSyncPushEnabled
      : DEFAULT_APP_SETTINGS.hybridSyncPushEnabled,
  hybridSyncPullEnabled:
    typeof row?.hybridSyncPullEnabled === 'boolean'
      ? row.hybridSyncPullEnabled
      : DEFAULT_APP_SETTINGS.hybridSyncPullEnabled,
  hybridSyncIncludeSettings:
    typeof row?.hybridSyncIncludeSettings === 'boolean'
      ? row.hybridSyncIncludeSettings
      : DEFAULT_APP_SETTINGS.hybridSyncIncludeSettings,
  hybridSyncIncludeSmallUploads:
    typeof row?.hybridSyncIncludeSmallUploads === 'boolean'
      ? row.hybridSyncIncludeSmallUploads
      : DEFAULT_APP_SETTINGS.hybridSyncIncludeSmallUploads,
  hybridSyncSmallUploadMaxMb: clamp(
    Number.isFinite(row?.hybridSyncSmallUploadMaxMb as number)
      ? Number(row?.hybridSyncSmallUploadMaxMb)
      : DEFAULT_APP_SETTINGS.hybridSyncSmallUploadMaxMb,
    1,
    500
  ),
  maintenanceMode:
    typeof row?.maintenanceMode === 'boolean'
      ? row.maintenanceMode
      : DEFAULT_APP_SETTINGS.maintenanceMode,
  readOnlyMode:
    typeof row?.readOnlyMode === 'boolean'
      ? row.readOnlyMode
      : DEFAULT_APP_SETTINGS.readOnlyMode,
  maintenanceBanner: sanitizeText(
    row?.maintenanceBanner,
    DEFAULT_APP_SETTINGS.maintenanceBanner,
    300
  ),
  activityRetentionDays: clamp(
    Number.isFinite(row?.activityRetentionDays as number)
      ? Number(row?.activityRetentionDays)
      : DEFAULT_APP_SETTINGS.activityRetentionDays,
    7,
    3650
  ),
  conflictRetentionDays: clamp(
    Number.isFinite(row?.conflictRetentionDays as number)
      ? Number(row?.conflictRetentionDays)
      : DEFAULT_APP_SETTINGS.conflictRetentionDays,
    7,
    3650
  ),
  tombstoneRetentionDays: clamp(
    Number.isFinite(row?.tombstoneRetentionDays as number)
      ? Number(row?.tombstoneRetentionDays)
      : DEFAULT_APP_SETTINGS.tombstoneRetentionDays,
    1,
    3650
  ),
  cmsEnabled:
    typeof row?.cmsEnabled === 'boolean' ? row.cmsEnabled : DEFAULT_APP_SETTINGS.cmsEnabled,
  cmsProvider: isAllowedValue(row?.cmsProvider, CMS_PROVIDERS)
    ? row.cmsProvider
    : DEFAULT_APP_SETTINGS.cmsProvider,
  cmsBaseUrl: sanitizeOptionalHttpsUrl(row?.cmsBaseUrl),
  cmsContentEndpoint: sanitizeCmsEndpoint(
    row?.cmsContentEndpoint,
    DEFAULT_APP_SETTINGS.cmsContentEndpoint
  ),
  cmsCacheTtlSeconds: clamp(
    Number.isFinite(row?.cmsCacheTtlSeconds as number)
      ? Number(row?.cmsCacheTtlSeconds)
      : DEFAULT_APP_SETTINGS.cmsCacheTtlSeconds,
    10,
    86400
  ),
  cmsWebhookEnabled:
    typeof row?.cmsWebhookEnabled === 'boolean'
      ? row.cmsWebhookEnabled
      : DEFAULT_APP_SETTINGS.cmsWebhookEnabled,
  cmsLastSyncedAt:
    row?.cmsLastSyncedAt instanceof Date ? row.cmsLastSyncedAt : DEFAULT_APP_SETTINGS.cmsLastSyncedAt,
  cmsSyncStatus: sanitizeText(row?.cmsSyncStatus, DEFAULT_APP_SETTINGS.cmsSyncStatus, 40),
  cmsSyncError: toNullableText(row?.cmsSyncError),
  updatedBy: row?.updatedBy ?? null,
  updatedAt:
    row?.updatedAt instanceof Date ? row.updatedAt : DEFAULT_APP_SETTINGS.updatedAt,
});

export const validateSettingsUpdate = (
  payload: unknown
): { data: AppSettingsUpdateInput; errors: string[] } => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { data: {}, errors: ['Invalid payload body'] };
  }

  const raw = payload as Record<string, unknown>;
  const errors: string[] = [];
  const data: AppSettingsUpdateInput = {};

  const validateOptionalUrlField = (
    field: 'logoUrl' | 'faviconUrl' | 'backgroundImageUrl'
  ) => {
    if (!(field in raw)) return;
    const rawValue = raw[field];
    const sanitized = sanitizeUrl(rawValue);
    const hasInput =
      rawValue !== null &&
      rawValue !== undefined &&
      (typeof rawValue !== 'string' || rawValue.trim() !== '');
    if (hasInput && !sanitized) {
      errors.push(`${field} must be an absolute path or valid http(s) URL`);
      return;
    }
    data[field] = sanitized;
  };

  if ('appName' in raw) {
    const value = sanitizeText(raw.appName, '', 80);
    if (!value) errors.push('appName must be a non-empty string');
    else data.appName = value;
  }

  if ('appTagline' in raw) {
    const value = sanitizeText(raw.appTagline, '', 180);
    if (!value) errors.push('appTagline must be a non-empty string');
    else data.appTagline = value;
  }

  validateOptionalUrlField('logoUrl');
  validateOptionalUrlField('faviconUrl');

  if ('themeMode' in raw) {
    if (isAllowedValue(raw.themeMode, THEME_MODES)) data.themeMode = raw.themeMode;
    else errors.push(`themeMode must be one of: ${THEME_MODES.join(', ')}`);
  }

  if ('accentColor' in raw) {
    const value = sanitizeColor(raw.accentColor, '');
    if (!value) errors.push('accentColor must be a valid hex color');
    else data.accentColor = value;
  }

  if ('backgroundMode' in raw) {
    if (isAllowedValue(raw.backgroundMode, BACKGROUND_MODES)) {
      data.backgroundMode = raw.backgroundMode;
    } else {
      errors.push(`backgroundMode must be one of: ${BACKGROUND_MODES.join(', ')}`);
    }
  }

  validateOptionalUrlField('backgroundImageUrl');

  if ('backgroundGradientFrom' in raw) {
    const value = sanitizeColor(raw.backgroundGradientFrom, '');
    if (!value) errors.push('backgroundGradientFrom must be a valid hex color');
    else data.backgroundGradientFrom = value;
  }

  if ('backgroundGradientTo' in raw) {
    const value = sanitizeColor(raw.backgroundGradientTo, '');
    if (!value) errors.push('backgroundGradientTo must be a valid hex color');
    else data.backgroundGradientTo = value;
  }

  if ('backgroundOverlayOpacity' in raw) {
    const numberValue = Number(raw.backgroundOverlayOpacity);
    if (!Number.isFinite(numberValue)) {
      errors.push('backgroundOverlayOpacity must be a number between 0 and 100');
    } else {
      data.backgroundOverlayOpacity = clamp(Math.round(numberValue), 0, 100);
    }
  }

  if ('density' in raw) {
    if (isAllowedValue(raw.density, DENSITIES)) data.density = raw.density;
    else errors.push(`density must be one of: ${DENSITIES.join(', ')}`);
  }

  if ('radius' in raw) {
    if (isAllowedValue(raw.radius, RADII)) data.radius = raw.radius;
    else errors.push(`radius must be one of: ${RADII.join(', ')}`);
  }

  if ('locale' in raw) data.locale = sanitizeText(raw.locale, DEFAULT_APP_SETTINGS.locale, 20);
  if ('timezone' in raw) {
    data.timezone = sanitizeText(raw.timezone, DEFAULT_APP_SETTINGS.timezone, 60);
  }
  if ('dateFormat' in raw) {
    data.dateFormat = sanitizeText(raw.dateFormat, DEFAULT_APP_SETTINGS.dateFormat, 40);
  }
  if ('financeCurrencyCode' in raw) {
    const value = sanitizeCurrencyCode(raw.financeCurrencyCode, '');
    if (!value) {
      errors.push('financeCurrencyCode must be a valid ISO 4217 code (e.g. PGK)');
    } else {
      data.financeCurrencyCode = value;
    }
  }

  if ('enableGoogleCalendar' in raw) {
    if (typeof raw.enableGoogleCalendar !== 'boolean') {
      errors.push('enableGoogleCalendar must be a boolean');
    } else {
      data.enableGoogleCalendar = raw.enableGoogleCalendar;
    }
  }

  if ('enableMicrosoftTeams' in raw) {
    if (typeof raw.enableMicrosoftTeams !== 'boolean') {
      errors.push('enableMicrosoftTeams must be a boolean');
    } else {
      data.enableMicrosoftTeams = raw.enableMicrosoftTeams;
    }
  }

  if ('bookingSyncIntervalSeconds' in raw) {
    const numberValue = Number(raw.bookingSyncIntervalSeconds);
    if (!Number.isFinite(numberValue)) {
      errors.push('bookingSyncIntervalSeconds must be a number');
    } else {
      data.bookingSyncIntervalSeconds = clamp(Math.round(numberValue), 10, 3600);
    }
  }

  if ('nasRootPath' in raw) {
    const value = sanitizeNasRootPath(raw.nasRootPath, '');
    if (!value) {
      errors.push('nasRootPath must be an absolute path');
    } else {
      data.nasRootPath = value;
    }
  }

  if ('enableProjectStorage' in raw) {
    if (typeof raw.enableProjectStorage !== 'boolean') {
      errors.push('enableProjectStorage must be a boolean');
    } else {
      data.enableProjectStorage = raw.enableProjectStorage;
    }
  }

  if ('allowSmallFileUploads' in raw) {
    if (typeof raw.allowSmallFileUploads !== 'boolean') {
      errors.push('allowSmallFileUploads must be a boolean');
    } else {
      data.allowSmallFileUploads = raw.allowSmallFileUploads;
    }
  }

  if ('smallUploadMaxMb' in raw) {
    const numberValue = Number(raw.smallUploadMaxMb);
    if (!Number.isFinite(numberValue)) {
      errors.push('smallUploadMaxMb must be a number');
    } else {
      data.smallUploadMaxMb = clamp(Math.round(numberValue), 1, 1024);
    }
  }

  if ('deploymentMode' in raw) {
    if (isAllowedValue(raw.deploymentMode, DEPLOYMENT_MODES)) {
      data.deploymentMode = raw.deploymentMode;
    } else {
      errors.push(`deploymentMode must be one of: ${DEPLOYMENT_MODES.join(', ')}`);
    }
  }

  if ('instanceId' in raw) {
    const value = sanitizeNodeId(raw.instanceId, '');
    if (!value) errors.push('instanceId must be 2-80 chars [a-zA-Z0-9_.:-]');
    else data.instanceId = value;
  }

  if ('instanceName' in raw) {
    const value = sanitizeText(raw.instanceName, '', 80);
    if (!value) errors.push('instanceName must be a non-empty string');
    else data.instanceName = value;
  }

  if ('hybridSyncEnabled' in raw) {
    if (typeof raw.hybridSyncEnabled !== 'boolean') {
      errors.push('hybridSyncEnabled must be a boolean');
    } else {
      data.hybridSyncEnabled = raw.hybridSyncEnabled;
    }
  }

  if ('hybridSyncHubUrl' in raw) {
    const rawValue = raw.hybridSyncHubUrl;
    const sanitized = sanitizeOptionalHttpsUrl(rawValue);
    const hasInput =
      rawValue !== null &&
      rawValue !== undefined &&
      (typeof rawValue !== 'string' || rawValue.trim() !== '');
    if (hasInput && !sanitized) {
      errors.push('hybridSyncHubUrl must be a valid http(s) URL');
    } else {
      data.hybridSyncHubUrl = sanitized;
    }
  }

  if ('cmsEnabled' in raw) {
    if (typeof raw.cmsEnabled !== 'boolean') {
      errors.push('cmsEnabled must be a boolean');
    } else {
      data.cmsEnabled = raw.cmsEnabled;
    }
  }

  if ('cmsProvider' in raw) {
    if (isAllowedValue(raw.cmsProvider, CMS_PROVIDERS)) {
      data.cmsProvider = raw.cmsProvider;
    } else {
      errors.push(`cmsProvider must be one of: ${CMS_PROVIDERS.join(', ')}`);
    }
  }

  if ('cmsBaseUrl' in raw) {
    const rawValue = raw.cmsBaseUrl;
    const sanitized = sanitizeOptionalHttpsUrl(rawValue);
    const hasInput =
      rawValue !== null &&
      rawValue !== undefined &&
      (typeof rawValue !== 'string' || rawValue.trim() !== '');
    if (hasInput && !sanitized) {
      errors.push('cmsBaseUrl must be a valid http(s) URL');
    } else {
      data.cmsBaseUrl = sanitized;
    }
  }

  if ('cmsContentEndpoint' in raw) {
    if (typeof raw.cmsContentEndpoint !== 'string' || !raw.cmsContentEndpoint.trim()) {
      errors.push('cmsContentEndpoint must be a non-empty string');
    } else if (!raw.cmsContentEndpoint.trim().startsWith('/')) {
      errors.push('cmsContentEndpoint must start with "/"');
    } else {
      data.cmsContentEndpoint = raw.cmsContentEndpoint.trim().slice(0, 200);
    }
  }

  if ('cmsCacheTtlSeconds' in raw) {
    const numberValue = Number(raw.cmsCacheTtlSeconds);
    if (!Number.isFinite(numberValue)) {
      errors.push('cmsCacheTtlSeconds must be a number');
    } else {
      data.cmsCacheTtlSeconds = clamp(Math.round(numberValue), 10, 86400);
    }
  }

  if ('cmsWebhookEnabled' in raw) {
    if (typeof raw.cmsWebhookEnabled !== 'boolean') {
      errors.push('cmsWebhookEnabled must be a boolean');
    } else {
      data.cmsWebhookEnabled = raw.cmsWebhookEnabled;
    }
  }

  const numberFields: Array<
    [
      keyof Pick<
        AppSettings,
        | 'hybridSyncIntervalSeconds'
        | 'hybridSyncBatchSize'
        | 'hybridSyncTimeoutSeconds'
        | 'hybridSyncMaxRetries'
        | 'hybridSyncBackoffSeconds'
        | 'hybridSyncSmallUploadMaxMb'
        | 'activityRetentionDays'
        | 'conflictRetentionDays'
        | 'tombstoneRetentionDays'
      >,
      number,
      number
    ]
  > = [
    ['hybridSyncIntervalSeconds', 10, 3600],
    ['hybridSyncBatchSize', 10, 2000],
    ['hybridSyncTimeoutSeconds', 5, 300],
    ['hybridSyncMaxRetries', 0, 20],
    ['hybridSyncBackoffSeconds', 1, 600],
    ['hybridSyncSmallUploadMaxMb', 1, 500],
    ['activityRetentionDays', 7, 3650],
    ['conflictRetentionDays', 7, 3650],
    ['tombstoneRetentionDays', 1, 3650],
  ];

  for (const [field, min, max] of numberFields) {
    if (!(field in raw)) continue;
    const numberValue = Number(raw[field]);
    if (!Number.isFinite(numberValue)) {
      errors.push(`${field} must be a number`);
      continue;
    }
    data[field] = clamp(Math.round(numberValue), min, max) as never;
  }

  const booleanFields: Array<
    keyof Pick<
      AppSettings,
      | 'hybridSyncPushEnabled'
      | 'hybridSyncPullEnabled'
      | 'hybridSyncIncludeSettings'
      | 'hybridSyncIncludeSmallUploads'
      | 'maintenanceMode'
      | 'readOnlyMode'
    >
  > = [
    'hybridSyncPushEnabled',
    'hybridSyncPullEnabled',
    'hybridSyncIncludeSettings',
    'hybridSyncIncludeSmallUploads',
    'maintenanceMode',
    'readOnlyMode',
  ];

  for (const field of booleanFields) {
    if (!(field in raw)) continue;
    if (typeof raw[field] !== 'boolean') {
      errors.push(`${field} must be a boolean`);
      continue;
    }
    data[field] = raw[field] as never;
  }

  if ('maintenanceBanner' in raw) {
    data.maintenanceBanner = sanitizeText(raw.maintenanceBanner, '', 300);
  }

  return { data, errors };
};

export const darkenHex = (hexColor: string, amount = 0.16): string => {
  if (!HEX_COLOR_REGEX.test(hexColor)) return DEFAULT_APP_SETTINGS.backgroundGradientTo;
  const normalized =
    hexColor.length === 4
      ? `#${hexColor[1]}${hexColor[1]}${hexColor[2]}${hexColor[2]}${hexColor[3]}${hexColor[3]}`
      : hexColor;
  const red = parseInt(normalized.slice(1, 3), 16);
  const green = parseInt(normalized.slice(3, 5), 16);
  const blue = parseInt(normalized.slice(5, 7), 16);
  const darkenChannel = (channel: number) => Math.max(0, Math.floor(channel * (1 - amount)));
  return `#${[darkenChannel(red), darkenChannel(green), darkenChannel(blue)]
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')}`;
};

export const getSafeNextPath = (raw: string | null | undefined): string | null => {
  if (!raw) return null;
  const candidate = raw.trim();
  if (!candidate.startsWith('/')) return null;
  if (candidate.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(candidate)) return null;
  if (candidate.includes('://')) return null;
  return candidate;
};

export const toPublicSettingsResponse = (
  settings: AppSettings
): AppSettingsPublicResponse => ({
  appName: settings.appName,
  appTagline: settings.appTagline,
  logoUrl: settings.logoUrl,
  faviconUrl: settings.faviconUrl,
  themeMode: settings.themeMode,
  accentColor: settings.accentColor,
  backgroundMode: settings.backgroundMode,
  backgroundImageUrl: settings.backgroundImageUrl,
  backgroundGradientFrom: settings.backgroundGradientFrom,
  backgroundGradientTo: settings.backgroundGradientTo,
  backgroundOverlayOpacity: settings.backgroundOverlayOpacity,
  density: settings.density,
  radius: settings.radius,
  locale: settings.locale,
  timezone: settings.timezone,
  dateFormat: settings.dateFormat,
  financeCurrencyCode: settings.financeCurrencyCode,
  enableGoogleCalendar: settings.enableGoogleCalendar,
  enableMicrosoftTeams: settings.enableMicrosoftTeams,
  bookingSyncIntervalSeconds: settings.bookingSyncIntervalSeconds,
  hybridSyncEnabled: settings.hybridSyncEnabled,
  hybridSyncIntervalSeconds: settings.hybridSyncIntervalSeconds,
  maintenanceMode: settings.maintenanceMode,
  readOnlyMode: settings.readOnlyMode,
  maintenanceBanner: settings.maintenanceBanner,
  cmsEnabled: settings.cmsEnabled,
  cmsCacheTtlSeconds: settings.cmsCacheTtlSeconds,
  cmsLastSyncedAt: settings.cmsLastSyncedAt,
  cmsSyncStatus: settings.cmsSyncStatus,
  updatedAt: settings.updatedAt,
});

export const toAdminSettingsResponse = (
  settings: AppSettings
): AppSettingsAdminResponse => {
  const { updatedBy: _updatedBy, ...rest } = settings;
  return rest;
};
