import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import {
  detectImageMimeFromBuffer,
  getImageExtension,
  supportedImageMimes,
} from '@/lib/image-upload';
import { requireAuthUser } from '@/lib/route-auth';

export const runtime = 'nodejs';

const MAX_FILE_SIZE = 8 * 1024 * 1024; // 8 MB

export async function POST(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const form = await request.formData();
    const file = form.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'file is required' }, { status: 400 });
    }
    if (!supportedImageMimes.includes(file.type as (typeof supportedImageMimes)[number])) {
      return NextResponse.json(
        { error: 'Unsupported file type. Allowed: PNG, JPG, WEBP, GIF' },
        { status: 400 }
      );
    }
    if (file.size <= 0) {
      return NextResponse.json({ error: 'Uploaded file is empty' }, { status: 400 });
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: `File too large (max ${Math.round(MAX_FILE_SIZE / (1024 * 1024))} MB)` },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detectedMime = detectImageMimeFromBuffer(buffer);
    if (!detectedMime) {
      return NextResponse.json({ error: 'Invalid image file signature' }, { status: 400 });
    }
    if (file.type && file.type !== detectedMime) {
      return NextResponse.json(
        { error: 'File MIME type does not match image content' },
        { status: 400 }
      );
    }

    const extension = getImageExtension(detectedMime);
    const filename = `inventory-${Date.now()}-${randomUUID()}.${extension}`;
    const uploadsDirectory = path.join(process.cwd(), 'public', 'uploads');
    const outputPath = path.join(uploadsDirectory, filename);

    await mkdir(uploadsDirectory, { recursive: true });
    await writeFile(outputPath, buffer);

    return NextResponse.json({ url: `/uploads/${filename}` }, { status: 200 });
  } catch (error) {
    console.error('POST /api/inventory/upload error:', error);
    return NextResponse.json({ error: 'Failed to upload inventory image' }, { status: 500 });
  }
}
