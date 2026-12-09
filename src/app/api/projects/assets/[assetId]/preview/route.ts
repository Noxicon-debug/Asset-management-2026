import { open } from 'fs/promises';
import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { projectAssets } from '@/db/schema';
import { resolveExistingNasPath } from '@/lib/nas-storage';
import { detectImageMimeFromBuffer } from '@/lib/image-upload';
import { getProjectSettings } from '@/lib/projects';
import { requireAuthUser } from '@/lib/route-auth';

const MAX_PREVIEW_BYTES = 20 * 1024 * 1024;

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
        nasRelativePath: projectAssets.nasRelativePath,
      })
      .from(projectAssets)
      .where(eq(projectAssets.id, parsedAssetId))
      .limit(1);

    if (!asset || !asset.nasRelativePath) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }

    const settings = await getProjectSettings();
    const { absolutePath } = await resolveExistingNasPath(settings.nasRootPath, asset.nasRelativePath);
    const file = await open(absolutePath, 'r');
    try {
      const stats = await file.stat();
      if (!stats.isFile() || stats.size > MAX_PREVIEW_BYTES) {
        return NextResponse.json({ error: 'Asset cannot be previewed' }, { status: 400 });
      }
      const buffer = Buffer.alloc(stats.size);
      const { bytesRead } = await file.read(buffer, 0, stats.size, 0);
      const contents = buffer.subarray(0, bytesRead);
      const mimeType = detectImageMimeFromBuffer(contents);
      if (!mimeType) {
        return NextResponse.json({ error: 'Asset is not a supported raster image' }, { status: 415 });
      }
      return new NextResponse(contents, {
        headers: {
          'Content-Type': mimeType,
          'Content-Security-Policy': "sandbox; default-src 'none'",
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
        },
      });
    } finally {
      await file.close();
    }
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to preview asset' },
      { status: 500 }
    );
  }
}
