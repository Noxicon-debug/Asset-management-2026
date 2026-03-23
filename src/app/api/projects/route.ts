import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import { bookings, customers, financeExpenses, projectAssets, projects } from '@/db/schema';
import {
  ProjectServiceType,
  isProjectServiceType,
  isProjectStatus,
} from '@/lib/project-types';
import {
  ensureProjectForBooking,
  hydrateProject,
  updateProjectStatusDirect,
} from '@/lib/projects';
import { requireAuthUser } from '@/lib/route-auth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const searchParams = request.nextUrl.searchParams;
    const status = searchParams.get('status');
    const serviceType = searchParams.get('serviceType');
    const search = searchParams.get('search')?.trim();
    const bookingId = Number(searchParams.get('bookingId'));

    const conditions = [];

    if (status && isProjectStatus(status)) {
      conditions.push(eq(projects.status, status));
    }
    if (serviceType && isProjectServiceType(serviceType)) {
      conditions.push(eq(projects.serviceType, serviceType));
    }
    if (Number.isInteger(bookingId)) {
      conditions.push(eq(projects.bookingId, bookingId));
    }
    if (search) {
      const value = `%${search}%`;
      conditions.push(
        or(
          ilike(projects.projectCode, value),
          ilike(projects.title, value),
          ilike(projects.description, value)
        )
      );
    }

    const rows =
      conditions.length > 0
        ? await db
            .select({
              project: projects,
              booking: bookings,
              customer: customers,
            })
            .from(projects)
            .leftJoin(bookings, eq(projects.bookingId, bookings.id))
            .leftJoin(customers, eq(projects.customerId, customers.id))
            .where(and(...conditions))
            .orderBy(desc(projects.updatedAt))
        : await db
            .select({
              project: projects,
              booking: bookings,
              customer: customers,
            })
            .from(projects)
            .leftJoin(bookings, eq(projects.bookingId, bookings.id))
            .leftJoin(customers, eq(projects.customerId, customers.id))
            .orderBy(desc(projects.updatedAt));

    const projectIds = rows.map((row) => row.project.id);
    const [assetRows, financeRows] = await Promise.all([
      projectIds.length === 0
        ? Promise.resolve([])
        : db
            .select({
              id: projectAssets.id,
              projectId: projectAssets.projectId,
              fileName: projectAssets.fileName,
              mimeType: projectAssets.mimeType,
              nasRelativePath: projectAssets.nasRelativePath,
              storageMode: projectAssets.storageMode,
              createdAt: projectAssets.createdAt,
            })
            .from(projectAssets)
            .where(inArray(projectAssets.projectId, projectIds))
            .orderBy(desc(projectAssets.createdAt)),
      projectIds.length === 0
        ? Promise.resolve([])
        : db
            .select({
              projectId: financeExpenses.projectId,
              expenseCount: sql<number>`count(*)`,
              totalExpenseCents: sql<number>`coalesce(sum(case when lower(${financeExpenses.status}) <> 'cancelled' then ${financeExpenses.amountCents} else 0 end), 0)`,
            })
            .from(financeExpenses)
            .where(inArray(financeExpenses.projectId, projectIds))
            .groupBy(financeExpenses.projectId),
    ]);

    const looksLikeImage = (asset: { fileName: string; mimeType: string | null }) => {
      if (asset.mimeType?.startsWith('image/')) return true;
      const normalized = asset.fileName.toLowerCase();
      return (
        normalized.endsWith('.png') ||
        normalized.endsWith('.jpg') ||
        normalized.endsWith('.jpeg') ||
        normalized.endsWith('.webp') ||
        normalized.endsWith('.gif') ||
        normalized.endsWith('.svg')
      );
    };

    const assetMap = new Map<number, typeof assetRows>();
    for (const asset of assetRows) {
      const existing = assetMap.get(asset.projectId) || [];
      existing.push(asset);
      assetMap.set(asset.projectId, existing);
    }

    const payload = rows.map((row) => {
      const projectAssetsForRow = assetMap.get(row.project.id) || [];
      const finance = financeRows.find((entry) => entry.projectId === row.project.id) || null;
      const previewAsset =
        projectAssetsForRow.find((asset) => looksLikeImage(asset)) ||
        projectAssetsForRow[0] ||
        null;

      return {
        ...row,
        gallery: {
          assetCount: projectAssetsForRow.length,
          previewAsset: previewAsset
            ? {
                id: previewAsset.id,
                fileName: previewAsset.fileName,
                mimeType: previewAsset.mimeType,
                nasRelativePath: previewAsset.nasRelativePath,
                storageMode: previewAsset.storageMode,
              }
            : null,
          primaryNasPath: previewAsset?.nasRelativePath || null,
        },
        finance: {
          expenseCount: Number(finance?.expenseCount || 0),
          totalExpenseCents: Number(finance?.totalExpenseCents || 0),
        },
      };
    });

    return NextResponse.json(payload);
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to load projects' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const authCheck = await requireAuthUser(request);
  if (!authCheck.ok) return authCheck.response;

  try {
    const body = await request.json();
    const bookingId = Number(body?.bookingId);
    const title = typeof body?.title === 'string' ? body.title : null;
    const serviceType = body?.serviceType;
    const requestedStatus = body?.status;

    if (!Number.isInteger(bookingId)) {
      return NextResponse.json({ error: 'bookingId is required' }, { status: 400 });
    }

    const explicitServiceType: ProjectServiceType | undefined = isProjectServiceType(serviceType)
      ? serviceType
      : undefined;

    const created = await ensureProjectForBooking({
      bookingId,
      actorUserId: authCheck.currentUser.id,
      explicitServiceType,
      titleOverride: title,
    });

    if (isProjectStatus(requestedStatus) && requestedStatus !== created.status) {
      await updateProjectStatusDirect({
        projectId: created.id,
        nextStatus: requestedStatus,
        actorUserId: authCheck.currentUser.id,
      });
    }

    const payload = await hydrateProject(created.id);
    return NextResponse.json(payload, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to create project' },
      { status: 500 }
    );
  }
}
