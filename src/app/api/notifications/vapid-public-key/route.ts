import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { getVapidPublicKey, isPushConfigured, isPushDispatchEnabled } from '@/lib/notifications/vapid';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { code: 'UNAUTHENTICATED', message: 'Not authenticated' },
      { status: 401 }
    );
  }

  const configured = isPushConfigured();
  const publicKey = getVapidPublicKey();

  return NextResponse.json({
    configured,
    deliveryEnabled: isPushDispatchEnabled(),
    publicKey: configured ? publicKey : null,
  });
}
