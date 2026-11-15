import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, name: true, role: true, emailVerified: true },
  });

  if (!user) {
    return NextResponse.json({ code: 'NOT_FOUND', message: 'User not found' }, { status: 404 });
  }

  return NextResponse.json(user);
}
