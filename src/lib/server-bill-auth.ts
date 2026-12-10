// Shared server-side verification and env lookup for Bill archive API routes
import { NextResponse } from 'next/server';

export interface AuthorizedBillContext {
  uid: string;
  webhookUrl: string;
  sharedSecret: string;
  folderId: string;
}

async function verifyFirebaseUserToken(idToken: string): Promise<string | null> {
  const hasAdminCreds =
    Boolean(process.env.FIREBASE_ADMIN_PRIVATE_KEY) &&
    !process.env.FIREBASE_ADMIN_PRIVATE_KEY!.includes('YOUR_PRIVATE_KEY') &&
    Boolean(process.env.FIREBASE_ADMIN_CLIENT_EMAIL) &&
    Boolean(process.env.FIREBASE_ADMIN_PROJECT_ID);

  if (hasAdminCreds) {
    try {
      const { adminAuth } = await import('@/lib/firebase-admin');
      const decoded = await adminAuth.verifyIdToken(idToken);
      return decoded.uid || null;
    } catch {
      return null;
    }
  }

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { users?: Array<{ localId?: string; disabled?: boolean }> };
    const matched = data.users?.[0];
    if (!matched?.localId || matched.disabled) return null;
    return matched.localId;
  } catch {
    return null;
  }
}

export async function authorizeBillArchiveRequest(
  request: Request
): Promise<{ context: AuthorizedBillContext; error?: never } | { context?: never; error: NextResponse }> {
  const originHeader = request.headers.get('origin');
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const hostHeader = forwardedHost || request.headers.get('host');
  if (originHeader && hostHeader) {
    try {
      const originHost = new URL(originHeader).host;
      if (originHost !== hostHeader) {
        return {
          error: NextResponse.json({ ok: false, error: 'Cross-origin request rejected' }, { status: 403 }),
        };
      }
    } catch {
      return { error: NextResponse.json({ ok: false, error: 'Invalid origin' }, { status: 403 }) };
    }
  }

  const authHeader = request.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return { error: NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 }) };
  }

  const uid = await verifyFirebaseUserToken(token);
  if (!uid) {
    return { error: NextResponse.json({ ok: false, error: 'Invalid session token' }, { status: 401 }) };
  }

  const webhookUrl = process.env.BILL_DRIVE_WEBHOOK_URL?.trim();
  const sharedSecret = process.env.BILL_DRIVE_SHARED_SECRET?.trim();
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim();

  if (!webhookUrl || !sharedSecret || !folderId) {
    const missing: string[] = [];
    if (!webhookUrl) missing.push('BILL_DRIVE_WEBHOOK_URL');
    if (!sharedSecret) missing.push('BILL_DRIVE_SHARED_SECRET');
    if (!folderId) missing.push('GOOGLE_DRIVE_FOLDER_ID');
    return {
      error: NextResponse.json(
        {
          ok: false,
          configured: false,
          missing,
          error: `Missing server env vars: ${missing.join(', ')} (add in Vercel & redeploy)`,
        },
        { status: 503 }
      ),
    };
  }

  return {
    context: {
      uid,
      webhookUrl,
      sharedSecret,
      folderId,
    },
  };
}
