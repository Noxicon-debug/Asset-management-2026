import { NextRequest, NextResponse } from 'next/server';
import {
  parseCmsScopesFromWebhook,
  syncCmsScopes,
  verifyCmsWebhookSignature,
} from '@/lib/cms';

const getSignatureHeader = (request: NextRequest) =>
  request.headers.get('x-cms-signature') ||
  request.headers.get('x-signature') ||
  request.headers.get('x-hub-signature-256');

export async function POST(request: NextRequest) {
  try {
    const bodyText = await request.text();
    const signatureHeader = getSignatureHeader(request);

    const verification = await verifyCmsWebhookSignature({ bodyText, signatureHeader });
    if (!verification.ok) {
      return NextResponse.json(
        { error: 'Invalid webhook signature', code: verification.error },
        { status: 401 }
      );
    }

    const body = bodyText ? JSON.parse(bodyText) : {};
    const scopes = parseCmsScopesFromWebhook(body);
    const result = await syncCmsScopes(scopes);

    return NextResponse.json(
      {
        accepted: true,
        scopes,
        synced: result.synced,
        failed: result.failed,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('POST /api/cms/webhook error:', error);
    return NextResponse.json({ error: 'Failed to process CMS webhook' }, { status: 500 });
  }
}
