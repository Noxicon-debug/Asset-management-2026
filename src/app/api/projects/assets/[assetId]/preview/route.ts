import { readFile } from 'fs/promises';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { projectAssets } from '@/db/schema';
import { resolveWithinNasRoot } from '@/lib/nas-storage';
import { getProjectSettings } from '@/lib/projects';
import { requireAuthUser } from '@/lib/route-auth';

const MAX_PREVIEW_BYTES = 20 * 1024 * 1024;

const inferContentType = (fileName: string) => {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.bmp') return 'image/bmp';
  return 'application/octet-stream';
};

export const runtime = 'nodejs';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ assetId: string }> }
) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const { assetId } = await params;
    const parsedAssetId = Number(assetId);
    if (!Number.isInteger(parsedAssetId)) {
      return NextResponse.json({ error: 'Invalid asset id' }, { status: 400 });
    }

    const [asset] = await db
      .select({
        id: projectAssets.id,
        fileName: projectAssets.fileName,
        mimeType: projectAssets.mimeType,
        sizeBytes: projectAssets.sizeBytes,
        nasRelativePath: projectAssets.nasRelativePath,
      })
      .from(projectAssets)
      .where(eq(projectAssets.id, parsedAssetId))
      .limit(1);

    if (!asset || !asset.nasRelativePath) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }

    const mimeType = asset.mimeType || inferContentType(asset.fileName);
    if (!mimeType.startsWith('image/')) {
      return NextResponse.json({ error: 'Asset is not previewable as image' }, { status: 400 });
    }

    if (asset.sizeBytes && asset.sizeBytes > MAX_PREVIEW_BYTES) {
      return NextResponse.json({ error: 'Asset is too large for preview' }, { status: 400 });
    }

    const settings = await getProjectSettings();
    const { absolutePath } = resolveWithinNasRoot(settings.nasRootPath, asset.nasRelativePath);
    const file = await readFile(absolutePath);

    return new NextResponse(file, {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Cache-Control': 'private, max-age=60',
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to preview asset' },
      { status: 500 }
    );
  }
}
