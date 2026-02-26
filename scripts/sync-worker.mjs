const targetBaseUrl = process.env.SYNC_WORKER_TARGET_URL || 'http://web:3000';
const workerKey = process.env.SYNC_WORKER_KEY || '';
const minIntervalSeconds = 10;
const defaultIntervalSeconds = 60;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const loadIntervalsFromSettings = async () => {
  try {
    const response = await fetch(`${targetBaseUrl}/api/settings`);
    if (!response.ok) {
      return {
        bookingIntervalSeconds: defaultIntervalSeconds,
        hybridIntervalSeconds: defaultIntervalSeconds,
        hybridEnabled: false,
        cmsEnabled: false,
        cmsCacheTtlSeconds: 300,
        cmsLastSyncedAt: null,
      };
    }
    const body = await response.json();
    const bookingInterval = Number(body?.bookingSyncIntervalSeconds || defaultIntervalSeconds);
    const hybridInterval = Number(body?.hybridSyncIntervalSeconds || defaultIntervalSeconds);
    const cmsCacheTtl = Number(body?.cmsCacheTtlSeconds || 300);
    return {
      bookingIntervalSeconds: Math.max(minIntervalSeconds, Math.round(bookingInterval)),
      hybridIntervalSeconds: Math.max(minIntervalSeconds, Math.round(hybridInterval)),
      hybridEnabled: !!body?.hybridSyncEnabled,
      cmsEnabled: !!body?.cmsEnabled,
      cmsCacheTtlSeconds: Math.max(minIntervalSeconds, Math.round(cmsCacheTtl)),
      cmsLastSyncedAt:
        typeof body?.cmsLastSyncedAt === 'string' ? body.cmsLastSyncedAt : null,
    };
  } catch {
    return {
      bookingIntervalSeconds: defaultIntervalSeconds,
      hybridIntervalSeconds: defaultIntervalSeconds,
      hybridEnabled: false,
      cmsEnabled: false,
      cmsCacheTtlSeconds: 300,
      cmsLastSyncedAt: null,
    };
  }
};

const triggerBookingSync = async () => {
  const headers = { 'Content-Type': 'application/json' };
  if (workerKey) headers['x-sync-worker-key'] = workerKey;

  const response = await fetch(`${targetBaseUrl}/api/bookings/sync`, {
    method: 'POST',
    headers,
    body: '{}',
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || `Sync failed with status ${response.status}`);
  }
  return payload;
};

const triggerHybridSync = async () => {
  const headers = { 'Content-Type': 'application/json' };
  if (workerKey) headers['x-sync-worker-key'] = workerKey;

  const response = await fetch(`${targetBaseUrl}/api/hybrid-sync/run`, {
    method: 'POST',
    headers,
    body: '{}',
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || `Hybrid sync failed with status ${response.status}`);
  }
  return payload;
};

const triggerCmsSync = async () => {
  const headers = { 'Content-Type': 'application/json' };
  if (workerKey) headers['x-sync-worker-key'] = workerKey;

  const response = await fetch(`${targetBaseUrl}/api/cms/sync`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ scopes: ['home', 'login'] }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || `CMS sync failed with status ${response.status}`);
  }
  return payload;
};

const run = async () => {
  console.log(`[sync-worker] Starting. Target: ${targetBaseUrl}`);
  if (!workerKey) {
    console.warn('[sync-worker] SYNC_WORKER_KEY is not set. Worker calls may be rejected.');
  }

  let lastBookingSyncAt = 0;
  let lastHybridSyncAt = 0;
  let lastCmsSyncAt = 0;

  while (true) {
    const settings = await loadIntervalsFromSettings();
    const now = Date.now();

    const bookingIntervalMs = settings.bookingIntervalSeconds * 1000;
    const hybridIntervalMs = settings.hybridIntervalSeconds * 1000;
    const cmsIntervalMs = settings.cmsCacheTtlSeconds * 1000;

    try {
      if (now - lastBookingSyncAt >= bookingIntervalMs) {
        const result = await triggerBookingSync();
        const providers =
          Array.isArray(result?.syncedProviders) && result.syncedProviders.length > 0
            ? result.syncedProviders.join(', ')
            : 'none';
        lastBookingSyncAt = Date.now();
        console.log(
          `[sync-worker] Booking providers synced: ${providers} at ${new Date().toISOString()}`
        );
      }
    } catch (error) {
      console.error(
        `[sync-worker] booking ${new Date().toISOString()} ${(error && error.message) || error}`
      );
    }

    if (settings.hybridEnabled) {
      try {
        if (now - lastHybridSyncAt >= hybridIntervalMs) {
          const summary = await triggerHybridSync();
          lastHybridSyncAt = Date.now();
          console.log(
            `[sync-worker] Hybrid sync completed (mode=${summary?.mode || 'unknown'}, pushed=${summary?.pushed || 0}, pulled=${summary?.pulled || 0}, applied=${summary?.applied || 0}, conflicts=${summary?.conflicts || 0})`
          );
        }
      } catch (error) {
        console.error(
          `[sync-worker] hybrid ${new Date().toISOString()} ${(error && error.message) || error}`
        );
      }
    }

    if (settings.cmsEnabled) {
      try {
        const settingsLastSyncAt = settings.cmsLastSyncedAt
          ? Date.parse(settings.cmsLastSyncedAt)
          : 0;
        const lastKnownSyncAt = Math.max(lastCmsSyncAt, Number.isFinite(settingsLastSyncAt) ? settingsLastSyncAt : 0);

        if (now - lastKnownSyncAt >= cmsIntervalMs) {
          const cmsResult = await triggerCmsSync();
          lastCmsSyncAt = Date.now();
          const failedCount = Array.isArray(cmsResult?.failed) ? cmsResult.failed.length : 0;
          console.log(
            `[sync-worker] CMS sync completed (synced=${Array.isArray(cmsResult?.synced) ? cmsResult.synced.join(',') : 'none'}, failed=${failedCount})`
          );
        }
      } catch (error) {
        console.error(
          `[sync-worker] cms ${new Date().toISOString()} ${(error && error.message) || error}`
        );
      }
    }

    const nowAfterRun = Date.now();
    const nextBookingDelay = Math.max(
      1000,
      bookingIntervalMs - (nowAfterRun - lastBookingSyncAt)
    );
    const nextHybridDelay = settings.hybridEnabled
      ? Math.max(1000, hybridIntervalMs - (nowAfterRun - lastHybridSyncAt))
      : nextBookingDelay;
    const nextCmsDelay = settings.cmsEnabled
      ? Math.max(
          1000,
          cmsIntervalMs -
            (nowAfterRun -
              Math.max(
                lastCmsSyncAt,
                settings.cmsLastSyncedAt ? Date.parse(settings.cmsLastSyncedAt) || 0 : 0
              ))
        )
      : nextBookingDelay;

    await sleep(Math.min(nextBookingDelay, nextHybridDelay, nextCmsDelay));
  }
};

run().catch((error) => {
  console.error('[sync-worker] fatal:', error);
  process.exit(1);
});
