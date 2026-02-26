import { NextRequest, NextResponse } from 'next/server';
import { CMS_SCOPES, type CmsScope, resolveCmsPublicScope } from '@/lib/cms';

const parseScope = (value: string | null): CmsScope => {
  if (value && CMS_SCOPES.includes(value as CmsScope)) {
    return value as CmsScope;
  }
  return 'home';
};

export async function GET(request: NextRequest) {
  try {
    const scope = parseScope(request.nextUrl.searchParams.get('scope'));
    const content = await resolveCmsPublicScope(scope);
    return NextResponse.json({ scope, content: content || null }, { status: 200 });
  } catch (error) {
    console.error('GET /api/cms/public error:', error);
    return NextResponse.json({ error: 'Failed to load CMS content' }, { status: 500 });
  }
}
