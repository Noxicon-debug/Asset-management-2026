import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { integrationConnections } from '@/db/schema';
import { BookingExternalProvider } from '@/lib/booking-types';
import { decryptSecret, encryptSecret } from '@/lib/secret-crypto';

export type IntegrationConnectionPayload = {
  provider: BookingExternalProvider;
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: Date | null;
  scopes: string[];
  accountEmail?: string | null;
  externalAccountId?: string | null;
  metadata?: Record<string, unknown> | null;
  updatedBy: string | null;
};

export const getIntegrationConnection = async (provider: BookingExternalProvider) => {
  const [row] = await db
    .select()
    .from(integrationConnections)
    .where(eq(integrationConnections.provider, provider))
    .limit(1);
  return row || null;
};

export const getConnectedProviders = async (): Promise<BookingExternalProvider[]> => {
  const rows = await db
    .select({
      provider: integrationConnections.provider,
      isConnected: integrationConnections.isConnected,
    })
    .from(integrationConnections);

  const providers: BookingExternalProvider[] = [];
  for (const row of rows) {
    if (!row.isConnected) continue;
    if (row.provider === 'google' || row.provider === 'microsoft') {
      providers.push(row.provider);
    }
  }
  return providers;
};

export const getDecryptedConnectionTokens = async (provider: BookingExternalProvider) => {
  const row = await getIntegrationConnection(provider);
  if (!row || !row.isConnected) return null;

  const accessToken = row.accessTokenEncrypted ? decryptSecret(row.accessTokenEncrypted) : null;
  const refreshToken = row.refreshTokenEncrypted ? decryptSecret(row.refreshTokenEncrypted) : null;

  return {
    row,
    accessToken,
    refreshToken,
    expiresAt: row.expiresAt,
    scopes: row.scopes ? row.scopes.split(',').map((part) => part.trim()).filter(Boolean) : [],
  };
};

export const upsertIntegrationConnection = async (payload: IntegrationConnectionPayload) => {
  const values = {
    provider: payload.provider,
    isConnected: !!payload.accessToken || !!payload.refreshToken,
    accountEmail: payload.accountEmail || null,
    externalAccountId: payload.externalAccountId || null,
    accessTokenEncrypted: payload.accessToken ? encryptSecret(payload.accessToken) : null,
    refreshTokenEncrypted: payload.refreshToken ? encryptSecret(payload.refreshToken) : null,
    expiresAt: payload.expiresAt || null,
    scopes: payload.scopes.join(','),
    metadataJson: payload.metadata ? JSON.stringify(payload.metadata) : null,
    updatedBy: payload.updatedBy,
    updatedAt: new Date(),
  };

  const [existing] = await db
    .select({ id: integrationConnections.id })
    .from(integrationConnections)
    .where(eq(integrationConnections.provider, payload.provider))
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(integrationConnections)
      .set(values)
      .where(eq(integrationConnections.id, existing.id))
      .returning();
    return updated;
  }

  const [created] = await db.insert(integrationConnections).values(values).returning();
  return created;
};

export const clearIntegrationConnection = async (
  provider: BookingExternalProvider,
  updatedBy: string | null
) => {
  const [existing] = await db
    .select({ id: integrationConnections.id })
    .from(integrationConnections)
    .where(eq(integrationConnections.provider, provider))
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(integrationConnections)
      .set({
        isConnected: false,
        accountEmail: null,
        externalAccountId: null,
        accessTokenEncrypted: null,
        refreshTokenEncrypted: null,
        expiresAt: null,
        scopes: null,
        metadataJson: null,
        updatedBy,
        updatedAt: new Date(),
      })
      .where(eq(integrationConnections.id, existing.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(integrationConnections)
    .values({
      provider,
      isConnected: false,
      updatedBy,
      updatedAt: new Date(),
    })
    .returning();
  return created;
};

export const updateConnectionAccessToken = async (payload: {
  provider: BookingExternalProvider;
  accessToken: string;
  expiresAt: Date | null;
  scopes?: string[];
}) => {
  await db
    .update(integrationConnections)
    .set({
      accessTokenEncrypted: encryptSecret(payload.accessToken),
      expiresAt: payload.expiresAt,
      scopes: payload.scopes ? payload.scopes.join(',') : undefined,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(integrationConnections.provider, payload.provider),
        eq(integrationConnections.isConnected, true)
      )
    );
};
