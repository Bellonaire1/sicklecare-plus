import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { getVapidPublicKey, isPushConfigured } from '@/lib/notifications/vapid';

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
    publicKey: configured ? publicKey : null,
  });
}
