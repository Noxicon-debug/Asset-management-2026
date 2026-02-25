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
      };
    }
    const body = await response.json();
    const bookingInterval = Number(body?.bookingSyncIntervalSeconds || defaultIntervalSeconds);
    const hybridInterval = Number(body?.hybridSyncIntervalSeconds || defaultIntervalSeconds);
    return {
      bookingIntervalSeconds: Math.max(minIntervalSeconds, Math.round(bookingInterval)),
      hybridIntervalSeconds: Math.max(minIntervalSeconds, Math.round(hybridInterval)),
      hybridEnabled: !!body?.hybridSyncEnabled,
    };
  } catch {
    return {
      bookingIntervalSeconds: defaultIntervalSeconds,
      hybridIntervalSeconds: defaultIntervalSeconds,
      hybridEnabled: false,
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

const run = async () => {
  console.log(`[sync-worker] Starting. Target: ${targetBaseUrl}`);
  if (!workerKey) {
    console.warn('[sync-worker] SYNC_WORKER_KEY is not set. Worker calls may be rejected.');
  }

  let lastBookingSyncAt = 0;
  let lastHybridSyncAt = 0;

  while (true) {
    const settings = await loadIntervalsFromSettings();
    const now = Date.now();

    const bookingIntervalMs = settings.bookingIntervalSeconds * 1000;
    const hybridIntervalMs = settings.hybridIntervalSeconds * 1000;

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

    const nowAfterRun = Date.now();
    const nextBookingDelay = Math.max(
      1000,
      bookingIntervalMs - (nowAfterRun - lastBookingSyncAt)
    );
    const nextHybridDelay = settings.hybridEnabled
      ? Math.max(1000, hybridIntervalMs - (nowAfterRun - lastHybridSyncAt))
      : nextBookingDelay;

    await sleep(Math.min(nextBookingDelay, nextHybridDelay));
  }
};

run().catch((error) => {
  console.error('[sync-worker] fatal:', error);
  process.exit(1);
});
