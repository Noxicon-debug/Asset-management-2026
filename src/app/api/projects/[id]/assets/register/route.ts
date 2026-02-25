import { basename } from 'path';
import { stat } from 'fs/promises';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { projectActivity, projectAssets, projects } from '@/db/schema';
import {
  isProjectAssetType,
  isProjectStageKey,
} from '@/lib/project-types';
import { getProjectSettings } from '@/lib/projects';
import { resolveWithinNasRoot } from '@/lib/nas-storage';
import { requireAuthUser } from '@/lib/route-auth';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const { id } = await params;
    const projectId = Number(id);
    if (!Number.isInteger(projectId)) {
      return NextResponse.json({ error: 'Invalid project id' }, { status: 400 });
    }

    const [project] = await db
      .select({
        id: projects.id,
      })
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const body = await request.json();
    const stageKey = body?.stageKey;
    const assetType = body?.assetType;
    const nasRelativePath =
      typeof body?.nasRelativePath === 'string' ? body.nasRelativePath.trim() : '';
    const mimeType =
      typeof body?.mimeType === 'string' ? body.mimeType.trim() || null : null;
    const checksum =
      typeof body?.checksum === 'string' ? body.checksum.trim() || null : null;
    const versionTag =
      typeof body?.versionTag === 'string' ? body.versionTag.trim() || null : null;
    const isDeliveryAsset = !!body?.isDeliveryAsset;

    if (!isProjectStageKey(stageKey)) {
      return NextResponse.json({ error: 'Invalid stageKey' }, { status: 400 });
    }
    if (!isProjectAssetType(assetType)) {
      return NextResponse.json({ error: 'Invalid assetType' }, { status: 400 });
    }
    if (!nasRelativePath) {
      return NextResponse.json({ error: 'nasRelativePath is required' }, { status: 400 });
    }

    const settings = await getProjectSettings();
    const { absolutePath, safeRelative } = resolveWithinNasRoot(
      settings.nasRootPath,
      nasRelativePath
    );
    const fileStats = await stat(absolutePath);
    if (!fileStats.isFile()) {
      return NextResponse.json({ error: 'Path does not point to a file' }, { status: 400 });
    }

    const [asset] = await db
      .insert(projectAssets)
      .values({
        projectId,
        stageKey,
        assetType,
        storageMode: 'nas_path',
        nasRelativePath: safeRelative,
        fileName: basename(safeRelative),
        mimeType,
        sizeBytes: Number(fileStats.size || 0),
        checksum,
        versionTag,
        isDeliveryAsset,
        uploadedBy: authCheck.currentUser.id,
      })
      .returning();

    await db.insert(projectActivity).values({
      projectId,
      actorUserId: authCheck.currentUser.id,
      eventType: 'project.asset_registered',
      message: `Registered NAS asset: ${asset.fileName}`,
      payload: JSON.stringify({
        assetId: asset.id,
        path: safeRelative,
      }),
    });

    return NextResponse.json(asset, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to register NAS asset' },
      { status: 500 }
    );
  }
}
