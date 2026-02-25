import { appSettings } from '@/db/schema';

export const THEME_MODES = ['system', 'light', 'dark'] as const;
export const BACKGROUND_MODES = ['gradient', 'image', 'solid'] as const;
export const DENSITIES = ['compact', 'comfortable', 'spacious'] as const;
export const RADII = ['sm', 'md', 'lg'] as const;

export type ThemeMode = (typeof THEME_MODES)[number];
export type BackgroundMode = (typeof BACKGROUND_MODES)[number];
export type DensityMode = (typeof DENSITIES)[number];
export type RadiusMode = (typeof RADII)[number];

export type AppSettings = {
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
  enableGoogleCalendar: boolean;
  enableMicrosoftTeams: boolean;
  bookingSyncIntervalSeconds: number;
  nasRootPath: string;
  enableProjectStorage: boolean;
  allowSmallFileUploads: boolean;
  smallUploadMaxMb: number;
  updatedBy: string | null;
  updatedAt: Date;
};

export type AppSettingsUpdateInput = Partial<
  Omit<AppSettings, 'updatedAt' | 'updatedBy'>
>;

export type AppSettingsPublicResponse = Omit<AppSettings, 'updatedBy'>;

export const DEFAULT_APP_SETTINGS: AppSettings = {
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
  enableGoogleCalendar: false,
  enableMicrosoftTeams: false,
  bookingSyncIntervalSeconds: 60,
  nasRootPath: '/mnt/hybrid-nas/projects',
  enableProjectStorage: true,
  allowSmallFileUploads: true,
  smallUploadMaxMb: 50,
  updatedBy: null,
  updatedAt: new Date(0),
};

export type AppSettingsRow = typeof appSettings.$inferSelect;

const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;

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

const sanitizeNasRootPath = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/')) return fallback;
  const collapsed = trimmed.replace(/\/{2,}/g, '/');
  return collapsed.length > 1 ? collapsed.replace(/\/+$/, '') : collapsed;
};

export const normalizeAppSettings = (
  row?: Partial<AppSettingsRow> | null
): AppSettings => ({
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
  if (candidate.startsWith('//')) return null;
  if (candidate.includes('://')) return null;
  return candidate;
};

export const toPublicSettingsResponse = (
  settings: AppSettings
): AppSettingsPublicResponse => {
  const { updatedBy: _updatedBy, ...rest } = settings;
  return rest;
};
