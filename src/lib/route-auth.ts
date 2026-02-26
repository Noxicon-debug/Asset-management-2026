import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { appSettings, user } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';

export type AuthenticatedUser = {
  id: string;
  name: string;
  email: string;
  role: string;
};

const SETTINGS_ID = 1;
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const BEARER_PREFIX = 'bearer ';

const isWorkerBypass = (request: NextRequest) => {
  const workerKey = request.headers.get('x-sync-worker-key');
  return (
    !!workerKey &&
    !!process.env.SYNC_WORKER_KEY &&
    workerKey === process.env.SYNC_WORKER_KEY
  );
};

const loadOperationalFlags = async () => {
  const [settings] = await db
    .select({
      readOnlyMode: appSettings.readOnlyMode,
      maintenanceMode: appSettings.maintenanceMode,
    })
    .from(appSettings)
    .where(eq(appSettings.id, SETTINGS_ID))
    .limit(1);

  return {
    readOnlyMode: !!settings?.readOnlyMode,
    maintenanceMode: !!settings?.maintenanceMode,
  };
};

const isBearerAuthRequest = (request: NextRequest) => {
  const authorization = request.headers.get('authorization');
  return !!authorization && authorization.toLowerCase().startsWith(BEARER_PREFIX);
};

const isSameOriginRequest = (request: NextRequest) => {
  const expectedOrigin = new URL(request.url).origin;
  const originHeader = request.headers.get('origin');
  if (originHeader) {
    try {
      return new URL(originHeader).origin === expectedOrigin;
    } catch {
      return false;
    }
  }

  const refererHeader = request.headers.get('referer');
  if (refererHeader) {
    try {
      return new URL(refererHeader).origin === expectedOrigin;
    } catch {
      return false;
    }
  }

  return false;
};

const requiresCsrfCheck = (request: NextRequest) => {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) return false;
  if (isWorkerBypass(request) || isBearerAuthRequest(request)) return false;
  return !!request.headers.get('cookie');
};

const writeBlockedResponse = (flags: { readOnlyMode: boolean; maintenanceMode: boolean }) =>
  NextResponse.json(
    {
      error: flags.readOnlyMode
        ? 'System is in read-only mode'
        : 'System is in maintenance mode',
      code: 'WRITE_BLOCKED',
    },
    { status: 503 }
  );

export const enforceGlobalWriteMode = async (
  request: NextRequest
): Promise<{ ok: true } | { ok: false; response: NextResponse }> => {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) {
    return { ok: true };
  }

  if (isWorkerBypass(request)) {
    return { ok: true };
  }

  const flags = await loadOperationalFlags();
  if (!flags.readOnlyMode && !flags.maintenanceMode) {
    return { ok: true };
  }

  return {
    ok: false,
    response: writeBlockedResponse(flags),
  };
};

export const requireAuthUser = async (
  request: NextRequest
): Promise<
  | { ok: true; currentUser: AuthenticatedUser }
  | { ok: false; response: NextResponse }
> => {
  if (requiresCsrfCheck(request) && !isSameOriginRequest(request)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid request origin', code: 'CSRF_BLOCKED' },
        { status: 403 }
      ),
    };
  }

  const sessionUser = await getCurrentUser(request);
  if (!sessionUser) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Authentication required', code: 'AUTH_REQUIRED' },
        { status: 401 }
      ),
    };
  }

  const [currentUser] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    })
    .from(user)
    .where(eq(user.id, sessionUser.id))
    .limit(1);

  if (!currentUser) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'User not found' }, { status: 404 }),
    };
  }

  if (MUTATING_METHODS.has(request.method.toUpperCase()) && !isWorkerBypass(request)) {
    const flags = await loadOperationalFlags();
    if ((flags.readOnlyMode || flags.maintenanceMode) && currentUser.role !== 'admin') {
      return {
        ok: false,
        response: writeBlockedResponse(flags),
      };
    }
  }

  return { ok: true, currentUser };
};

export const requireAdminUser = async (
  request: NextRequest
): Promise<
  | { ok: true; currentUser: AuthenticatedUser }
  | { ok: false; response: NextResponse }
> => {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck;

  if (authCheck.currentUser.role !== 'admin') {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Admin access required', code: 'FORBIDDEN' },
        { status: 403 }
      ),
    };
  }

  return authCheck;
};
