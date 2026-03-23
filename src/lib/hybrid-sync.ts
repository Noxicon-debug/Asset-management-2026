import { createHash } from 'crypto';
import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  appSettings,
  hybridSyncApplied,
  hybridSyncChanges,
  hybridSyncConflicts,
  hybridSyncConnection,
  hybridSyncFileQueue,
  hybridSyncState,
  hybridSyncTombstones,
} from '@/db/schema';
import { signHybridRequestHeaders } from '@/lib/hybrid-sync-auth';
import { resolveWithinNasRoot } from '@/lib/nas-storage';
import { decryptSecret } from '@/lib/secret-crypto';

const SETTINGS_ID = 1;
const CONNECTION_ID = 1;
const DEFAULT_BATCH = 200;

export const HYBRID_REPLICATED_ENTITIES = [
  'customers',
  'inventory_items',
  'packages',
  'package_items',
  'bookings',
  'booking_participants',
  'booking_checklist_items',
  'booking_external_links',
  'booking_activity',
  'payments',
  'finance_expenses',
  'teams',
  'team_members',
  'projects',
  'project_stage_progress',
  'project_tasks',
  'project_assets',
  'project_deliveries',
  'project_activity',
  'app_settings',
] as const;

export type HybridEntity = (typeof HYBRID_REPLICATED_ENTITIES)[number];

export type HybridChange = {
  id?: number;
  sourceNodeId: string;
  sourceChangeId: string;
  entity: HybridEntity;
  op: 'upsert' | 'delete';
  syncUuid: string;
  payload: Record<string, unknown> | null;
  occurredAt: string;
  direction?: string;
};

export type HybridRunSummary = {
  mode: string;
  skipped: boolean;
  reason?: string;
  seeded: boolean;
  pushed: number;
  pulled: number;
  applied: number;
  conflicts: number;
  errors: string[];
  syncedAt: string;
};

type HybridRuntime = {
  deploymentMode: string;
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
  nasRootPath: string;
};

const escapeSqlLiteral = (value: unknown): string => {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'NULL';
    return String(value);
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value instanceof Date) return `'${value.toISOString().replace(/'/g, "''")}'`;
  return `'${String(value).replace(/'/g, "''")}'`;
};

const quoteIdentifier = (value: string) => `"${value.replace(/"/g, '""')}"`;

const isValidEntity = (value: string): value is HybridEntity =>
  (HYBRID_REPLICATED_ENTITIES as readonly string[]).includes(value);

const isValidColumnName = (value: string) => /^[a-z_][a-z0-9_]*$/.test(value);

const parsePayload = (value: unknown): Record<string, unknown> | null => {
  if (!value) return null;
  if (typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value !== 'string') return null;
  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
};

const toTimestamp = (value: unknown): Date | null => {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== 'string') return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const readRuntime = async (): Promise<HybridRuntime> => {
  const [settings] = await db
    .select({
      deploymentMode: appSettings.deploymentMode,
      instanceId: appSettings.instanceId,
      instanceName: appSettings.instanceName,
      hybridSyncEnabled: appSettings.hybridSyncEnabled,
      hybridSyncHubUrl: appSettings.hybridSyncHubUrl,
      hybridSyncIntervalSeconds: appSettings.hybridSyncIntervalSeconds,
      hybridSyncBatchSize: appSettings.hybridSyncBatchSize,
      hybridSyncTimeoutSeconds: appSettings.hybridSyncTimeoutSeconds,
      hybridSyncMaxRetries: appSettings.hybridSyncMaxRetries,
      hybridSyncBackoffSeconds: appSettings.hybridSyncBackoffSeconds,
      hybridSyncPushEnabled: appSettings.hybridSyncPushEnabled,
      hybridSyncPullEnabled: appSettings.hybridSyncPullEnabled,
      hybridSyncIncludeSettings: appSettings.hybridSyncIncludeSettings,
      hybridSyncIncludeSmallUploads: appSettings.hybridSyncIncludeSmallUploads,
      hybridSyncSmallUploadMaxMb: appSettings.hybridSyncSmallUploadMaxMb,
      maintenanceMode: appSettings.maintenanceMode,
      readOnlyMode: appSettings.readOnlyMode,
      maintenanceBanner: appSettings.maintenanceBanner,
      nasRootPath: appSettings.nasRootPath,
    })
    .from(appSettings)
    .where(eq(appSettings.id, SETTINGS_ID))
    .limit(1);

  return {
    deploymentMode: settings?.deploymentMode || 'standalone',
    instanceId: settings?.instanceId || 'local-instance',
    instanceName: settings?.instanceName || 'Local Instance',
    hybridSyncEnabled: settings?.hybridSyncEnabled ?? false,
    hybridSyncHubUrl: settings?.hybridSyncHubUrl || null,
    hybridSyncIntervalSeconds: Math.max(10, Number(settings?.hybridSyncIntervalSeconds || 60)),
    hybridSyncBatchSize: Math.max(10, Number(settings?.hybridSyncBatchSize || DEFAULT_BATCH)),
    hybridSyncTimeoutSeconds: Math.max(5, Number(settings?.hybridSyncTimeoutSeconds || 15)),
    hybridSyncMaxRetries: Math.max(0, Number(settings?.hybridSyncMaxRetries || 5)),
    hybridSyncBackoffSeconds: Math.max(1, Number(settings?.hybridSyncBackoffSeconds || 10)),
    hybridSyncPushEnabled: settings?.hybridSyncPushEnabled ?? true,
    hybridSyncPullEnabled: settings?.hybridSyncPullEnabled ?? true,
    hybridSyncIncludeSettings: settings?.hybridSyncIncludeSettings ?? true,
    hybridSyncIncludeSmallUploads: settings?.hybridSyncIncludeSmallUploads ?? true,
    hybridSyncSmallUploadMaxMb: Math.max(1, Number(settings?.hybridSyncSmallUploadMaxMb || 25)),
    maintenanceMode: settings?.maintenanceMode ?? false,
    readOnlyMode: settings?.readOnlyMode ?? false,
    maintenanceBanner: settings?.maintenanceBanner || '',
    nasRootPath: settings?.nasRootPath || '/mnt/hybrid-nas/projects',
  };
};

const getEdgeConnection = async () => {
  const [connection] = await db
    .select()
    .from(hybridSyncConnection)
    .where(eq(hybridSyncConnection.id, CONNECTION_ID))
    .limit(1);
  return connection || null;
};

const getOrCreateState = async (peerNodeId: string) => {
  const [state] = await db
    .select()
    .from(hybridSyncState)
    .where(eq(hybridSyncState.peerNodeId, peerNodeId))
    .limit(1);

  if (state) return state;

  const [created] = await db
    .insert(hybridSyncState)
    .values({
      peerNodeId,
      lastPushedLocalChangeId: 0,
      lastPulledRemoteChangeId: 0,
      initialSeedCompleted: false,
      consecutiveFailures: 0,
      updatedAt: new Date(),
    })
    .returning();

  return created;
};

const sha256Hex = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

const UPLOADS_ROOT = path.resolve(process.cwd(), 'public', 'uploads');

const resolveWithinPublicUploads = (relativeUrl: string) => {
  const trimmed = relativeUrl.trim();
  if (!trimmed.startsWith('/uploads/')) {
    throw new Error('invalid_upload_url');
  }

  const normalizedRelative = trimmed.replace(/^\/+/, '');
  const absolutePath = path.resolve(process.cwd(), 'public', normalizedRelative);
  if (absolutePath !== UPLOADS_ROOT && !absolutePath.startsWith(`${UPLOADS_ROOT}${path.sep}`)) {
    throw new Error('upload_path_outside_root');
  }

  return {
    absolutePath,
    normalizedRelativeUrl: `/${normalizedRelative}`,
  };
};

const withInlineFile = async (params: {
  entity: HybridEntity;
  op: 'upsert' | 'delete';
  payload: Record<string, unknown> | null;
  runtime: HybridRuntime;
}) => {
  if (params.op !== 'upsert' || !params.payload) {
    return params.payload;
  }

  if (
    typeof params.payload.__hybrid_file_data_base64 === 'string' &&
    params.payload.__hybrid_file_data_base64.length > 0
  ) {
    return params.payload;
  }

  if (params.entity === 'inventory_items') {
    const imageUrl =
      typeof params.payload.image_url === 'string' ? params.payload.image_url.trim() : '';
    if (!imageUrl || !params.runtime.hybridSyncIncludeSmallUploads) {
      return params.payload;
    }
    if (!imageUrl.startsWith('/uploads/')) {
      return params.payload;
    }

    try {
      const { absolutePath, normalizedRelativeUrl } = resolveWithinPublicUploads(imageUrl);
      const maxBytes = params.runtime.hybridSyncSmallUploadMaxMb * 1024 * 1024;
      const fileBuffer = await readFile(absolutePath);
      if (fileBuffer.length > maxBytes) return params.payload;

      return {
        ...params.payload,
        __hybrid_file_data_base64: fileBuffer.toString('base64'),
        __hybrid_file_mime_type:
          typeof params.payload.image_mime_type === 'string'
            ? params.payload.image_mime_type
            : null,
        __hybrid_file_size_bytes: fileBuffer.length,
        __hybrid_upload_relative_url: normalizedRelativeUrl,
      };
    } catch {
      return params.payload;
    }
  }

  if (params.entity !== 'project_assets') {
    return params.payload;
  }

  const storageMode = String(params.payload.storage_mode || '');
  const relativePath =
    typeof params.payload.nas_relative_path === 'string'
      ? params.payload.nas_relative_path.trim()
      : '';

  if (storageMode !== 'uploaded' || !relativePath || !params.runtime.hybridSyncIncludeSmallUploads) {
    return params.payload;
  }

  try {
    const { absolutePath } = resolveWithinNasRoot(params.runtime.nasRootPath, relativePath);
    const statSize = Number(params.payload.size_bytes || 0);
    const maxBytes = params.runtime.hybridSyncSmallUploadMaxMb * 1024 * 1024;
    if (statSize > 0 && statSize > maxBytes) return params.payload;

    const fileBuffer = await readFile(absolutePath);
    if (fileBuffer.length > maxBytes) return params.payload;

    return {
      ...params.payload,
      __hybrid_file_data_base64: fileBuffer.toString('base64'),
      __hybrid_file_mime_type:
        typeof params.payload.mime_type === 'string' ? params.payload.mime_type : null,
      __hybrid_file_size_bytes: fileBuffer.length,
    };
  } catch {
    return params.payload;
  }
};

const persistInlineFileIfPresent = async (
  payload: Record<string, unknown>,
  runtime: HybridRuntime
) => {
  const base64Data =
    typeof payload.__hybrid_file_data_base64 === 'string'
      ? payload.__hybrid_file_data_base64
      : null;
  if (!base64Data) return false;

  const uploadRelativeUrl =
    typeof payload.__hybrid_upload_relative_url === 'string'
      ? payload.__hybrid_upload_relative_url.trim()
      : null;
  if (base64Data && uploadRelativeUrl) {
    const { absolutePath } = resolveWithinPublicUploads(uploadRelativeUrl);
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, Buffer.from(base64Data, 'base64'));
    return true;
  }

  const relativePath =
    typeof payload.nas_relative_path === 'string' ? payload.nas_relative_path.trim() : null;
  if (!relativePath) return false;

  const { absolutePath } = resolveWithinNasRoot(runtime.nasRootPath, relativePath);
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, Buffer.from(base64Data, 'base64'));
  return true;
};

const stripHybridPayloadMeta = (payload: Record<string, unknown>) => {
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (key.startsWith('__hybrid_')) continue;
    next[key] = value;
  }
  return next;
};

const fetchRowBySyncUuid = async (entity: HybridEntity, syncUuid: string) => {
  const query = `SELECT * FROM ${quoteIdentifier(entity)} WHERE "sync_uuid" = ${escapeSqlLiteral(syncUuid)} LIMIT 1`;
  const result = await db.execute(sql.raw(query));
  const rows = (result as unknown as { rows?: Record<string, unknown>[] }).rows || [];
  return rows[0] || null;
};

const fetchTombstone = async (entity: HybridEntity, syncUuid: string) => {
  const [row] = await db
    .select({ deletedAt: hybridSyncTombstones.deletedAt })
    .from(hybridSyncTombstones)
    .where(
      and(
        eq(hybridSyncTombstones.entity, entity),
        eq(hybridSyncTombstones.syncUuid, syncUuid)
      )
    )
    .limit(1);
  return row || null;
};

const logConflict = async (input: {
  peerNodeId: string;
  entity: HybridEntity;
  syncUuid: string;
  localUpdatedAt: Date | null;
  remoteUpdatedAt: Date | null;
  winner: 'local' | 'remote';
  reason: string;
  localPayload: Record<string, unknown> | null;
  remotePayload: Record<string, unknown> | null;
}) => {
  await db.insert(hybridSyncConflicts).values({
    peerNodeId: input.peerNodeId,
    entity: input.entity,
    syncUuid: input.syncUuid,
    localUpdatedAt: input.localUpdatedAt,
    remoteUpdatedAt: input.remoteUpdatedAt,
    winner: input.winner,
    reason: input.reason,
    localPayload: input.localPayload ? JSON.stringify(input.localPayload) : null,
    remotePayload: input.remotePayload ? JSON.stringify(input.remotePayload) : null,
  });
};

const runUpsertSql = async (entity: HybridEntity, payload: Record<string, unknown>) => {
  const keys = Object.keys(payload).filter((key) => isValidColumnName(key));
  if (!keys.includes('sync_uuid')) {
    throw new Error(`Missing sync_uuid in payload for ${entity}`);
  }

  const columns = keys.map((key) => quoteIdentifier(key)).join(', ');
  const values = keys.map((key) => escapeSqlLiteral(payload[key])).join(', ');
  const updateSet = keys
    .filter((key) => key !== 'id' && key !== 'created_at')
    .map((key) => `${quoteIdentifier(key)} = EXCLUDED.${quoteIdentifier(key)}`)
    .join(', ');

  if (!updateSet) return;

  const conflictTarget = entity === 'app_settings' ? '"id"' : '"sync_uuid"';
  const query = `
    INSERT INTO ${quoteIdentifier(entity)} (${columns})
    VALUES (${values})
    ON CONFLICT (${conflictTarget}) DO UPDATE
    SET ${updateSet}
  `;

  await db.execute(sql.raw(query));
};

const runDeleteSql = async (entity: HybridEntity, syncUuid: string) => {
  if (entity === 'app_settings') return;
  const query = `DELETE FROM ${quoteIdentifier(entity)} WHERE "sync_uuid" = ${escapeSqlLiteral(syncUuid)}`;
  await db.execute(sql.raw(query));
};

const markApplied = async (change: HybridChange) => {
  await db
    .insert(hybridSyncApplied)
    .values({
      sourceNodeId: change.sourceNodeId,
      sourceChangeId: change.sourceChangeId,
      entity: change.entity,
      syncUuid: change.syncUuid,
      appliedAt: new Date(),
    })
    .onConflictDoNothing();
};

const isAlreadyApplied = async (change: HybridChange) => {
  const [row] = await db
    .select({ id: hybridSyncApplied.id })
    .from(hybridSyncApplied)
    .where(
      and(
        eq(hybridSyncApplied.sourceNodeId, change.sourceNodeId),
        eq(hybridSyncApplied.sourceChangeId, change.sourceChangeId)
      )
    )
    .limit(1);
  return !!row;
};

const applyOneChange = async (params: {
  change: HybridChange;
  runtime: HybridRuntime;
  peerNodeId: string;
  cloudPeerNodeId: string | null;
}) => {
  const { change, runtime } = params;

  if (!isValidEntity(change.entity)) {
    throw new Error(`Unsupported entity: ${change.entity}`);
  }

  if (await isAlreadyApplied(change)) {
    return { applied: false, conflict: false };
  }

  const remotePayload = change.payload;
  const remoteUpdatedAt =
    toTimestamp(remotePayload?.updated_at) ||
    toTimestamp(remotePayload?.created_at) ||
    toTimestamp(change.occurredAt) ||
    new Date();

  const existing = await fetchRowBySyncUuid(change.entity, change.syncUuid);
  const localUpdatedAt =
    toTimestamp(existing?.updated_at) || toTimestamp(existing?.created_at) || null;

  const tombstone = await fetchTombstone(change.entity, change.syncUuid);
  if (change.op === 'upsert' && tombstone?.deletedAt && tombstone.deletedAt >= remoteUpdatedAt) {
    await markApplied(change);
    return { applied: false, conflict: true };
  }

  if (existing && localUpdatedAt) {
    const localTime = localUpdatedAt.getTime();
    const remoteTime = remoteUpdatedAt.getTime();
    const tieRemoteWins =
      runtime.deploymentMode === 'onprem_edge' &&
      !!params.cloudPeerNodeId &&
      change.sourceNodeId === params.cloudPeerNodeId;

    if (localTime > remoteTime || (localTime === remoteTime && !tieRemoteWins)) {
      await logConflict({
        peerNodeId: params.peerNodeId,
        entity: change.entity,
        syncUuid: change.syncUuid,
        localUpdatedAt,
        remoteUpdatedAt,
        winner: 'local',
        reason: localTime > remoteTime ? 'local_newer' : 'cloud_tie_break_local',
        localPayload: existing,
        remotePayload,
      });
      await markApplied(change);
      return { applied: false, conflict: true };
    }
  }

  await db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL app.sync_suppress = '1'`);

    if (change.op === 'delete') {
      const deletedAt = remoteUpdatedAt;
      await tx
        .insert(hybridSyncTombstones)
        .values({
          entity: change.entity,
          syncUuid: change.syncUuid,
          deletedAt,
          sourceNodeId: change.sourceNodeId,
          sourceChangeId: change.sourceChangeId,
          payload: remotePayload ? JSON.stringify(remotePayload) : null,
        })
        .onConflictDoUpdate({
          target: [hybridSyncTombstones.entity, hybridSyncTombstones.syncUuid],
          set: {
            deletedAt,
            sourceNodeId: change.sourceNodeId,
            sourceChangeId: change.sourceChangeId,
            payload: remotePayload ? JSON.stringify(remotePayload) : null,
          },
        });

      if (change.entity !== 'app_settings') {
        const query = `DELETE FROM ${quoteIdentifier(change.entity)} WHERE "sync_uuid" = ${escapeSqlLiteral(
          change.syncUuid
        )}`;
        await tx.execute(sql.raw(query));
      }
    } else {
      if (!remotePayload) throw new Error('Missing payload for upsert change');

      const payload = stripHybridPayloadMeta({ ...remotePayload, sync_uuid: change.syncUuid });
      const keys = Object.keys(payload).filter((key) => isValidColumnName(key));
      if (!keys.includes('sync_uuid')) keys.push('sync_uuid');
      if (!payload.sync_uuid) payload.sync_uuid = change.syncUuid;

      const columns = keys.map((key) => quoteIdentifier(key)).join(', ');
      const values = keys.map((key) => escapeSqlLiteral(payload[key])).join(', ');
      const updateSet = keys
        .filter((key) => key !== 'id' && key !== 'created_at')
        .map((key) => `${quoteIdentifier(key)} = EXCLUDED.${quoteIdentifier(key)}`)
        .join(', ');
      const conflictTarget = change.entity === 'app_settings' ? '"id"' : '"sync_uuid"';

      const query = `
        INSERT INTO ${quoteIdentifier(change.entity)} (${columns})
        VALUES (${values})
        ON CONFLICT (${conflictTarget}) DO UPDATE
        SET ${updateSet}
      `;
      await tx.execute(sql.raw(query));
    }
  });

  if (change.op === 'upsert' && remotePayload) {
    const inlineData =
      typeof remotePayload.__hybrid_file_data_base64 === 'string' &&
      remotePayload.__hybrid_file_data_base64.length > 0;

    if (inlineData) {
      const sizeBytes =
        typeof remotePayload.__hybrid_file_size_bytes === 'number'
          ? Math.max(0, Math.round(remotePayload.__hybrid_file_size_bytes))
          : null;
      const mimeType =
        typeof remotePayload.__hybrid_file_mime_type === 'string'
          ? remotePayload.__hybrid_file_mime_type
          : null;

      const [queueItem] = await db
        .insert(hybridSyncFileQueue)
        .values({
          sourceNodeId: change.sourceNodeId,
          entity: change.entity,
          assetSyncUuid: change.syncUuid,
          status: 'pending',
          attempts: 0,
          lastError: null,
          fileData: remotePayload.__hybrid_file_data_base64 as string,
          fileMimeType: mimeType,
          fileSizeBytes: sizeBytes,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning({
          id: hybridSyncFileQueue.id,
        });

      try {
        await persistInlineFileIfPresent(remotePayload, runtime);
        await db
          .update(hybridSyncFileQueue)
          .set({
            status: 'synced',
            attempts: 1,
            lastError: null,
            updatedAt: new Date(),
          })
          .where(eq(hybridSyncFileQueue.id, queueItem.id));
      } catch (error) {
        await db
          .update(hybridSyncFileQueue)
          .set({
            status: 'error',
            attempts: 1,
            lastError: (error as Error).message || 'file_write_failed',
            updatedAt: new Date(),
          })
          .where(eq(hybridSyncFileQueue.id, queueItem.id));
      }
    } else {
      await persistInlineFileIfPresent(remotePayload, runtime).catch(() => undefined);
    }
  }

  await markApplied(change);
  return { applied: true, conflict: false };
};

const fetchLocalChanges = async (params: {
  instanceId: string;
  afterId: number;
  limit: number;
  runtime: HybridRuntime;
}) => {
  const rows = await db
    .select()
    .from(hybridSyncChanges)
    .where(
      and(
        gt(hybridSyncChanges.id, params.afterId),
        eq(hybridSyncChanges.sourceNodeId, params.instanceId)
      )
    )
    .orderBy(asc(hybridSyncChanges.id))
    .limit(params.limit);

  const prepared: HybridChange[] = [];

  for (const row of rows) {
    const entity = row.entity as HybridEntity;
    if (!isValidEntity(entity)) continue;
    if (entity === 'app_settings' && !params.runtime.hybridSyncIncludeSettings) continue;

    let payload = parsePayload(row.payload);
    if (payload) {
      payload = await withInlineFile({
        entity,
        op: row.op === 'delete' ? 'delete' : 'upsert',
        payload,
        runtime: params.runtime,
      });
    }

    prepared.push({
      id: row.id,
      sourceNodeId: row.sourceNodeId,
      sourceChangeId: row.sourceChangeId,
      entity,
      op: row.op === 'delete' ? 'delete' : 'upsert',
      syncUuid: row.syncUuid,
      payload,
      occurredAt: row.occurredAt.toISOString(),
      direction: row.direction,
    });
  }

  return prepared;
};

const postJson = async (input: {
  url: string;
  method: 'GET' | 'POST';
  nodeId: string;
  key: string;
  body?: Record<string, unknown>;
  timeoutSeconds: number;
}) => {
  const bodyText = input.body ? JSON.stringify(input.body) : '';
  const urlObj = new URL(input.url);
  const pathWithQuery = `${urlObj.pathname}${urlObj.search}`;
  const headers = signHybridRequestHeaders({
    key: input.key,
    nodeId: input.nodeId,
    method: input.method,
    pathWithQuery,
    bodyText,
  });

  const timeout = AbortSignal.timeout(input.timeoutSeconds * 1000);
  const response = await fetch(input.url, {
    method: input.method,
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
    body: input.method === 'POST' ? bodyText : undefined,
    signal: timeout,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((payload as { error?: string })?.error || `HTTP ${response.status}`);
  }

  return payload as Record<string, unknown>;
};

const runSeedPull = async (params: {
  runtime: HybridRuntime;
  connection: NonNullable<Awaited<ReturnType<typeof getEdgeConnection>>>;
  state: Awaited<ReturnType<typeof getOrCreateState>>;
}) => {
  const key = decryptSecret(params.connection.apiKeyEncrypted || '');
  const seedUrl = `${params.connection.hubUrl}/api/hybrid-sync/cloud/pull?seed=true&limit=${params.runtime.hybridSyncBatchSize}`;
  const payload = await postJson({
    url: seedUrl,
    method: 'GET',
    nodeId: params.runtime.instanceId,
    key,
    timeoutSeconds: params.runtime.hybridSyncTimeoutSeconds,
  });

  const changesRaw = Array.isArray(payload.changes) ? payload.changes : [];
  let applied = 0;
  let conflicts = 0;

  for (const item of changesRaw) {
    const change = item as HybridChange;
    if (!change || !isValidEntity(change.entity)) continue;
    const result = await applyOneChange({
      change,
      runtime: params.runtime,
      peerNodeId: params.connection.peerNodeId || 'cloud-hub',
      cloudPeerNodeId: params.connection.peerNodeId || null,
    });
    if (result.applied) applied += 1;
    if (result.conflict) conflicts += 1;
  }

  const highWaterMark = Number(payload.highWaterMark || 0);
  await db
    .update(hybridSyncState)
    .set({
      initialSeedCompleted: true,
      lastPulledRemoteChangeId: Math.max(0, highWaterMark),
      updatedAt: new Date(),
    })
    .where(eq(hybridSyncState.id, params.state.id));

  return { applied, conflicts };
};

const pushLocalChanges = async (params: {
  runtime: HybridRuntime;
  connection: NonNullable<Awaited<ReturnType<typeof getEdgeConnection>>>;
  state: Awaited<ReturnType<typeof getOrCreateState>>;
}) => {
  const changes = await fetchLocalChanges({
    instanceId: params.runtime.instanceId,
    afterId: params.state.lastPushedLocalChangeId,
    limit: params.runtime.hybridSyncBatchSize,
    runtime: params.runtime,
  });

  if (changes.length === 0) return { pushed: 0 };

  const key = decryptSecret(params.connection.apiKeyEncrypted || '');
  const pushUrl = `${params.connection.hubUrl}/api/hybrid-sync/cloud/push`;

  await postJson({
    url: pushUrl,
    method: 'POST',
    nodeId: params.runtime.instanceId,
    key,
    timeoutSeconds: params.runtime.hybridSyncTimeoutSeconds,
    body: {
      changes,
    },
  });

  const maxId = Math.max(...changes.map((change) => change.id || 0));
  await db
    .update(hybridSyncState)
    .set({
      lastPushedLocalChangeId: maxId,
      updatedAt: new Date(),
    })
    .where(eq(hybridSyncState.id, params.state.id));

  return { pushed: changes.length };
};

const pullRemoteChanges = async (params: {
  runtime: HybridRuntime;
  connection: NonNullable<Awaited<ReturnType<typeof getEdgeConnection>>>;
  state: Awaited<ReturnType<typeof getOrCreateState>>;
}) => {
  const key = decryptSecret(params.connection.apiKeyEncrypted || '');
  const pullUrl = `${params.connection.hubUrl}/api/hybrid-sync/cloud/pull?since=${params.state.lastPulledRemoteChangeId}&limit=${params.runtime.hybridSyncBatchSize}`;

  const payload = await postJson({
    url: pullUrl,
    method: 'GET',
    nodeId: params.runtime.instanceId,
    key,
    timeoutSeconds: params.runtime.hybridSyncTimeoutSeconds,
  });

  const changes = (Array.isArray(payload.changes) ? payload.changes : []) as HybridChange[];
  const highWaterMark = Math.max(
    params.state.lastPulledRemoteChangeId,
    Number(payload.highWaterMark || 0)
  );
  let applied = 0;
  let conflicts = 0;
  let maxRemoteId = highWaterMark;

  for (const rawChange of changes) {
    if (!rawChange || !isValidEntity(rawChange.entity)) continue;
    if (rawChange.sourceNodeId === params.runtime.instanceId) {
      maxRemoteId = Math.max(maxRemoteId, Number(rawChange.id || 0));
      continue;
    }

    const result = await applyOneChange({
      change: rawChange,
      runtime: params.runtime,
      peerNodeId: params.connection.peerNodeId || 'cloud-hub',
      cloudPeerNodeId: params.connection.peerNodeId || null,
    });

    if (result.applied) applied += 1;
    if (result.conflict) conflicts += 1;
    maxRemoteId = Math.max(maxRemoteId, Number(rawChange.id || 0));
  }

  await db
    .update(hybridSyncState)
    .set({
      lastPulledRemoteChangeId: maxRemoteId,
      updatedAt: new Date(),
    })
    .where(eq(hybridSyncState.id, params.state.id));

  return { pulled: changes.length, applied, conflicts };
};

export const runHybridSyncCycle = async (): Promise<HybridRunSummary> => {
  const runtime = await readRuntime();
  const summary: HybridRunSummary = {
    mode: runtime.deploymentMode,
    skipped: false,
    seeded: false,
    pushed: 0,
    pulled: 0,
    applied: 0,
    conflicts: 0,
    errors: [],
    syncedAt: new Date().toISOString(),
  };

  if (!runtime.hybridSyncEnabled) {
    summary.skipped = true;
    summary.reason = 'hybrid_sync_disabled';
    return summary;
  }

  if (runtime.deploymentMode !== 'onprem_edge') {
    summary.skipped = true;
    summary.reason = `deployment_mode_${runtime.deploymentMode}`;
    return summary;
  }

  const connection = await getEdgeConnection();
  if (!connection?.enabled || !connection.hubUrl || !connection.peerNodeId || !connection.apiKeyEncrypted) {
    summary.skipped = true;
    summary.reason = 'edge_connection_not_configured';
    return summary;
  }

  const state = await getOrCreateState(connection.peerNodeId);

  try {
    if (!state.initialSeedCompleted && runtime.hybridSyncPullEnabled) {
      const seeded = await runSeedPull({ runtime, connection, state });
      summary.seeded = true;
      summary.applied += seeded.applied;
      summary.conflicts += seeded.conflicts;
    }

    if (runtime.hybridSyncPushEnabled) {
      const pushed = await pushLocalChanges({ runtime, connection, state });
      summary.pushed = pushed.pushed;
    }

    if (runtime.hybridSyncPullEnabled) {
      const pulled = await pullRemoteChanges({ runtime, connection, state });
      summary.pulled = pulled.pulled;
      summary.applied += pulled.applied;
      summary.conflicts += pulled.conflicts;
    }

    await db
      .update(hybridSyncState)
      .set({
        lastSuccessAt: new Date(),
        lastError: null,
        consecutiveFailures: 0,
        updatedAt: new Date(),
      })
      .where(eq(hybridSyncState.id, state.id));
  } catch (error) {
    const message = (error as Error).message || 'Hybrid sync failed';
    summary.errors.push(message);

    await db
      .update(hybridSyncState)
      .set({
        lastFailureAt: new Date(),
        lastError: message,
        consecutiveFailures: state.consecutiveFailures + 1,
        updatedAt: new Date(),
      })
      .where(eq(hybridSyncState.id, state.id));
  }

  summary.syncedAt = new Date().toISOString();
  return summary;
};

export const relayIncomingCloudChanges = async (params: {
  peerNodeId: string;
  changes: HybridChange[];
}) => {
  const runtime = await readRuntime();
  let applied = 0;
  let conflicts = 0;

  for (const change of params.changes) {
    if (!isValidEntity(change.entity)) continue;

    const result = await applyOneChange({
      change,
      runtime,
      peerNodeId: params.peerNodeId,
      cloudPeerNodeId: params.peerNodeId,
    });

    if (result.applied) applied += 1;
    if (result.conflict) conflicts += 1;

    await db
      .insert(hybridSyncChanges)
      .values({
        sourceNodeId: change.sourceNodeId,
        sourceChangeId: change.sourceChangeId,
        entity: change.entity,
        op: change.op,
        syncUuid: change.syncUuid,
        payload: change.payload ? JSON.stringify(change.payload) : null,
        occurredAt: toTimestamp(change.occurredAt) || new Date(),
        direction: 'relay',
      })
      .onConflictDoNothing();
  }

  return { applied, conflicts };
};

export const listCloudChanges = async (params: {
  since: number;
  limit: number;
  requesterNodeId: string;
}) => {
  const runtime = await readRuntime();
  const rows = await db
    .select()
    .from(hybridSyncChanges)
    .where(gt(hybridSyncChanges.id, params.since))
    .orderBy(asc(hybridSyncChanges.id))
    .limit(Math.max(1, Math.min(params.limit, 1000)));

  const changes: HybridChange[] = [];
  for (const row of rows) {
    const entity = row.entity as HybridEntity;
    if (!isValidEntity(entity)) continue;
    if (entity === 'app_settings' && !runtime.hybridSyncIncludeSettings) continue;

    let payload = parsePayload(row.payload);
    if (payload) {
      payload = await withInlineFile({
        entity,
        op: row.op === 'delete' ? 'delete' : 'upsert',
        payload,
        runtime,
      });
    }

    changes.push({
      id: row.id,
      sourceNodeId: row.sourceNodeId,
      sourceChangeId: row.sourceChangeId,
      entity,
      op: row.op === 'delete' ? 'delete' : 'upsert',
      syncUuid: row.syncUuid,
      payload,
      occurredAt: row.occurredAt.toISOString(),
      direction: row.direction,
    });
  }

  const filteredChanges = changes.filter(
    (change) => change.sourceNodeId !== params.requesterNodeId
  );
  const highWaterMark = rows.reduce(
    (max, row) => Math.max(max, Number(row.id || 0)),
    Math.max(0, params.since)
  );

  return {
    changes: filteredChanges,
    highWaterMark,
  };
};

const listSeedRowsForEntity = async (entity: HybridEntity) => {
  const query = `SELECT * FROM ${quoteIdentifier(entity)}`;
  const result = await db.execute(sql.raw(query));
  return ((result as unknown as { rows?: Record<string, unknown>[] }).rows || []).filter(
    (row) => typeof row.sync_uuid === 'string'
  );
};

export const buildCloudSeedSnapshot = async (limit: number) => {
  const runtime = await readRuntime();
  const boundedLimit = Math.max(100, Math.min(limit, 20000));
  const changes: HybridChange[] = [];

  for (const entity of HYBRID_REPLICATED_ENTITIES) {
    if (entity === 'app_settings' && !runtime.hybridSyncIncludeSettings) continue;

    const rows = await listSeedRowsForEntity(entity);
    for (const row of rows) {
      if (changes.length >= boundedLimit) break;
      let payload = { ...row } as Record<string, unknown>;
      payload =
        (await withInlineFile({
        entity,
        op: 'upsert',
        payload,
        runtime,
        })) || payload;

      const syncUuid = String(row.sync_uuid);
      const occurredAt =
        toTimestamp(row.updated_at)?.toISOString() ||
        toTimestamp(row.created_at)?.toISOString() ||
        new Date().toISOString();

      changes.push({
        sourceNodeId: runtime.instanceId,
        sourceChangeId: `seed:${entity}:${syncUuid}`,
        entity,
        op: 'upsert',
        syncUuid,
        payload,
        occurredAt,
        direction: 'seed',
      });
    }
    if (changes.length >= boundedLimit) break;
  }

  const [maxRow] = await db
    .select({ maxId: sql<number>`coalesce(max(${hybridSyncChanges.id}), 0)` })
    .from(hybridSyncChanges);

  return {
    changes,
    highWaterMark: Number(maxRow?.maxId || 0),
  };
};

export const getHybridStatus = async () => {
  const runtime = await readRuntime();
  const connection = await getEdgeConnection();
  const states = await db.select().from(hybridSyncState).orderBy(desc(hybridSyncState.updatedAt));
  const [recentConflictCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(hybridSyncConflicts);
  const [queueCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(hybridSyncFileQueue)
    .where(eq(hybridSyncFileQueue.status, 'pending'));

  return {
    runtime,
    connection: connection
      ? {
          id: connection.id,
          hubUrl: connection.hubUrl,
          peerNodeId: connection.peerNodeId,
          enabled: connection.enabled,
          updatedAt: connection.updatedAt,
        }
      : null,
    states,
    pendingFileQueue: Number(queueCount?.count || 0),
    conflictCount: Number(recentConflictCount?.count || 0),
  };
};

export const getHybridCloudFile = async (fileId: number) => {
  const [row] = await db
    .select()
    .from(hybridSyncFileQueue)
    .where(eq(hybridSyncFileQueue.id, fileId))
    .limit(1);
  return row || null;
};

export const enqueueHybridFileBlob = async (payload: {
  sourceNodeId: string;
  assetSyncUuid: string;
  dataBase64: string;
  mimeType: string | null;
  sizeBytes: number;
}) => {
  const [row] = await db
    .insert(hybridSyncFileQueue)
    .values({
      sourceNodeId: payload.sourceNodeId,
      entity: 'project_assets',
      assetSyncUuid: payload.assetSyncUuid,
      status: 'pending',
      attempts: 0,
      fileData: payload.dataBase64,
      fileMimeType: payload.mimeType,
      fileSizeBytes: payload.sizeBytes,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();

  return row;
};
