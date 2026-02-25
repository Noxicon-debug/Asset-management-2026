import { unlink } from 'fs/promises';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { projectActivity, projectAssets } from '@/db/schema';
import { resolveWithinNasRoot } from '@/lib/nas-storage';
import { getProjectSettings } from '@/lib/projects';
import { requireAuthUser } from '@/lib/route-auth';

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; assetId: string }> }
) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const { id, assetId } = await params;
    const projectId = Number(id);
    const parsedAssetId = Number(assetId);
    if (!Number.isInteger(projectId) || !Number.isInteger(parsedAssetId)) {
      return NextResponse.json({ error: 'Invalid ids' }, { status: 400 });
    }

    const [asset] = await db
      .select()
      .from(projectAssets)
      .where(
        and(eq(projectAssets.id, parsedAssetId), eq(projectAssets.projectId, projectId))
      )
      .limit(1);
    if (!asset) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }

    await db
      .delete(projectAssets)
      .where(and(eq(projectAssets.id, parsedAssetId), eq(projectAssets.projectId, projectId)));

    if (asset.storageMode === 'uploaded' && asset.nasRelativePath) {
      try {
        const settings = await getProjectSettings();
        const { absolutePath } = resolveWithinNasRoot(
          settings.nasRootPath,
          asset.nasRelativePath
        );
        await unlink(absolutePath);
      } catch {
        // best effort only; metadata deletion succeeded
      }
    }

    await db.insert(projectActivity).values({
      projectId,
      actorUserId: authCheck.currentUser.id,
      eventType: 'project.asset_deleted',
      message: `Removed asset: ${asset.fileName}`,
      payload: JSON.stringify({ assetId: asset.id }),
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to delete asset' },
      { status: 500 }
    );
  }
}
