import { createHmac, timingSafeEqual } from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { appSettings, cmsContentCache } from '@/db/schema';
import { decryptSecret } from '@/lib/secret-crypto';

const SETTINGS_ID = 1;

export const CMS_SCOPES = ['home', 'login'] as const;
export type CmsScope = (typeof CMS_SCOPES)[number];

export type CmsPublicHomeContent = {
  heroTitle: string | null;
  heroSubtitle: string | null;
  primaryCtaLabel: string | null;
  secondaryCtaLabel: string | null;
  featuresTitle: string | null;
  ctaTitle: string | null;
  ctaSubtitle: string | null;
  ctaButtonLabel: string | null;
  footerText: string | null;
};

export type CmsPublicLoginContent = {
  appName: string | null;
  appTagline: string | null;
  cardTitle: string | null;
  cardDescription: string | null;
  legalText: string | null;
};

type CmsPublicContentByScope = {
  home: CmsPublicHomeContent;
  login: CmsPublicLoginContent;
};

type CmsRuntimeSettings = {
  cmsEnabled: boolean;
  cmsProvider: string;
  cmsBaseUrl: string | null;
  cmsContentEndpoint: string;
  cmsCacheTtlSeconds: number;
  cmsWebhookEnabled: boolean;
  cmsApiTokenEncrypted: string | null;
  cmsWebhookSecretEncrypted: string | null;
};

type CachedScopeRow = {
  scope: CmsScope;
  payload: string;
  etag: string | null;
  lastModified: string | null;
  fetchedAt: Date;
  expiresAt: Date;
  updatedAt: Date;
};

const ensureScope = (value: unknown): CmsScope | null => {
  if (typeof value !== 'string') return null;
  return CMS_SCOPES.includes(value as CmsScope) ? (value as CmsScope) : null;
};

const toNullableText = (value: unknown, max = 300): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
};

const parseEndpoint = (raw: string | null | undefined) => {
  const fallback = '/content';
  if (!raw) return fallback;
  const value = raw.trim();
  if (!value || !value.startsWith('/')) return fallback;
  return value;
};

const parseCachePayload = <T>(raw: string): T | null => {
  try {
    const parsed = JSON.parse(raw) as T;
    return parsed;
  } catch {
    return null;
  }
};

const normalizeHomePayload = (raw: unknown): CmsPublicHomeContent => {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    heroTitle: toNullableText(data.heroTitle, 140),
    heroSubtitle: toNullableText(data.heroSubtitle, 300),
    primaryCtaLabel: toNullableText(data.primaryCtaLabel, 80),
    secondaryCtaLabel: toNullableText(data.secondaryCtaLabel, 80),
    featuresTitle: toNullableText(data.featuresTitle, 120),
    ctaTitle: toNullableText(data.ctaTitle, 160),
    ctaSubtitle: toNullableText(data.ctaSubtitle, 320),
    ctaButtonLabel: toNullableText(data.ctaButtonLabel, 80),
    footerText: toNullableText(data.footerText, 220),
  };
};

const normalizeLoginPayload = (raw: unknown): CmsPublicLoginContent => {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    appName: toNullableText(data.appName, 80),
    appTagline: toNullableText(data.appTagline, 180),
    cardTitle: toNullableText(data.cardTitle, 120),
    cardDescription: toNullableText(data.cardDescription, 220),
    legalText: toNullableText(data.legalText, 220),
  };
};

const normalizeByScope = <S extends CmsScope>(
  scope: S,
  raw: unknown
): CmsPublicContentByScope[S] => {
  if (scope === 'home') return normalizeHomePayload(raw) as CmsPublicContentByScope[S];
  return normalizeLoginPayload(raw) as CmsPublicContentByScope[S];
};

const loadCmsRuntimeSettings = async (): Promise<CmsRuntimeSettings> => {
  const [settings] = await db
    .select({
      cmsEnabled: appSettings.cmsEnabled,
      cmsProvider: appSettings.cmsProvider,
      cmsBaseUrl: appSettings.cmsBaseUrl,
      cmsContentEndpoint: appSettings.cmsContentEndpoint,
      cmsCacheTtlSeconds: appSettings.cmsCacheTtlSeconds,
      cmsWebhookEnabled: appSettings.cmsWebhookEnabled,
      cmsApiTokenEncrypted: appSettings.cmsApiTokenEncrypted,
      cmsWebhookSecretEncrypted: appSettings.cmsWebhookSecretEncrypted,
    })
    .from(appSettings)
    .where(eq(appSettings.id, SETTINGS_ID))
    .limit(1);

  return {
    cmsEnabled: !!settings?.cmsEnabled,
    cmsProvider: settings?.cmsProvider || 'generic',
    cmsBaseUrl: settings?.cmsBaseUrl || null,
    cmsContentEndpoint: parseEndpoint(settings?.cmsContentEndpoint || '/content'),
    cmsCacheTtlSeconds: Math.max(10, Number(settings?.cmsCacheTtlSeconds || 300)),
    cmsWebhookEnabled: !!settings?.cmsWebhookEnabled,
    cmsApiTokenEncrypted: settings?.cmsApiTokenEncrypted || null,
    cmsWebhookSecretEncrypted: settings?.cmsWebhookSecretEncrypted || null,
  };
};

const getDecryptedSecret = (encrypted: string | null) => {
  if (!encrypted) return null;
  try {
    return decryptSecret(encrypted);
  } catch {
    return null;
  }
};

const readCacheRow = async (scope: CmsScope): Promise<CachedScopeRow | null> => {
  const [row] = await db
    .select({
      scope: cmsContentCache.scope,
      payload: cmsContentCache.payload,
      etag: cmsContentCache.etag,
      lastModified: cmsContentCache.lastModified,
      fetchedAt: cmsContentCache.fetchedAt,
      expiresAt: cmsContentCache.expiresAt,
      updatedAt: cmsContentCache.updatedAt,
    })
    .from(cmsContentCache)
    .where(eq(cmsContentCache.scope, scope))
    .limit(1);

  return (row as CachedScopeRow | undefined) || null;
};

const writeCacheRow = async (input: {
  scope: CmsScope;
  payload: unknown;
  ttlSeconds: number;
  etag?: string | null;
  lastModified?: string | null;
}) => {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + input.ttlSeconds * 1000);
  const payloadText = JSON.stringify(input.payload ?? {});
  await db
    .insert(cmsContentCache)
    .values({
      scope: input.scope,
      payload: payloadText,
      etag: input.etag || null,
      lastModified: input.lastModified || null,
      fetchedAt: now,
      expiresAt,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: cmsContentCache.scope,
      set: {
        payload: payloadText,
        etag: input.etag || null,
        lastModified: input.lastModified || null,
        fetchedAt: now,
        expiresAt,
        updatedAt: now,
      },
    });
};

const touchCacheRow = async (input: {
  scope: CmsScope;
  ttlSeconds: number;
}) => {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + input.ttlSeconds * 1000);
  await db
    .update(cmsContentCache)
    .set({
      fetchedAt: now,
      expiresAt,
      updatedAt: now,
    })
    .where(eq(cmsContentCache.scope, input.scope));
};

const updateSyncState = async (input: {
  status: 'idle' | 'ok' | 'error';
  error?: string | null;
}) => {
  await db
    .update(appSettings)
    .set({
      cmsSyncStatus: input.status,
      cmsSyncError: input.error ? input.error.slice(0, 500) : null,
      cmsLastSyncedAt: input.status === 'ok' ? new Date() : undefined,
      updatedAt: new Date(),
    })
    .where(eq(appSettings.id, SETTINGS_ID));
};

const fetchRemoteScope = async (
  scope: CmsScope,
  settings: CmsRuntimeSettings,
  cache: CachedScopeRow | null
) => {
  if (!settings.cmsBaseUrl) {
    throw new Error('CMS base URL is not configured');
  }

  const endpoint = parseEndpoint(settings.cmsContentEndpoint);
  const url = new URL(endpoint, settings.cmsBaseUrl);
  url.searchParams.set('scope', scope);

  const token = getDecryptedSecret(settings.cmsApiTokenEncrypted);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cache?.etag) headers['If-None-Match'] = cache.etag;
  if (cache?.lastModified) headers['If-Modified-Since'] = cache.lastModified;

  const response = await fetch(url.toString(), {
    headers,
    cache: 'no-store',
  });

  if (response.status === 304 && cache) {
    await touchCacheRow({ scope, ttlSeconds: settings.cmsCacheTtlSeconds });
    const cachedPayload = parseCachePayload<unknown>(cache.payload);
    return normalizeByScope(scope, cachedPayload);
  }

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`CMS fetch failed (${response.status}): ${text.slice(0, 300)}`);
  }

  const body = await response.json().catch(() => ({}));
  const rawPayload =
    (body &&
      typeof body === 'object' &&
      (body.content || body.data || body.payload || body)) ||
    body;
  const normalized = normalizeByScope(scope, rawPayload);
  await writeCacheRow({
    scope,
    payload: normalized,
    ttlSeconds: settings.cmsCacheTtlSeconds,
    etag: response.headers.get('etag'),
    lastModified: response.headers.get('last-modified'),
  });

  return normalized;
};

export const getCachedCmsScope = async <S extends CmsScope>(
  scope: S
): Promise<CmsPublicContentByScope[S] | null> => {
  const row = await readCacheRow(scope);
  if (!row) return null;
  const parsed = parseCachePayload<unknown>(row.payload);
  if (!parsed) return null;
  return normalizeByScope(scope, parsed);
};

export const resolveCmsPublicScope = async <S extends CmsScope>(
  scope: S,
  options?: { forceRefresh?: boolean; strict?: boolean }
): Promise<CmsPublicContentByScope[S] | null> => {
  const settings = await loadCmsRuntimeSettings();
  const cache = await readCacheRow(scope);

  if (!settings.cmsEnabled || settings.cmsProvider !== 'generic') {
    const fallback = cache ? parseCachePayload<unknown>(cache.payload) : null;
    return fallback ? normalizeByScope(scope, fallback) : null;
  }

  const now = Date.now();
  if (
    !options?.forceRefresh &&
    cache &&
    cache.expiresAt instanceof Date &&
    cache.expiresAt.getTime() > now
  ) {
    const cachedPayload = parseCachePayload<unknown>(cache.payload);
    return cachedPayload ? normalizeByScope(scope, cachedPayload) : null;
  }

  try {
    const resolved = await fetchRemoteScope(scope, settings, cache);
    await updateSyncState({ status: 'ok', error: null });
    return resolved as CmsPublicContentByScope[S];
  } catch (error) {
    await updateSyncState({
      status: 'error',
      error: (error as Error).message || 'CMS sync failed',
    });

    if (options?.strict) {
      throw error;
    }

    const fallback = cache ? parseCachePayload<unknown>(cache.payload) : null;
    return fallback ? normalizeByScope(scope, fallback) : null;
  }
};

export const syncCmsScopes = async (
  scopes: CmsScope[] = [...CMS_SCOPES]
): Promise<{ synced: CmsScope[]; failed: Array<{ scope: CmsScope; error: string }> }> => {
  const uniqueScopes = Array.from(new Set(scopes)).filter((scope): scope is CmsScope =>
    CMS_SCOPES.includes(scope)
  );

  const synced: CmsScope[] = [];
  const failed: Array<{ scope: CmsScope; error: string }> = [];

  for (const scope of uniqueScopes) {
    try {
      await resolveCmsPublicScope(scope, { forceRefresh: true, strict: true });
      synced.push(scope);
    } catch (error) {
      failed.push({ scope, error: (error as Error).message || 'Sync failed' });
    }
  }

  return { synced, failed };
};

export const verifyCmsWebhookSignature = async (payload: {
  bodyText: string;
  signatureHeader: string | null;
}) => {
  const settings = await loadCmsRuntimeSettings();
  if (!settings.cmsEnabled || !settings.cmsWebhookEnabled) {
    return { ok: false as const, error: 'cms_webhook_disabled' };
  }

  const secret = getDecryptedSecret(settings.cmsWebhookSecretEncrypted);
  if (!secret) {
    return { ok: false as const, error: 'cms_webhook_secret_missing' };
  }

  if (!payload.signatureHeader) {
    return { ok: false as const, error: 'cms_webhook_signature_missing' };
  }

  const expected = createHmac('sha256', secret).update(payload.bodyText).digest('hex');
  const normalizedActual = payload.signatureHeader.includes('=')
    ? payload.signatureHeader.split('=').pop() || ''
    : payload.signatureHeader;
  const actual = normalizedActual.trim();
  if (!actual) {
    return { ok: false as const, error: 'cms_webhook_signature_invalid' };
  }

  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);
  if (expectedBuffer.length !== actualBuffer.length) {
    return { ok: false as const, error: 'cms_webhook_signature_mismatch' };
  }

  if (!timingSafeEqual(expectedBuffer, actualBuffer)) {
    return { ok: false as const, error: 'cms_webhook_signature_mismatch' };
  }

  return { ok: true as const };
};

export const parseCmsScopesFromWebhook = (body: unknown): CmsScope[] => {
  if (!body || typeof body !== 'object') return [...CMS_SCOPES];
  const raw =
    ((body as Record<string, unknown>).scopes as unknown) ||
    ((body as Record<string, unknown>).scope as unknown);
  if (Array.isArray(raw)) {
    const scopes = raw.map(ensureScope).filter((scope): scope is CmsScope => !!scope);
    return scopes.length > 0 ? Array.from(new Set(scopes)) : [...CMS_SCOPES];
  }
  const single = ensureScope(raw);
  return single ? [single] : [...CMS_SCOPES];
};

export const hasCmsWorkerAccess = (headers: Headers) => {
  const key = headers.get('x-sync-worker-key');
  return !!key && !!process.env.SYNC_WORKER_KEY && key === process.env.SYNC_WORKER_KEY;
};

export const clearCmsSyncError = async () => {
  await db
    .update(appSettings)
    .set({
      cmsSyncStatus: 'idle',
      cmsSyncError: null,
      updatedAt: new Date(),
    })
    .where(and(eq(appSettings.id, SETTINGS_ID)));
};
