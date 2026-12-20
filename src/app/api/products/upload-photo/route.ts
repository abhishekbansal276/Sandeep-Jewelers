// Server-side API Route to upload optional Product Photos privately to Google Drive
import { NextResponse } from 'next/server';
import { authorizeBillArchiveRequest } from '@/lib/server-bill-auth';

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BASE64_BYTES = 6 * 1024 * 1024; // ~4.4MB binary upper guard

interface UploadPhotoRequestBody {
  fileName?: string;
  mimeType?: string;
  imageBase64?: string;
  productCode?: string;
  filePrefix?: string;
}

function extensionForMime(mimeType: string): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

export async function POST(request: Request) {
  try {
    const authResult = await authorizeBillArchiveRequest(request);
    if (authResult.error) return authResult.error;
    const { uid, webhookUrl, sharedSecret, folderId } = authResult.context;

    const body = (await request.json()) as UploadPhotoRequestBody;
    const rawFileName = (body.fileName || '').trim();
    const mimeType = (body.mimeType || '').trim().toLowerCase();
    const imageBase64 = (body.imageBase64 || '').trim();
    const rawCode = (body.productCode || '').trim();
    const rawPrefix = (body.filePrefix || 'PRODUCT').trim().toUpperCase();

    if (!rawFileName || !imageBase64) {
      return NextResponse.json(
        { ok: false, error: 'Missing fileName or imageBase64' },
        { status: 400 }
      );
    }

    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        { ok: false, error: 'Only JPEG, PNG, and WebP images are supported' },
        { status: 400 }
      );
    }

    if (imageBase64.length > MAX_IMAGE_BASE64_BYTES) {
      return NextResponse.json(
        { ok: false, error: 'Product image exceeds upload size limit' },
        { status: 413 }
      );
    }

    const ext = extensionForMime(mimeType);
    const safePrefix = rawPrefix.replace(/[^A-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'PRODUCT';
    const safeCode = rawCode.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    const strippedBase = rawFileName
      .replace(/\.[^.]+$/, '')
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    const prefix = safeCode ? `${safePrefix}-${safeCode}` : safePrefix;
    const safeFileName = `${prefix}-${Date.now()}-${strippedBase || 'photo'}.${ext}`;

    const upstreamRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upload',
        secret: sharedSecret,
        folderId,
        fileName: safeFileName,
        mimeType,
        dataBase64: imageBase64,
        uploadedBy: uid,
      }),
      redirect: 'follow',
      cache: 'no-store',
    });

    const responseText = await upstreamRes.text();
    let parsed: { ok?: boolean; fileId?: string; fileName?: string; error?: string } | null = null;
    try {
      parsed = JSON.parse(responseText) as {
        ok?: boolean;
        fileId?: string;
        fileName?: string;
        error?: string;
      };
    } catch {
      parsed = null;
    }

    if (!upstreamRes.ok || !parsed?.ok || !parsed.fileId) {
      return NextResponse.json(
        { ok: false, error: 'Storage service could not save image' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      fileId: parsed.fileId,
      fileName: parsed.fileName || safeFileName,
      mimeType,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Failed to upload product photo' },
      { status: 500 }
    );
  }
}
