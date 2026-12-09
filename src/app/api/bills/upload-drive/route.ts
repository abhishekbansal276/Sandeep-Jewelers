// Server-side API Route to verify caller & forward generated Bill PDFs privately
import { NextResponse } from 'next/server';
import { authorizeBillArchiveRequest } from '@/lib/server-bill-auth';

const MAX_BASE64_BYTES = 14 * 1024 * 1024; // ~10MB binary PDF limit

interface UploadRequestBody {
  fileName?: string;
  pdfBase64?: string;
  billNumber?: string;
  customerName?: string;
}

export async function POST(request: Request) {
  try {
    const authResult = await authorizeBillArchiveRequest(request);
    if (authResult.error) return authResult.error;
    const { uid, webhookUrl, sharedSecret, folderId } = authResult.context;

    const body = (await request.json()) as UploadRequestBody;
    const rawFileName = (body.fileName || '').trim();
    const pdfBase64 = (body.pdfBase64 || '').trim();

    if (!rawFileName || !pdfBase64) {
      return NextResponse.json({ ok: false, error: 'Missing fileName or pdfBase64' }, { status: 400 });
    }
    if (pdfBase64.length > MAX_BASE64_BYTES) {
      return NextResponse.json({ ok: false, error: 'PDF exceeds size limit' }, { status: 413 });
    }

    const sanitizedBase = rawFileName.replace(/[^A-Za-z0-9._-]+/g, '-');
    const safeFileName = sanitizedBase.toLowerCase().endsWith('.pdf')
      ? sanitizedBase
      : `${sanitizedBase}.pdf`;

    const upstreamRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upload',
        secret: sharedSecret,
        folderId,
        fileName: safeFileName,
        mimeType: 'application/pdf',
        dataBase64: pdfBase64,
        billNumber: body.billNumber || '',
        customerName: body.customerName || '',
        uploadedBy: uid,
      }),
      redirect: 'follow',
      cache: 'no-store',
    });

    const responseText = await upstreamRes.text();
    let parsed: { ok?: boolean; fileId?: string; fileName?: string; error?: string } | null = null;
    try {
      parsed = JSON.parse(responseText) as { ok?: boolean; fileId?: string; fileName?: string; error?: string };
    } catch {
      parsed = null;
    }

    if (!upstreamRes.ok || !parsed?.ok) {
      return NextResponse.json(
        { ok: false, error: parsed?.error || 'Upload service rejected request' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      fileId: parsed.fileId || '',
      fileName: parsed.fileName || safeFileName,
    });
  } catch {
    return NextResponse.json({ ok: false, error: 'Failed to upload bill PDF' }, { status: 500 });
  }
}
