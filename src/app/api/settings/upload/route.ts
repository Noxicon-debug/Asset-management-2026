import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminUser } from '@/lib/route-auth';

export const runtime = 'nodejs';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

const ALLOWED_TARGETS = new Set(['logo', 'background', 'favicon', 'generic']);

export async function POST(request: NextRequest) {
  try {
    const adminCheck = await requireAdminUser(request);
    if (!adminCheck.ok) return adminCheck.response;

    const form = await request.formData();
    const file = form.get('file');
    const targetRaw = form.get('target');
    const target =
      typeof targetRaw === 'string' && ALLOWED_TARGETS.has(targetRaw)
        ? targetRaw
        : 'generic';

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'Missing file payload' },
        { status: 400 }
      );
    }

    if (!(file.type in MIME_TO_EXTENSION)) {
      return NextResponse.json(
        { error: 'Unsupported file type. Allowed: PNG, JPG, WEBP, SVG' },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'File too large (max 5 MB)' },
        { status: 400 }
      );
    }

    const extension = MIME_TO_EXTENSION[file.type] || 'bin';
    const filename = `${target}-${Date.now()}-${randomUUID()}.${extension}`;
    const uploadsDirectory = path.join(process.cwd(), 'public', 'uploads');
    const outputPath = path.join(uploadsDirectory, filename);

    await mkdir(uploadsDirectory, { recursive: true });
    await writeFile(outputPath, Buffer.from(await file.arrayBuffer()));

    return NextResponse.json(
      { url: `/uploads/${filename}` },
      { status: 200 }
    );
  } catch (error) {
    console.error('POST /api/settings/upload error:', error);
    return NextResponse.json(
      { error: 'Failed to upload asset' },
      { status: 500 }
    );
  }
}
