import { randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import {
  clearIntegrationConnection,
  getDecryptedConnectionTokens,
  getIntegrationConnection,
  upsertIntegrationConnection,
} from '@/lib/integration-connections';
import { BookingExternalProvider } from '@/lib/booking-types';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v2/userinfo';
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';

const MICROSOFT_AUTH_ENDPOINT_TEMPLATE =
  'https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize';
const MICROSOFT_TOKEN_ENDPOINT_TEMPLATE =
  'https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token';
const MICROSOFT_PROFILE_ENDPOINT = 'https://graph.microsoft.com/v1.0/me';

const GOOGLE_SCOPE = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/calendar',
].join(' ');

const MICROSOFT_SCOPE = [
  'openid',
  'profile',
  'offline_access',
  'User.Read',
  'Calendars.ReadWrite',
].join(' ');

type OAuthTokenResult = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  scopes: string[];
  idToken?: string | null;
};

const getTenantId = () => process.env.MS_TENANT_ID || 'common';

const parseScopes = (value: string | undefined | null) =>
  (value || '')
    .split(/[\\s,]+/)
    .map((part) => part.trim())
    .filter(Boolean);

const getRequestOrigin = (request: NextRequest) => {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  const forwardedHost = request.headers.get('x-forwarded-host');
  if (forwardedProto && forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  return request.nextUrl.origin;
};

export const getGoogleRedirectUri = (request: NextRequest) =>
  process.env.GOOGLE_OAUTH_REDIRECT_URI ||
  `${getRequestOrigin(request)}/api/integrations/google/callback`;

export const getMicrosoftRedirectUri = (request: NextRequest) =>
  process.env.MS_OAUTH_REDIRECT_URI ||
  `${getRequestOrigin(request)}/api/integrations/microsoft/callback`;

const assertGoogleClientConfig = () => {
  if (!process.env.GOOGLE_OAUTH_CLIENT_ID || !process.env.GOOGLE_OAUTH_CLIENT_SECRET) {
    throw new Error('Google OAuth client credentials are not configured');
  }
};

const assertMicrosoftClientConfig = () => {
  if (!process.env.MS_CLIENT_ID || !process.env.MS_CLIENT_SECRET || !process.env.MS_TENANT_ID) {
    throw new Error('Microsoft OAuth client credentials are not configured');
  }
};

const assertFetchOk = async (response: Response, context: string) => {
  if (response.ok) return;
  const body = await response.text();
  throw new Error(`${context} failed (${response.status}): ${body.slice(0, 500)}`);
};

export const createOAuthState = () => randomUUID();

export const getStateCookieName = (provider: BookingExternalProvider) =>
  `ims_oauth_state_${provider}`;

export const buildGoogleConnectUrl = (request: NextRequest, state: string) => {
  assertGoogleClientConfig();
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set('client_id', process.env.GOOGLE_OAUTH_CLIENT_ID as string);
  url.searchParams.set('redirect_uri', getGoogleRedirectUri(request));
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', GOOGLE_SCOPE);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('state', state);
  return url.toString();
};

export const buildMicrosoftConnectUrl = (request: NextRequest, state: string) => {
  assertMicrosoftClientConfig();
  const endpoint = MICROSOFT_AUTH_ENDPOINT_TEMPLATE.replace('{tenant}', getTenantId());
  const url = new URL(endpoint);
  url.searchParams.set('client_id', process.env.MS_CLIENT_ID as string);
  url.searchParams.set('redirect_uri', getMicrosoftRedirectUri(request));
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('response_mode', 'query');
  url.searchParams.set('scope', MICROSOFT_SCOPE);
  url.searchParams.set('state', state);
  return url.toString();
};

const exchangeGoogleCode = async (
  request: NextRequest,
  code: string
): Promise<OAuthTokenResult> => {
  assertGoogleClientConfig();
  const form = new URLSearchParams({
    code,
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID as string,
    client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET as string,
    redirect_uri: getGoogleRedirectUri(request),
    grant_type: 'authorization_code',
  });

  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  await assertFetchOk(response, 'Google token exchange');

  const body = (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    id_token?: string;
  };

  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token || null,
    expiresAt:
      typeof body.expires_in === 'number'
        ? new Date(Date.now() + Math.max(30, body.expires_in - 30) * 1000)
        : null,
    scopes: parseScopes(body.scope),
    idToken: body.id_token || null,
  };
};

const exchangeMicrosoftCode = async (
  request: NextRequest,
  code: string
): Promise<OAuthTokenResult> => {
  assertMicrosoftClientConfig();
  const endpoint = MICROSOFT_TOKEN_ENDPOINT_TEMPLATE.replace('{tenant}', getTenantId());
  const form = new URLSearchParams({
    code,
    client_id: process.env.MS_CLIENT_ID as string,
    client_secret: process.env.MS_CLIENT_SECRET as string,
    redirect_uri: getMicrosoftRedirectUri(request),
    grant_type: 'authorization_code',
    scope: MICROSOFT_SCOPE,
  });

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  await assertFetchOk(response, 'Microsoft token exchange');

  const body = (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    id_token?: string;
  };

  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token || null,
    expiresAt:
      typeof body.expires_in === 'number'
        ? new Date(Date.now() + Math.max(30, body.expires_in - 30) * 1000)
        : null,
    scopes: parseScopes(body.scope),
    idToken: body.id_token || null,
  };
};

const fetchGoogleProfile = async (accessToken: string) => {
  const response = await fetch(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await assertFetchOk(response, 'Google profile fetch');

  const body = (await response.json()) as {
    id?: string;
    email?: string;
    name?: string;
  };

  return {
    accountEmail: body.email || null,
    externalAccountId: body.id || null,
    metadata: { name: body.name || null, provider: 'google' },
  };
};

const fetchMicrosoftProfile = async (accessToken: string) => {
  const response = await fetch(MICROSOFT_PROFILE_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await assertFetchOk(response, 'Microsoft profile fetch');

  const body = (await response.json()) as {
    id?: string;
    userPrincipalName?: string;
    mail?: string;
    displayName?: string;
  };

  return {
    accountEmail: body.mail || body.userPrincipalName || null,
    externalAccountId: body.id || null,
    metadata: { name: body.displayName || null, provider: 'microsoft' },
  };
};

export const completeOAuthCallback = async (payload: {
  provider: BookingExternalProvider;
  request: NextRequest;
  code: string;
  updatedBy: string;
}) => {
  if (payload.provider === 'google') {
    const tokenResult = await exchangeGoogleCode(payload.request, payload.code);
    const profile = await fetchGoogleProfile(tokenResult.accessToken);
    await upsertIntegrationConnection({
      provider: 'google',
      accessToken: tokenResult.accessToken,
      refreshToken: tokenResult.refreshToken,
      expiresAt: tokenResult.expiresAt,
      scopes: tokenResult.scopes,
      accountEmail: profile.accountEmail,
      externalAccountId: profile.externalAccountId,
      metadata: {
        ...profile.metadata,
        idToken: tokenResult.idToken || null,
      },
      updatedBy: payload.updatedBy,
    });
    return profile;
  }

  const tokenResult = await exchangeMicrosoftCode(payload.request, payload.code);
  const profile = await fetchMicrosoftProfile(tokenResult.accessToken);
  await upsertIntegrationConnection({
    provider: 'microsoft',
    accessToken: tokenResult.accessToken,
    refreshToken: tokenResult.refreshToken,
    expiresAt: tokenResult.expiresAt,
    scopes: tokenResult.scopes,
    accountEmail: profile.accountEmail,
    externalAccountId: profile.externalAccountId,
    metadata: {
      ...profile.metadata,
      idToken: tokenResult.idToken || null,
    },
    updatedBy: payload.updatedBy,
  });
  return profile;
};

export const disconnectOAuthProvider = async (payload: {
  provider: BookingExternalProvider;
  updatedBy: string;
}) => {
  const existing = await getIntegrationConnection(payload.provider);
  if (
    payload.provider === 'google' &&
    existing?.accessTokenEncrypted &&
    process.env.APP_ENCRYPTION_KEY
  ) {
    // best effort token revoke; if it fails we still clear local state
    try {
      const decrypted = await getDecryptedConnectionTokens('google');
      const token = decrypted?.accessToken;
      if (token) {
        const url = new URL(GOOGLE_REVOKE_ENDPOINT);
        url.searchParams.set('token', token);
        await fetch(url.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        });
      }
    } catch {
      // no-op
    }
  }

  await clearIntegrationConnection(payload.provider, payload.updatedBy);
};

export const getProviderStatus = async (provider: BookingExternalProvider) => {
  const row = await getIntegrationConnection(provider);
  return {
    provider,
    isConnected: !!row?.isConnected,
    accountEmail: row?.accountEmail || null,
    externalAccountId: row?.externalAccountId || null,
    expiresAt: row?.expiresAt ? row.expiresAt.toISOString() : null,
    scopes: parseScopes(row?.scopes || ''),
    updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
  };
};
