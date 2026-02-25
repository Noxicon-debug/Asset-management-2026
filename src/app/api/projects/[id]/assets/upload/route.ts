import { randomUUID } from 'crypto';
import { extname } from 'path';
import { writeFile } from 'fs/promises';
import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { projectActivity, projectAssets, projects } from '@/db/schema';
import {
  isProjectAssetType,
  isProjectStageKey,
} from '@/lib/project-types';
import {
  ensureProjectNasTree,
  getNasFolderForAssetType,
  resolveWithinNasRoot,
} from '@/lib/nas-storage';
import { getProjectSettings } from '@/lib/projects';
import { requireAuthUser } from '@/lib/route-auth';

export const runtime = 'nodejs';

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
        projectCode: projects.projectCode,
        createdAt: projects.createdAt,
      })
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const settings = await getProjectSettings();
    if (!settings.allowSmallFileUploads) {
      return NextResponse.json(
        { error: 'Small file uploads are disabled by admin settings' },
        { status: 400 }
      );
    }

    const form = await request.formData();
    const file = form.get('file');
    const stageKey = form.get('stageKey');
    const assetType = form.get('assetType');
    const isDeliveryAsset = form.get('isDeliveryAsset') === 'true';
    const versionTagRaw = form.get('versionTag');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'file is required' }, { status: 400 });
    }
    if (!isProjectStageKey(stageKey)) {
      return NextResponse.json({ error: 'Invalid stageKey' }, { status: 400 });
    }
    if (!isProjectAssetType(assetType)) {
      return NextResponse.json({ error: 'Invalid assetType' }, { status: 400 });
    }
    if (!(assetType === 'doc' || assetType === 'preview')) {
      return NextResponse.json(
        { error: 'Only doc and preview uploads are allowed for direct upload' },
        { status: 400 }
      );
    }

    const maxBytes = settings.smallUploadMaxMb * 1024 * 1024;
    if (file.size > maxBytes) {
      return NextResponse.json(
        { error: `File exceeds maximum upload size of ${settings.smallUploadMaxMb} MB` },
        { status: 400 }
      );
    }

    const tree = await ensureProjectNasTree({
      rootPath: settings.nasRootPath,
      projectCode: project.projectCode,
      createdAt: project.createdAt,
    });

    const folder = getNasFolderForAssetType(assetType);
    const extension = extname(file.name || '').slice(0, 12) || '';
    const safeFilename = `${Date.now()}-${randomUUID()}${extension}`;
    const relativePath = `${tree.baseRelative}/${folder}/${safeFilename}`;
    const { absolutePath, safeRelative } = resolveWithinNasRoot(
      settings.nasRootPath,
      relativePath
    );

    await writeFile(absolutePath, Buffer.from(await file.arrayBuffer()));

    const [asset] = await db
      .insert(projectAssets)
      .values({
        projectId,
        stageKey,
        assetType,
        storageMode: 'uploaded',
        nasRelativePath: safeRelative,
        fileName: file.name || safeFilename,
        mimeType: file.type || null,
        sizeBytes: file.size,
        versionTag:
          typeof versionTagRaw === 'string' && versionTagRaw.trim()
            ? versionTagRaw.trim()
            : null,
        isDeliveryAsset,
        uploadedBy: authCheck.currentUser.id,
      })
      .returning();

    await db.insert(projectActivity).values({
      projectId,
      actorUserId: authCheck.currentUser.id,
      eventType: 'project.asset_uploaded',
      message: `Uploaded ${assetType} file: ${asset.fileName}`,
      payload: JSON.stringify({
        assetId: asset.id,
        storageMode: 'uploaded',
      }),
    });

    return NextResponse.json(
      {
        ...asset,
        path: safeRelative,
      },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to upload project asset' },
      { status: 500 }
    );
  }
}
