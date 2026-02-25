const targetBaseUrl = process.env.SYNC_WORKER_TARGET_URL || 'http://web:3000';
const workerKey = process.env.SYNC_WORKER_KEY || '';
const minIntervalSeconds = 10;
const defaultIntervalSeconds = 60;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const loadIntervalFromSettings = async () => {
  try {
    const response = await fetch(`${targetBaseUrl}/api/settings`);
    if (!response.ok) return defaultIntervalSeconds;
    const body = await response.json();
    const interval = Number(body?.bookingSyncIntervalSeconds || defaultIntervalSeconds);
    return Math.max(minIntervalSeconds, Math.round(interval));
  } catch {
    return defaultIntervalSeconds;
  }
};

const triggerSync = async () => {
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

const run = async () => {
  console.log(`[sync-worker] Starting. Target: ${targetBaseUrl}`);
  if (!workerKey) {
    console.warn('[sync-worker] SYNC_WORKER_KEY is not set. Worker calls may be rejected.');
  }

  while (true) {
    const intervalSeconds = await loadIntervalFromSettings();
    try {
      const result = await triggerSync();
      const providers =
        Array.isArray(result?.syncedProviders) && result.syncedProviders.length > 0
          ? result.syncedProviders.join(', ')
          : 'none';
      console.log(
        `[sync-worker] Synced providers: ${providers} at ${new Date().toISOString()}`
      );
    } catch (error) {
      console.error(
        `[sync-worker] ${new Date().toISOString()} ${(error && error.message) || error}`
      );
    }

    await sleep(intervalSeconds * 1000);
  }
};

run().catch((error) => {
  console.error('[sync-worker] fatal:', error);
  process.exit(1);
});
