import { NextRequest, NextResponse } from 'next/server';
import {
  buildGoogleConnectUrl,
  createOAuthState,
  getStateCookieName,
} from '@/lib/integration-oauth';
import { requireAdminUser } from '@/lib/route-auth';

export async function GET(request: NextRequest) {
  const adminCheck = await requireAdminUser(request);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    const state = createOAuthState();
    const location = buildGoogleConnectUrl(request, state);
    const response = NextResponse.redirect(location);
    response.cookies.set(getStateCookieName('google'), state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 10 * 60,
    });
    return response;
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to start Google OAuth flow' },
      { status: 400 }
    );
  }
}
