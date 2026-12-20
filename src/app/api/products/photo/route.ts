// Server-side API Route to fetch stored Product Photos privately from Google Drive
import { NextResponse } from 'next/server';
import { authorizeBillArchiveRequest } from '@/lib/server-bill-auth';

interface PhotoFetchBody {
  fileId?: string;
  fileName?: string;
}

interface DrivePhotoResponse {
  ok?: boolean;
  fileId?: string;
  fileName?: string;
  mimeType?: string;
  dataBase64?: string;
  error?: string;
}

export async function POST(request: Request) {
  try {
    const authResult = await authorizeBillArchiveRequest(request);
    if (authResult.error) return authResult.error;
    const { webhookUrl, sharedSecret, folderId } = authResult.context;

    const body = (await request.json()) as PhotoFetchBody;
    const fileId = (body.fileId || '').trim();
    const rawFileName = (body.fileName || '').trim();

    if (!fileId && !rawFileName) {
      return NextResponse.json(
        { ok: false, error: 'Missing fileId or fileName' },
        { status: 400 }
      );
    }

    const sanitizedName = rawFileName ? rawFileName.replace(/[^A-Za-z0-9._-]+/g, '-') : '';

    const upstreamRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'download',
        secret: sharedSecret,
        folderId,
        fileId,
        fileName: sanitizedName,
      }),
      redirect: 'follow',
      cache: 'no-store',
    });

    const responseText = await upstreamRes.text();
    let parsed: DrivePhotoResponse | null = null;
    try {
      parsed = JSON.parse(responseText) as DrivePhotoResponse;
    } catch {
      parsed = null;
    }

    if (!upstreamRes.ok || !parsed?.ok || !parsed.dataBase64) {
      const errText = (parsed?.error || '').toLowerCase();
      const isNotFound = errText.includes('not found');
      return NextResponse.json(
        { ok: false, error: isNotFound ? 'Product photo not found' : 'Unable to load product photo' },
        { status: isNotFound ? 404 : 502 }
      );
    }

    const imageBytes = Buffer.from(parsed.dataBase64, 'base64');
    const finalName = (parsed.fileName || sanitizedName || 'product-photo.jpg').replace(
      /[^A-Za-z0-9._-]+/g,
      '-'
    );

    return new Response(new Uint8Array(imageBytes), {
      status: 200,
      headers: {
        'Content-Type': parsed.mimeType || 'image/jpeg',
        'Content-Disposition': `inline; filename="${finalName}"`,
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Failed to load product photo' },
      { status: 500 }
    );
  }
}
