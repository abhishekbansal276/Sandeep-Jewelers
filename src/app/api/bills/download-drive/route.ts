// Server-side API Route to download a stored Bill PDF privately from Drive folder
import { NextResponse } from 'next/server';
import { authorizeBillArchiveRequest } from '@/lib/server-bill-auth';

interface DownloadRequestBody {
  fileId?: string;
  fileName?: string;
  billNumber?: string;
}

interface DriveDownloadResponse {
  ok?: boolean;
  fileId?: string;
  fileName?: string;
  mimeType?: string;
  dataBase64?: string;
  error?: string;
}

async function callDownloadWebhook(
  webhookUrl: string,
  sharedSecret: string,
  folderId: string,
  fileId: string,
  fileName: string
): Promise<{ ok: boolean; parsed: DriveDownloadResponse | null }> {
  const upstreamRes = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'download',
      secret: sharedSecret,
      folderId,
      fileId,
      fileName,
    }),
    redirect: 'follow',
    cache: 'no-store',
  });

  const responseText = await upstreamRes.text();
  let parsed: DriveDownloadResponse | null = null;
  try {
    parsed = JSON.parse(responseText) as DriveDownloadResponse;
  } catch {
    parsed = null;
  }

  return { ok: upstreamRes.ok, parsed };
}

export async function POST(request: Request) {
  try {
    const authResult = await authorizeBillArchiveRequest(request);
    if (authResult.error) return authResult.error;
    const { webhookUrl, sharedSecret, folderId } = authResult.context;

    const body = (await request.json()) as DownloadRequestBody;
    const fileId = (body.fileId || '').trim();
    const rawFileName = (body.fileName || '').trim();
    const rawBillNumber = (body.billNumber || '').trim();

    if (!fileId && !rawFileName && !rawBillNumber) {
      return NextResponse.json({ ok: false, error: 'Missing fileId or fileName' }, { status: 400 });
    }

    const sanitizedName = rawFileName ? rawFileName.replace(/[^A-Za-z0-9._-]+/g, '-') : '';
    let attempt = await callDownloadWebhook(webhookUrl, sharedSecret, folderId, fileId, sanitizedName);

    // Fallback to alternate prefix filenames if exact name was not found and billNumber was provided
    if (
      (!attempt.ok || !attempt.parsed?.ok || !attempt.parsed.dataBase64) &&
      attempt.parsed?.error?.toLowerCase().includes('not found') &&
      rawBillNumber
    ) {
      const safeBill = rawBillNumber.replace(/[^A-Za-z0-9._-]+/g, '-');
      const candidates = [`GST-Invoice-${safeBill}.pdf`, `Rough-Estimate-${safeBill}.pdf`].filter(
        (name) => name !== sanitizedName
      );
      for (const candidateName of candidates) {
        const retry = await callDownloadWebhook(webhookUrl, sharedSecret, folderId, '', candidateName);
        if (retry.ok && retry.parsed?.ok && retry.parsed.dataBase64) {
          attempt = retry;
          break;
        }
      }
    }

    const parsed = attempt.parsed;
    if (!attempt.ok || !parsed?.ok || !parsed.dataBase64) {
      const errText = parsed?.error || 'Bill PDF not found in archive';
      const isNotFound = errText.toLowerCase().includes('not found');
      const userMessage =
        errText === 'Missing file data'
          ? 'Download service is out of date — restart dev server / redeploy to pick up updated webhook URL'
          : errText;
      return NextResponse.json(
        { ok: false, error: userMessage },
        { status: isNotFound ? 404 : 502 }
      );
    }

    const pdfBytes = Buffer.from(parsed.dataBase64, 'base64');
    const finalName = (parsed.fileName || sanitizedName || 'bill.pdf').replace(/[^A-Za-z0-9._-]+/g, '-');

    return new Response(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': parsed.mimeType || 'application/pdf',
        'Content-Disposition': `attachment; filename="${finalName}"`,
        'X-Archive-File-Name': finalName,
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: 'Failed to download bill PDF from archive' }, { status: 500 });
  }
}
