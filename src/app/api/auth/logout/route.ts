import { NextResponse } from 'next/server';
import { getSession, clearSession } from '@/lib/auth/session';

export async function POST() {
  const session = await getSession();
  if (session) {
    await clearSession();
  }
  return NextResponse.json({ message: 'Signed out' });
}
