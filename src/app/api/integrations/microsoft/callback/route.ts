import { NextRequest, NextResponse } from 'next/server';
import {
  completeOAuthCallback,
  getStateCookieName,
} from '@/lib/integration-oauth';
import { requireAdminUser } from '@/lib/route-auth';

const settingsRedirect = (request: NextRequest, status: string, error?: string) => {
  const url = new URL('/settings', request.nextUrl.origin);
  url.searchParams.set('integration', 'microsoft');
  url.searchParams.set('status', status);
  if (error) url.searchParams.set('error', error);
  return url.toString();
};

export async function GET(request: NextRequest) {
  const adminCheck = await requireAdminUser(request);
  if (!adminCheck.ok) return adminCheck.response;

  const stateQuery = request.nextUrl.searchParams.get('state');
  const code = request.nextUrl.searchParams.get('code');
  const oauthError = request.nextUrl.searchParams.get('error');

  if (oauthError) {
    return NextResponse.redirect(settingsRedirect(request, 'failed', oauthError));
  }

  const stateCookieName = getStateCookieName('microsoft');
  const stateCookie = request.cookies.get(stateCookieName)?.value;
  if (!stateCookie || !stateQuery || stateCookie !== stateQuery) {
    return NextResponse.redirect(settingsRedirect(request, 'failed', 'invalid_oauth_state'));
  }

  if (!code) {
    return NextResponse.redirect(settingsRedirect(request, 'failed', 'missing_code'));
  }

  try {
    await completeOAuthCallback({
      provider: 'microsoft',
      request,
      code,
      updatedBy: adminCheck.currentUser.id,
    });
    const response = NextResponse.redirect(settingsRedirect(request, 'connected'));
    response.cookies.set(stateCookieName, '', { maxAge: 0, path: '/' });
    return response;
  } catch (error) {
    console.error('Microsoft OAuth callback failed:', error);
    const response = NextResponse.redirect(
      settingsRedirect(request, 'failed', 'oauth_callback_failed')
    );
    response.cookies.set(stateCookieName, '', { maxAge: 0, path: '/' });
    return response;
  }
}
