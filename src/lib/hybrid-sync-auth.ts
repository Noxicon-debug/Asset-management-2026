import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { and, eq, lt } from 'drizzle-orm';
import { db } from '@/db';
import { appSettings, hybridSyncNonces, hybridSyncPeers } from '@/db/schema';

export const HYBRID_HEADER_NODE_ID = 'x-hybrid-node-id';
export const HYBRID_HEADER_TIMESTAMP = 'x-hybrid-timestamp';
export const HYBRID_HEADER_NONCE = 'x-hybrid-nonce';
export const HYBRID_HEADER_SIGNATURE = 'x-hybrid-signature';

const SETTINGS_ID = 1;
const MAX_CLOCK_SKEW_SECONDS = 300;

const sha256Hex = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

export const hashHybridApiKey = (key: string) => sha256Hex(key);

export const generateHybridApiKey = () => `hsk_${randomBytes(24).toString('base64url')}`;

const getCanonicalString = (input: {
  method: string;
  pathWithQuery: string;
  timestamp: string;
  nonce: string;
  bodyHash: string;
}) =>
  [
    input.method.toUpperCase(),
    input.pathWithQuery,
    input.timestamp,
    input.nonce,
    input.bodyHash,
  ].join('\n');

export const buildHybridSignature = (input: {
  key: string;
  method: string;
  pathWithQuery: string;
  timestamp: string;
  nonce: string;
  bodyHash: string;
}) =>
  createHmac('sha256', input.key)
    .update(
      getCanonicalString({
        method: input.method,
        pathWithQuery: input.pathWithQuery,
        timestamp: input.timestamp,
        nonce: input.nonce,
        bodyHash: input.bodyHash,
      })
    )
    .digest('hex');

export const signHybridRequestHeaders = (input: {
  key: string;
  nodeId: string;
  method: string;
  pathWithQuery: string;
  bodyText?: string;
}) => {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(16).toString('base64url');
  const bodyHash = sha256Hex(input.bodyText || '');
  const signingKey = hashHybridApiKey(input.key);
  const signature = buildHybridSignature({
    key: signingKey,
    method: input.method,
    pathWithQuery: input.pathWithQuery,
    timestamp,
    nonce,
    bodyHash,
  });

  return {
    [HYBRID_HEADER_NODE_ID]: input.nodeId,
    [HYBRID_HEADER_TIMESTAMP]: timestamp,
    [HYBRID_HEADER_NONCE]: nonce,
    [HYBRID_HEADER_SIGNATURE]: signature,
  };
};

const secureStringEquals = (left: string, right: string) => {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
};

export const verifyHybridRequest = async (params: {
  method: string;
  pathWithQuery: string;
  headers: Headers;
  bodyText?: string;
}) => {
  const nodeId = params.headers.get(HYBRID_HEADER_NODE_ID)?.trim() || '';
  const timestamp = params.headers.get(HYBRID_HEADER_TIMESTAMP)?.trim() || '';
  const nonce = params.headers.get(HYBRID_HEADER_NONCE)?.trim() || '';
  const signature = params.headers.get(HYBRID_HEADER_SIGNATURE)?.trim() || '';

  if (!nodeId || !timestamp || !nonce || !signature) {
    return { ok: false as const, error: 'missing_hybrid_auth_headers' };
  }

  const tsSeconds = Number(timestamp);
  if (!Number.isFinite(tsSeconds)) {
    return { ok: false as const, error: 'invalid_timestamp' };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - tsSeconds) > MAX_CLOCK_SKEW_SECONDS) {
    return { ok: false as const, error: 'timestamp_out_of_range' };
  }

  const [settings] = await db
    .select({ deploymentMode: appSettings.deploymentMode, instanceId: appSettings.instanceId })
    .from(appSettings)
    .where(eq(appSettings.id, SETTINGS_ID))
    .limit(1);

  if (settings?.deploymentMode !== 'cloud_hub') {
    return { ok: false as const, error: 'not_cloud_hub' };
  }

  const [peer] = await db
    .select()
    .from(hybridSyncPeers)
    .where(and(eq(hybridSyncPeers.nodeId, nodeId), eq(hybridSyncPeers.enabled, true)))
    .limit(1);

  if (!peer) {
    return { ok: false as const, error: 'peer_not_found' };
  }

  const bodyHash = sha256Hex(params.bodyText || '');
  const expected = buildHybridSignature({
    key: peer.keyHash,
    method: params.method,
    pathWithQuery: params.pathWithQuery,
    timestamp,
    nonce,
    bodyHash,
  });

  if (!secureStringEquals(expected, signature)) {
    return { ok: false as const, error: 'invalid_signature' };
  }

  const nonceExpiry = new Date((tsSeconds + MAX_CLOCK_SKEW_SECONDS) * 1000);
  const [existingNonce] = await db
    .select({ id: hybridSyncNonces.id })
    .from(hybridSyncNonces)
    .where(and(eq(hybridSyncNonces.nodeId, nodeId), eq(hybridSyncNonces.nonce, nonce)))
    .limit(1);

  if (existingNonce) {
    return { ok: false as const, error: 'nonce_replay_detected' };
  }

  await db.insert(hybridSyncNonces).values({
    nodeId,
    nonce,
    expiresAt: nonceExpiry,
  });

  await db
    .delete(hybridSyncNonces)
    .where(lt(hybridSyncNonces.expiresAt, new Date()))
    .catch(() => undefined);

  await db
    .update(hybridSyncPeers)
    .set({
      lastSeenAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(hybridSyncPeers.id, peer.id));

  return {
    ok: true as const,
    peerNodeId: nodeId,
    cloudInstanceId: settings.instanceId,
  };
};
