import { NextRequest, NextResponse } from 'next/server';
import {
  CMS_SCOPES,
  clearCmsSyncError,
  hasCmsWorkerAccess,
  syncCmsScopes,
  type CmsScope,
} from '@/lib/cms';
import { requireAdminUser } from '@/lib/route-auth';

const parseScopes = (value: unknown): CmsScope[] => {
  if (!Array.isArray(value)) return [...CMS_SCOPES];
  const scopes = value.filter(
    (scope): scope is CmsScope => typeof scope === 'string' && CMS_SCOPES.includes(scope as CmsScope)
  );
  return scopes.length > 0 ? Array.from(new Set(scopes)) : [...CMS_SCOPES];
};

export async function POST(request: NextRequest) {
  try {
    if (!hasCmsWorkerAccess(request.headers)) {
      const adminCheck = await requireAdminUser(request);
      if (!adminCheck.ok) return adminCheck.response;
    }

    const body = await request.json().catch(() => ({}));
    const scopes = parseScopes((body as Record<string, unknown>)?.scopes);

    const result = await syncCmsScopes(scopes);
    if (result.failed.length === 0) {
      await clearCmsSyncError();
    }

    return NextResponse.json(
      {
        scopes,
        synced: result.synced,
        failed: result.failed,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('POST /api/cms/sync error:', error);
    return NextResponse.json({ error: 'Failed to sync CMS content' }, { status: 500 });
  }
}
