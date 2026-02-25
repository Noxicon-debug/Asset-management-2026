import { NextRequest, NextResponse } from 'next/server';
import { getHybridCloudFile } from '@/lib/hybrid-sync';
import { verifyHybridRequest } from '@/lib/hybrid-sync-auth';

export const runtime = 'nodejs';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
  try {
    const verification = await verifyHybridRequest({
      method: request.method,
      pathWithQuery: `${request.nextUrl.pathname}${request.nextUrl.search}`,
      headers: request.headers,
      bodyText: '',
    });

    if (!verification.ok) {
      return NextResponse.json({ error: verification.error }, { status: 401 });
    }

    const { fileId } = await context.params;
    const id = Number(fileId);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: 'Invalid file id' }, { status: 400 });
    }

    const fileRow = await getHybridCloudFile(id);
    if (!fileRow || !fileRow.fileData) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 });
    }

    return NextResponse.json(
      {
        id: fileRow.id,
        sourceNodeId: fileRow.sourceNodeId,
        assetSyncUuid: fileRow.assetSyncUuid,
        mimeType: fileRow.fileMimeType,
        sizeBytes: fileRow.fileSizeBytes,
        dataBase64: fileRow.fileData,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('GET /api/hybrid-sync/cloud/files/:fileId error:', error);
    return NextResponse.json({ error: 'Failed to load file' }, { status: 500 });
  }
}
